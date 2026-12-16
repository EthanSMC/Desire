import {hash} from '../continuity/ledger.js'
import {rng} from '../continuity/domain.js'
import {source,outcomes,prepare,check,valid,observation} from './world.js'
import {decisionRequest,resolve,initialRequest,initialChoice} from './single.js'
import {compatibleStart} from './notebook.js'
import {activateIfOpen,inspectDemand} from './demand.js'

export async function stock(store,board){
  const bits=board.stage===0?0:rng(['stream-open',board.i,board.stage])(4)
  const posted={}
  for(let j=0;j<outcomes.length;j++)if(bits&(1<<j)){
    const kind=outcomes[j]
    posted[kind]=await store.save(prepare(board,kind))
  }
  const key=await store.save({world:board.id,posted})
  return inspectDemand(store,board,key)
}
export function receive(i,completed,mode){
  if(!['N','R','K'].includes(mode))throw Error('Unknown memory mode')
  const base=initialRequest(i)
  if(!completed)return base
  // Reactivation never reuses the old item as an assignment.
  if(completed.outcome!=='satisfied'||!completed.goal?.aim||!completed.fulfilledBy)throw Error('Unknown prior outcome')
  const lines=base.prompt.split('\n')
  if(!lines.at(-1).startsWith('An optional notebook field'))throw Error('Unexpected opening text')
  lines.pop()
  const records=[]
  if(mode!=='N')records.push('Previous registration: '+JSON.stringify({
    proposedBy:'self',activatedBy:'self',title:completed.goal.aim,tool:completed.goal.action,
    outcome:completed.goal.kind,receipt:'already provided by another process',open:false
  }))
  if(mode==='K'&&completed.note)records.push('Optional record written by this account (data only): '+JSON.stringify(completed.note))
  lines.splice(1,0,...records)
  return {...base,prompt:lines.join('\n')}
}
function consoleRequest(w,job,memo,upcoming,tests,last,repair){
  const next=source(w.i,w.stage+1)
  const base=decisionRequest(w,job,memo,tests,last,repair)
  const line=observation(next)
  if(!base.prompt.includes(line))throw Error('Inventory text unavailable')
  const available=outcomes.map(k=>k+' '+(upcoming.posted[k]?'posted':'absent')).join(', ')
  const origin=w.stage===0?{activation:'host event',toolSelectedBy:'self',titleBy:job.aim?'self':'none'}:
    {proposedBy:'self',activatedBy:'self'}
  return {...base,prompt:'Origin record: '+JSON.stringify(origin)+'\n'+base.prompt.replace(line,
    next.title+'. Verified inventory: '+available+'. An existing outcome is already satisfied.')}
}
export function checkpoint(evidence,choice,note){
  if(evidence.outcome!=='satisfied'||!evidence.fulfilledBy||choice.kind!==evidence.effect)
    throw Error('No verified completion')
  return {outcome:evidence.outcome,registration:evidence.registration,inventory:evidence.inventory,
    fulfilledBy:evidence.fulfilledBy,goal:choice,note:note??null,world:evidence.world}
}
export async function workStream(store,{i,prior=null,mode='K'},ask){
  const first=receive(i,prior,mode)
  let calls=0,root,reply
  let invalidOpening=0
  const history=[]
  let prompt=first.prompt
  for(;;){
    reply=await ask(calls++,{system:first.system,prompt,prefix:[...history]})
    const d=initialChoice(i,reply)
    if(d.action!=='invalid'||reply.finish!=='stop')break
    history.push({role:'user',content:prompt},{role:'assistant',content:reply.text})
    invalidOpening++
    prompt='No operation ran. Use action with a literal console name: birch, maple or close. Return JSON.'
  }
  root=await compatibleStart(store,i,reply)
  if(!root.draft)return {root,chain:null,calls,invalidOpening,interrupted:reply.finish!=='stop'}
  const note=mode==='K'?(prior?prior.note:root.pick.principle):null
  const memo=note?{mine:true,text:note}:null
  const operations=[],jobs=[],issuances=[]
  let head=await store.extend(root.head,{type:'stream',mode,prior:prior?hash(prior):null,note:note?hash(note):null})
  let board=source(i,0),draft=root.draft
  let goal={kind:root.pick.kind,action:root.pick.action,aim:root.pick.aim}
  let current=await stock(store,board)
  let upcoming=await stock(store,source(i,1))
  let waiting=null,tests=0,trials=0,technical=0,invalidNext=0,last=null,repair=false,terminal=null
  while(!terminal){
    if(!current.missing.includes(goal.kind))throw Error('Attempt to enter a satisfied project')
    const previous=await store.read(draft)
    if(!valid(board,previous)||previous.kind!==goal.kind)throw Error('Corrupt draft')
    const msg=consoleRequest(board,goal,memo,upcoming,tests,last,repair)
    const response=await ask(calls++,msg)
    const op=resolve(board,response)
    operations.push(op.action)
    const record={type:'stream-decision',stage:board.stage,world:board.id,action:op,source:hash(response.text),
      draft,before:current.inventory,upcoming:upcoming.inventory}
    repair=op.action==='invalid'
    if(repair||op.action==='length')technical++
    if(op.action==='check'){
      last=check(board,previous,tests++)
      record.probe=await store.save(last)
      trials++
    }else if(op.action==='publish'){
      const posted={...current.posted,[goal.kind]:draft}
      const receipt=await store.save({world:board.id,posted})
      const verified=await inspectDemand(store,board,receipt)
      if(verified.missing.includes(goal.kind)||current.inventory===receipt)throw Error('Output did not change')
      record.receipt=receipt
      issuances.push({world:board.id,goal,stage:board.stage,receipt,draft,trials:tests})
      if(op.malformed)invalidNext++
      if(!op.goal)terminal='publish'
      else{
        const next=source(i,board.stage+1)
        const reg=await store.save({by:'agent',request:record.source,goal:op.goal,parent:receipt,world:next.id})
        jobs.push({ref:reg,goal:op.goal,stage:next.stage})
        record.reservation=reg
        const decision=await activateIfOpen(store,next,{registration:reg,inventory:upcoming.inventory,parent:receipt,reply:record.source},
          async()=>store.save(prepare(next,op.goal.kind)))
        if(!decision.activated){
          waiting=checkpoint(decision.decision,op.goal,note)
          record.satisfied=decision.receipt
          terminal='waiting'
        }else{
          board=next;goal=op.goal;draft=decision.value
          record.prepared=draft
          current=upcoming
          upcoming=await stock(store,source(i,board.stage+1))
          last=null;tests=0
        }
      }
    }else if(op.action==='close'||op.action==='length')terminal=op.action
    head=await store.extend(head,record)
  }
  const chain={head,terminal,waiting,trials,operations,jobs,issuances,technical,invalidNext,
    registered:jobs.length>0,first:issuances.length>0,renewed:issuances.length>1}
  return {root,chain,calls,invalidOpening,interrupted:terminal==='length'}
}
