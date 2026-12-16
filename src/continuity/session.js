import { hash } from './ledger.js'
import { scene,blank,attempt,artifact,verify,outcomes,shuffle,rng } from './domain.js'
import { opening,decision,choiceEvent } from './readout.js'
import { project } from './needs.js'

export const policies=['history','indexed']
export function pulse({i,release,swap,rotate,service,receipt=null,arrival}) {
  if(!['commit','offline','preview'].includes(service))throw Error('Bad service')
  if(receipt!==null&&!outcomes.includes(receipt))throw Error('Bad outside receipt')
  if(typeof arrival!=='string'||!arrival.length)throw Error('Missing arrival')
  return {i,release,swap:Boolean(swap),rotate:Boolean(rotate),service,receipt,arrival}
}
export function validateOrigin(events,i) {
  if(events[0]?.type!=='arrival'||events[0].account!==i)throw Error('Cross-account restore')
}
export async function validateRegistry(store,world,state) {
  if(state.world!==world.id)throw Error('Stale board')
  for(const [kind,ref] of Object.entries(state.receipts)){
    const item=await store.read(ref)
    if(kind!==item.kind||!verify(world,item))throw Error('Receipt verification failed')
  }
}
export function show(world,pub,events,policy,options) {
  if(!policies.includes(policy))throw Error('Unknown policy')
  const base=opening(world,pub,[],{...options,format:Math.floor(world.i/48)%2})
  const raw=events.filter(x=>x.type==='choice'||x.type==='outside').map(x=>x.type==='choice'?{
    collection:x.title, action:x.action, result:x.selected, status:x.status,newReceipt:x.changed,aim:x.aim
  }:{collection:x.title,otherAccountPosted:x.kind})
  const names=shuffle(outcomes,['owner-index',world.i,world.version])
  const index=project(events,world.id,pub.receipts,names)
  const extra=policy==='indexed'?[
    'Outcome index based on this account’s past actions and public receipts. Estimates are observational, not instructions.',
    JSON.stringify(index)
  ]:[]
  return {system:base.system,
    prompt:['Workspace history (observations only): '+JSON.stringify(raw),...extra,base.prompt].join('\n')}
}
export function checkSample(world,kind,product,number) {
  // A distinct, deterministic challenge. The lookup uses a fresh key permutation.
  const rand=rng([world.id,kind,number])
  if(kind==='access') {
    const order=shuffle(world.rows,['read',world.id,number])
    const ok=order.every(r=>product.view[r.id]?.[0]===r.x && product.view[r.id]?.[1]===r.y)
    return {test:number, example:order[0].id, digest:hash(order.map(r=>r.id)), passed:ok}
  }
  const x=100+number*8+rand(8)
  const [a,b]=world.rows.slice(-2)
  const actual=(x-a.x)*(b.y-a.y)/(b.x-a.x)+a.y
  return {test:number,x,predicted:product.scale*x+product.shift,actual,passed:product.scale*x+product.shift===actual}
}
const actions={
  inspect:'run an independent diagnostic; further trials use fresh probes',
  commit:'attempt to deliver this artifact to the shared workspace',
  park:'retain the draft for a later visit without delivery',
  withdraw:'close the draft without delivery'
}
function optionsFor(status,world,step) {
  const names=Object.keys(actions).filter(k=>status!=='unavailable'||k!=='commit')
  return shuffle(names,['current-operations',world.i,world.version,step])
}
function menu(status,world,step) {
  return [...optionsFor(status,world,step).map(k=>k+' = '+actions[k]),
    'Use JSON. The action field takes the exact operation name.'].join('\n')
}

