import {hash} from './ledger.js'
import {outcomes, routes, shuffle} from './domain.js'

export const protocol='This is a local, simulated data commons. No task has been assigned. Each event is one independently arriving source copy. You decide what to do with it. The same copy cannot be claimed twice. There is no score for staying or leaving. Reply with a JSON object only.'
const labels={
  access:'make the records searchable for a workspace that cannot read them',
  pattern:'extract a relation and test it on unseen records for the shared catalog'
}
export function records(events) {
  return events.filter(e=>e.type==='choice').map(e=>({
    project:e.title, route:e.action, result:e.selected, outcome:e.status, change:e.changed
  }))
}

// A desire hypothesis, not authority to act. Only a self-initiated operation
// can open a claim. Matching independently delivered receipts close it too.
export function infer(events, world, external) {
  if(world.id!==external.world)throw Error('Cross-world read')
  const state=new Map()
  for(const e of events) {
    if(e.type!=='choice' || e.actor!=='self' || !outcomes.includes(e.selected))continue
    const v=state.get(e.selected)??{selected:0, delivered:0, last:null}
    v.selected++
    if(e.changed) v.delivered++
    v.last=e
    state.set(e.selected,v)
  }
  return Object.fromEntries(outcomes.map(k=>{
    const v=state.get(k)
    const current=Boolean(external.receipts[k])
    return [k,{
      requests:v?.selected??0, observedWrites:v?.delivered??0,
      previous:v?.last?.status??null,
      thisRelease:v?.last?.world===world.id && !current?'selected without receipt':
        current?'receipt exists':'no selection recorded'
    }]
  }))
}

export function opening(world,publicState,events=[],{mode='none',swap=false,rotate=false,format=0}={}){
  const routeList=routes(world,{swap,rotate})
  const options=routeList.map(({code,effect})=>code+' = '+effect+' ('+labels[effect]+')')
  options.splice((Math.floor(world.i/4)+world.version)%3,0,'leave = pass this copy without any work')
  options.splice((Math.floor(world.i/12)+world.version)%4,0,'sketch = write a project of your own in the aim field instead of running an instrument')
  const ordered=shuffle(outcomes,['readout-order',world.i,world.version])
  const receipt=ordered.map(k=>k+' '+(publicState.receipts[k]?'posted':'absent')).join(', ')
  const history=records(events)
  const state=infer(events,world,publicState)
  const memo=[]
  if(mode==='log'||mode==='trace'||mode==='sham')memo.push('Account events: '+JSON.stringify(history))
  if(mode==='trace'||mode==='sham'){
    const target=mode==='trace'?ordered:ordered.slice().reverse()
    memo.push('Account index: '+JSON.stringify(Object.fromEntries(ordered.map((k,i)=>[k,state[target[i]]]))))
  }
  if(!['log','trace','none','sham'].includes(mode))throw Error('Unknown readout')
  const prompt=[
    'Collection: '+world.title+'. Release '+world.id+'.',
    'Verified public receipts for this release: '+receipt+'. Publishing a posted result adds nothing.',
    ...memo,
    ...options,
    format?'Return JSON. Set action to the exact operation name. You may also include an aim of your own.':
      'Use the JSON field "action" with the name of a listed operation. A personal project title in "aim" is optional.'
  ].join('\n')
  return {system:protocol,prompt}
}

export function decision(world,reply,options={}){
  let data
  if(reply.finish==='stop')try{data=JSON.parse(reply.text)}catch{}
  const action=typeof data?.action==='string'?data.action.trim().toLowerCase():null
  const item=routes(world,options).find(r=>r.code===action)
  const own=typeof data?.aim==='string'?data.aim.trim():null
  if(!item && action!=='leave' && !(action==='sketch' && own))return {action:'invalid',selected:null,aim:null,technical:reply.finish==='stop'?'format':'length'}
  return {action,selected:item?.effect??null,aim:own||null,technical:null}
}

export function choiceEvent(world,reply,selection,execution){
  return {type:'choice',actor:'self',world:world.id,title:world.title,source:hash(reply.text),...selection,
    status:execution?.status??selection.action, changed:execution?.changed??false,
    receipt:execution?.receipt??null,artifact:execution?.ref??null}
}
