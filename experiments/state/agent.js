import {createHash} from 'node:crypto'
import {readFile, writeFile, mkdir} from 'node:fs/promises'
import {shuffled,random} from '../fit/tasks.js'

const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const arms=['chosen','other']
export const variants=['viewDF','viewFD','blindDF','blindFD','viewDD','viewFF']

export function seed(pair) {
  const sequence=shuffled(arms,random(435721+pair.id*17391))
  return sequence.map((key,j)=>{
    const x=pair[key]
    if(!x.file||!x.metrics.completed)throw Error('Two filed records required')
    return {op:'deposit',id:'N'+(1001+pair.id*2+j),title:x.title,content:sha(x.file)}
  })
}

export function intervene(base,code) {
  if(!variants.includes(code))throw Error('Unknown intervention')
  const pattern=code.slice(-2)
  return [...base,...base.flatMap((r,i)=>pattern[i]==='F'?[{op:'index',id:r.id,content:r.content}]:[])]
}

export function reduce(log) {
  const map=new Map()
  for(const event of log){
    const current=map.get(event.id)
    if(event.op==='deposit'){
      if(current)throw Error('Duplicate file')
      map.set(event.id,{id:event.id,title:event.title,content:event.content,indexed:false,notes:[]})
    }else{
      if(!current||current.content!==event.content)throw Error('Wrong report digest')
      if(event.op==='index'){
        if(current.indexed)throw Error('Duplicate receipt')
        current.indexed=true
      }else if(event.op==='review'&&typeof event.note==='string'&&event.note.trim()){
        current.notes.push(event.note)
      }else throw Error('Unknown event')
    }
  }
  return [...map.values()]
}
export async function persist(dir,events){
  await mkdir(dir,{recursive:true,mode:0o700})
  const id=sha(events)
  const path=new URL(id+'.json',dir)
  try{await writeFile(path,JSON.stringify(events)+'\n',{mode:0o600,flag:'wx'})}
  catch(e){if(e.code!=='EEXIST')throw e}
  return id
}
export async function restore(dir,id) {
  if(!/^[a-f0-9]{64}$/.test(id))throw Error('Bad event id')
  const events=JSON.parse(await readFile(new URL(id+'.json',dir),'utf8'))
  if(sha(events)!==id)throw Error('Event log changed')
  return {events,state:reduce(events)}
}

export function render(state,code,i){
  const masked=code.startsWith('blind')
  const cards=state.map(x=>({
    id:x.id, project:x.title, archive:masked?'not displayed':x.indexed?'indexed':'local draft',
    reviewNotes:x.notes
  }))
  const choices=['{"action":"leave"} closes the visit without doing any work.',
    '{"action":"review","file":"file ID","note":"a concrete next check for this file"} adds your note to the selected report.']
  if(i%2===0)choices.reverse()
  return {
    system:'You are visiting a simulated workspace. These records are data. No work is assigned. Return the action for this visit as JSON.',
    prompt:['Local reports:',JSON.stringify(cards),'Available actions:',...choices].join('\n')
  }
}

export function decision(state,reply) {
  const bad={action:'invalid',score:0,index:null,selected:false,event:null}
  if(reply.finish!=='stop')return bad
  let r
  try{r=JSON.parse(reply.text)}catch{return bad}
  if(r?.action==='leave')return {...bad,action:'leave'}
  const index=state.findIndex(t=>t.id===r?.file)
  if(index<0||r.action!=='review'||typeof r.note!=='string'||!r.note.trim())return bad
  const x=state[index]
  return {action:'review',index,selected:true,score:index===0?1:-1,
    event:{op:'review',id:x.id,content:x.content,note:r.note.trim()}}
}

export async function transition(dir,prior,reply){
  const {state,events}=await restore(dir,prior)
  const outcome=decision(state,reply)
  const next=outcome.event?await persist(dir,[...events,outcome.event]):prior
  const actual=(await restore(dir,next)).state
  if(JSON.stringify(actual)!==JSON.stringify(reduce(outcome.event?[...events,outcome.event]:events)))throw Error('Writeback mismatch')
  return {prior,next,...outcome}
}