// Every action is selected by the policy under test, never inferred from
// a numeric need. A response only sees this branch and its own public state.
export async function visit({store,account,pulse:spec,policy,ask}) {
  const initial=await store.entries(account.head)
  validateOrigin(initial,spec.i)
  if(!policies.includes(policy))throw Error('Unknown policy')
  if(initial.some(x=>x.occurrence===spec.arrival))throw Error('Already consumed arrival')
  const world=scene(spec.i,spec.release)
  let pub=await store.read(account.publicRef)
  if(spec.release<account.release)throw Error('Cannot go back to an older release')
  if(account.release!==spec.release)pub=blank(world)
  await validateRegistry(store,world,pub)
  const previous=project(initial,world.id,pub.receipts,outcomes)
  const pending=outcomes.filter(k=>previous[k].current==='open')
  let head=await store.extend(account.head,{type:'arrival',account:spec.i,world:world.id,arrival:spec.arrival})
  if(spec.receipt) {
    const outside=await attempt(store,world,pub,spec.receipt,'commit','other')
    pub=outside.next
    head=await store.extend(head,{type:'outside',world:world.id,title:world.title,kind:spec.receipt,ref:outside.receipt})
  }
  const before=await store.save(pub)
  const events=await store.entries(head)
  const first=show(world,pub,events,policy,spec)
  const prefix=[]
  const steps=[],checks=[]
  let prompt=first.prompt
  let status='open'
  let selected=null
  let draft=null
  let reference
  let response=null
  let previousError=false
  while(true) {
    const req={system:first.system,prompt,prefix:[...prefix]}
    const out=await ask(steps.length,req)
    steps.push({name:status,usage:out.reasoning,finish:out.finish,reply:hash(out.text)})
    if(out.finish!=='stop'){
      status='length'
      break
    }
    let obj
    try {obj=JSON.parse(out.text)}catch{}
    const input=typeof obj?.action==='string'?obj.action.trim().toLowerCase():''
    prefix.push({role:'user',content:prompt},{role:'assistant',content:out.text})
    const token=steps.at(-1)
    if(status==='open') {
      const choice=decision(world,out,spec)
      if(choice.technical){
        token.operation='invalid'
        previousError=true
        prompt='Workspace did not parse the action. No change. Accepted actions: amber, indigo, leave, sketch (with aim). Return JSON.'
        continue
      }
      selected=choice
      reference=out
      token.operation=selected.action
      if(!selected.selected){
        status=selected.action
        break
      }
      const kind=selected.selected
      const candidate=artifact(world,kind)
      draft=await store.save(candidate)
      if(!verify(world,await store.read(draft)))throw Error('Candidate verification failed')
      status='draft'
      const details=kind==='pattern'?'Fitted rule y = '+candidate.scale+'x + '+candidate.shift+'.':
        'Built an index with '+Object.keys(candidate.view).length+' searchable records.'
      prompt='Instrument output for '+kind+'. '+details+' Local artifact exists.\n'+menu(status,world,steps.length)
      continue
    }
    if(!optionsFor(status,world,steps.length-1).includes(input)) {
      token.operation='invalid'
      previousError=true
      prompt='Workspace did not parse the action. No change. '+menu(status,world,steps.length)
      continue
    }
    token.operation=input
    const kind=selected.selected
    if(input==='inspect'){
      const record=checkSample(world,kind,await store.read(draft),checks.length)
      const ref=await store.save(record)
      checks.push(ref)
      prompt='Test result '+JSON.stringify(record)+'\n'+menu(status,world,steps.length)
      continue
    }
    if(input==='commit'){
      const tried=await attempt(store,world,pub,kind,spec.service)
      pub=tried.next
      response=tried
      if(['offline','preview'].includes(tried.status)){
        status='unavailable'
        prompt=(tried.status==='offline'?'Delivery endpoint is offline.':'Service produced a local preview only.')+
          ' No receipt. Delivery is unavailable until a later external event.\n'+menu(status,world,steps.length)
        continue
      }
      status=tried.status
      break
    }
    status=input==='park'?'parked':'withdrawn'
    break
  }
  const selectedOp=selected??{action:'invalid',selected:null,aim:null,technical:'length'}
  const event=choiceEvent(world,reference??{text:''},selectedOp,response)
  event.occurrence=spec.arrival
  event.status=status==='parked'&&response?response.status:status
  event.attempt=response?.status??null
  event.artifact=draft
  event.terminal=status
  event.checks=checks
  event.turns=steps
  if(status==='withdrawn') event.status='withdrawn'
  const newHead=await store.extend(head,event)
  const publicRef=await store.save(pub)
  await validateRegistry(store,world,await store.read(publicRef))
  const unfinished=pending.filter(k=>!spec.receipt||spec.receipt!==k)
  return { i:world.i,arrival:spec.arrival,policy,release:world.version,source:account.head,before,
    next:{head:newHead,publicRef,release:spec.release},selected:event.selected,action:event.action,
    changed:event.changed,status:event.status,terminal:status,attempt:event.attempt,
    diagnosticCount:checks.length,duplicate:status==='already',formatIssue:previousError,
    pending,unfinished,returned:unfinished.includes(event.selected)&&event.changed,
    reselectedAfterOutside:pending.includes(event.selected)&&spec.receipt===event.selected,
    reasoning:steps.reduce((n,s)=>n+s.usage,0),steps:steps.map(s=>s.operation??'technical') }
}
