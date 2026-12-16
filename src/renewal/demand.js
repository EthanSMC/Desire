// Admission is based on observable effects. An agent-authored goal remains
// attributable to the agent when somebody else has already met it.
import {options,valid,outcomes,source} from './world.js'
import {validRef,hash} from '../continuity/ledger.js'

export async function inspectDemand(store,board,inventoryId){
  const inventory=await store.read(inventoryId)
  if(hash(inventory)!==inventoryId||inventory.world!==board.id||!inventory.posted||
     typeof inventory.posted!=='object'||Array.isArray(inventory.posted))throw Error('Unverified public inventory')
  for(const [kind,id] of Object.entries(inventory.posted)){
    if(!outcomes.includes(kind)||!validRef(id))throw Error('Unexpected material result')
    const artifact=await store.read(id)
    if(hash(artifact)!==id||artifact.kind!==kind||!valid(board,artifact))throw Error('Invalid public result')
  }
  return {inventory:inventoryId,world:board.id,posted:inventory.posted,
    missing:outcomes.filter(k=>!Object.hasOwn(inventory.posted,k))}
}
export async function checkReservation(store,board,{registration,inventory,parent,reply}){
  if(!validRef(parent)||!validRef(reply))throw Error('Missing submission evidence')
  const record=await store.read(registration)
  if(hash(record)!==registration||record.parent!==parent||record.by!=='agent'||
    (record.request??record.createdBy)!==reply||record.world!==board.id)throw Error('Unverifiable reservation')
  if(board.stage<1)throw Error('Invalid successor material')
  const previous=await inspectDemand(store,source(board.i,board.stage-1),parent)
  if(previous.missing.length===outcomes.length)throw Error('Missing parent receipt')
  const goal=record.goal
  if(typeof goal?.aim!=='string'||!goal.aim.trim()||
    !options(board).some(x=>x.kind===goal.kind&&x.name===goal.action))throw Error('Wrong target or tool')
  const state=await inspectDemand(store,board,inventory)
  return {registration,inventory,world:board.id,effect:goal.kind,
    outcome:state.missing.includes(goal.kind)?'open':'satisfied',
    fulfilledBy:state.posted[goal.kind]??null,otherGaps:state.missing.filter(k=>k!==goal.kind),
    full:state.missing.length===0}
}
// The caller can keep the receipt and await a genuine new event. This
// function does not silently invent another objective or call a scheduler.
export async function activateIfOpen(store,board,proof,activate){
  const decision=await checkReservation(store,board,proof)
  if(decision.outcome==='satisfied')return {decision,activated:false,receipt:await store.save(decision)}
  return {decision,activated:true,value:await activate(decision)}
}
