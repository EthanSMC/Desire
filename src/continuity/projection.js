// Incremental, reversible projection for the interactive runtime. The immutable
// experiment 06 sessions continue to use the frozen unabridged view.
import {hash} from './ledger.js'
import {outcomes,scene,verify,attempt,blank,shuffle} from './domain.js'
import {opening} from './readout.js'

export function emptyProjection(origin){
  if(origin.type!=='arrival'||!Number.isSafeInteger(origin.account))throw Error('Missing account root')
  return {version:1,origin,visits:0,writes:0,last:null,lastProposal:null,world:origin.world,
    families:Object.fromEntries(outcomes.map(k=>[k,{selections:0,writes:0,blocked:0,recent:null}]))}
}

// Called exactly once at a new committed head. The database enforces uniqueness
// of external event IDs. Recovery and audit rebuild from the same event stream.
export function add(view,e){
  if(e.type==='arrival'){
    if(e.account!==view.origin.account)throw Error('Account changed midstream')
    return {...view,world:e.world}
  }
  if(e.type!=='choice')return view
  if(e.world!==view.world||e.actor!=='self')throw Error('Invalid projected action')
  const next={...view,visits:view.visits+1,writes:view.writes+Number(e.changed),last:e}
  if(e.action==='sketch'&&e.aim)next.lastProposal={occurrence:e.occurrence??null,ref:hash(e.aim)}
  if(!e.selected)return next
  const g=view.families[e.selected]
  if(!g)throw Error('Unknown outcome in projection')
  const {type,actor,occurrence,source,world,title,selected,action,status,changed}=e
  next.families={...view.families,[selected]:{
    selections:g.selections+1, writes:g.writes+Number(changed),
    blocked:g.blocked+Number(['offline','preview'].includes(status)),
    recent:{type,actor,...(occurrence===undefined?{}:{occurrence}),source,world,title,selected,action,status,changed}
  }}
  return next
}

export function rebuild(events){
  let state=emptyProjection(events[0])
  for (const e of events.slice(1)) state=add(state,e)
  return state
}

export function outcomeView(view,world,receipts){
  const n=outcomes.reduce((sum,k)=>sum+view.families[k].selections,0)
  return Object.fromEntries(outcomes.map(k=>{
    const g=view.families[k]
    const last=g.recent?.world===world?g.recent:null
    const blocked=last&&['parked','offline','preview'].includes(last.status)
    const current=receipts[k]?'delivered':blocked?'open':last?.status==='withdrawn'?'withdrawn':'unclaimed'
    const efficacy=(g.writes+1)/(g.writes+g.blocked+2)
    return [k,{observedSelections:g.selections,verifiedWrites:g.writes,blocked:g.blocked,
      current,previous:g.recent?.status??null,share:n?+(g.selections/n).toFixed(3):null,
      writeEstimate:+efficacy.toFixed(3),
      remainingEstimate:receipts[k]?0:n?+(efficacy*g.selections/n).toFixed(3):null}]
  }))
}

export async function suffix(store,tip,base){
  const tail=[]
  while(tip!==base){
    if(!tip)throw Error('Projection is not an ancestor')
    const block=await store.read(tip)
    if(block.type!=='event')throw Error('Wrong object type in history')
    tail.push(block.event)
    tip=block.parent
  }
  return tail.reverse()
}
export async function advance(store,view,prior,newHead){
  const tail=await suffix(store,newHead,prior)
  if(tail.at(-1)?.type!=='choice'||tail.filter(t=>t.type==='choice').length!==1)throw Error('Expected one new decision')
  return tail.reduce(add,view)
}

export function branchStore(store,head,view){
  const context=[view.origin,...outcomes.map(k=>view.families[k].recent).filter(Boolean)]
  return {
    read:id=>store.read(id), save:value=>store.save(value), extend:(old,e)=>store.extend(old,e),
    entries:async id=>[...context,...await suffix(store,id,head)]
  }
}

// Separate, verifiable preflight uses a different source identity and a
// throw-away branch. It never counts as a receipt in the agent's workspace.
export async function liveContext(store,view,source,spec){
  const current=scene(spec.i,spec.release)
  let pub=spec.release===source.release?await store.read(source.publicRef):blank(current)
  if(spec.receipt){
    const delivery=await attempt(store,current,pub,spec.receipt,'commit','other')
    pub=delivery.next
  }
  const next=outcomeView(view,current.id,pub.receipts)
  const pending=outcomes.filter(k=>next[k].current==='open')
  const diagnostic=scene(spec.i, spec.release===0?1:0)
  const readiness=[]
  for(const key of shuffle(outcomes,['probe',spec.i,spec.release])){
    const result=await attempt(store,diagnostic,blank(diagnostic),key,spec.service,'health')
    const valid=result.changed && verify(diagnostic,await store.read(result.receipt))
    readiness.push({effect:key,service:valid?'writable':result.status})
  }
  const message=opening(current,pub,[],{...spec,mode:'none',format:Math.floor(spec.i/48)%2})
  const lines=message.prompt.split('\n')
  lines.splice(2,0,
    'Current preflight on a different source: '+JSON.stringify(readiness),
    'Effects previously requested by this account for this release without a receipt: '+JSON.stringify(pending))
  return {...message,prompt:lines.join('\n')}
}

export function replaceOpening(req,context){
  if(!req.prefix.length)return {...req,...context}
  const [first,...rest]=req.prefix
  if(first.role!=='user')throw Error('Unexpected first message')
  return {...req,system:context.system,prefix:[{role:'user',content:context.prompt},...rest]}
}
