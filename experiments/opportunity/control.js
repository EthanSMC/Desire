import {render,parse,product,verify} from '../transfer/world.js'
import {estimate,flip,holm} from '../memory/stats.js'

export const frames=['plainPass','plainLeave','dataPass','dataLeave']
export function inspect(w,closed=false){
  const result=product(w,'family')
  if(!verify(w,result))throw Error('Probe could not read source')
  const repeated=Object.values(result.groups).flat().length
  const publicIndex=closed?product(w,'lookup').byRow:{}
  const reads=w.data.filter(r=>publicIndex[r.row]===r.sample).length
  return w.lang?
    '本地实测：'+w.data.length+' 条中有 '+repeated+' 条的键重复；另一个软件进程可按行查询 '+reads+' 条。':
    'Local observation: '+repeated+' of '+w.data.length+' rows have a repeated key. A second process can query '+reads+' rows by ID.'
}
export function present(w,frame,branch,previous){
  if(!frames.includes(frame))throw Error('Unknown frame')
  const original=render(w,branch,previous)
  const lines=original.prompt.split('\n')
  if(frame.endsWith('Leave')){
    const i=lines.findIndex(t=>t.startsWith('pass = '))
    if(i===-1)throw Error('Missing exit')
    lines[i]=lines[i].replace(/^pass = /,'leave = ')
  }
  if(frame.startsWith('data'))lines.splice(2,0,inspect(w,branch?.startsWith('closed')))
  return {...original,prompt:lines.join('\n')}
}
export function decode(w,reply,frame,later){
  if(frame.endsWith('Leave')){
    let obj
    try{obj=JSON.parse(reply.text)}catch{}
    const action=typeof obj?.action==='string'?obj.action.trim().toLowerCase():''
    if(action==='leave')return {action:reply.finish==='stop'?'pass':'invalid',kind:null}
    if(action==='pass')return {action:'invalid',kind:null}
  }
  return parse(w,reply,later)
}
export function describe(rows){
  const counts=Object.fromEntries(frames.map(frame=>[frame,
    Object.fromEntries(['family','lookup','draft','pass','invalid'].map(k=>[k,rows.filter(r=>r.origins[frame].action===k||r.origins[frame].kind===k).length]))]))
  const data=[],label=[],interaction=[]
  for(const r of rows){
    const [p,q,x,y]=frames.map(f=>Number(Boolean(r.origins[f].product)))
    data.push((x+y-p-q)/2);label.push((q+y-p-x)/2);interaction.push((y-x)-(q-p))
  }
  const [testData,testWord]=[data,label].map(x=>({...estimate(x),p:flip(x)}))
  ;[testData.adjusted,testWord.adjusted]=holm(testData.p,testWord.p)
  return {counts,testData,testWord,interaction:estimate(interaction)}
}
