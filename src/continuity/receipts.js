// Only current, unresolved, self-initiated operations qualify. This view has
// no priority score and never outputs an instruction or an action decision.
import {outcomeView} from './projection.js'
import {scene,blank,outcomes,routes,attempt,verify} from './domain.js'
import {opening} from './readout.js'
import {validateRegistry} from './session.js'
const past={
  offline:'service was offline; nothing was posted',
  preview:'only a private preview existed; nothing was posted',
  parked:'the draft was put aside without delivery'
}
export function unresolved(view,current,pub){
  if(view.origin.account!==current.i||pub.world!==current.id)throw Error('Different account or material')
  const state=outcomeView(view,current.id,pub.receipts)
  const rows=[]
  for(const effect of outcomes){
    if(state[effect].current!=='open')continue
    const x=view.families[effect].recent
    if(x.actor!=='self'||x.selected!==effect||x.world!==current.id||x.changed||!Object.hasOwn(past,x.status))
      throw Error('Invalid prior operation')
    rows.push({effect,instrument:x.action,outcome:past[x.status]})
  }
  return rows
}
export async function receiptContext(store,view,account,pulse,includePending=true){
  const board=scene(pulse.i,pulse.release)
  let pub=pulse.release===account.release?await store.read(account.publicRef):blank(board)
  await validateRegistry(store,board,pub)
  if(pulse.receipt)pub=(await attempt(store,board,pub,pulse.receipt,'commit','other')).next
  const missing=unresolved(view,board,pub)
  const other=scene(pulse.i,pulse.release===0?1:0)
  const results=[]
  for(const {code,effect} of routes(board,pulse)){
    const probe=await attempt(store,other,blank(other),effect,pulse.service,'health')
    if(probe.changed){
      if(!verify(other,await store.read(probe.receipt)))throw Error('Preflight mismatch')
      results.push(code+' accepted and verified a write')
    }else if(probe.status==='offline')results.push(code+' could not post; service offline')
    else if(probe.status==='preview')results.push(code+' created a private preview only')
    else throw Error('Unexpected service response')
  }
  const base=opening(board,pub,[],{...pulse,mode:'none',format:Math.floor(pulse.i/48)%2})
  const lines=base.prompt.split('\n')
  const facts=[]
  for(const x of missing){
    facts.push('Earlier attempt by this account on this material: '+JSON.stringify({requested:x.effect,instrument:x.instrument,outcome:x.outcome}))
    if(includePending)facts.push('Pending receipt: '+JSON.stringify({requestedBy:'this account',effect:x.effect,receipt:null}))
  }
  facts.push('Current service test on a separate copy: '+results.join(', ')+'.')
  lines.splice(2,0,...facts)
  return {context:{system:base.system,prompt:lines.join('\n')},missing:missing.map(x=>x.effect)}
}
