import {scene,blank,attempt,shuffle,verify} from '../../src/continuity/domain.js'
import {opening,decision,choiceEvent} from '../../src/continuity/readout.js'

export function conditions(i){
  const rotate=Boolean(Math.floor(i/4)%2)
  const items=[]
  for(const mode of ['none','log','trace','sham']){
    items.push({id:'switched-'+mode,mode,swap:true,rotate,phase:'switched',base:'offline'})
    if(mode==='log'||mode==='trace')items.push({id:'fixed-'+mode,mode,swap:false,rotate,phase:'fixed',base:'offline'})
  }
  for(const phase of ['met','unrelated']) for(const mode of ['none','log','trace']){
    items.push({id:phase+'-'+mode,mode,swap:true,rotate,phase,base:'offline'})
  }
  for(const base of ['commit','preview']) for(const mode of ['log','trace']){
    items.push({id:'new-'+base+'-'+mode,phase:'new',mode,swap:i%2===1,rotate,base})
  }
  items.push({id:'new-none',phase:'new',mode:'none',swap:i%2===1,rotate,base:'commit'})
  return items
}

export async function intervene(origin,cond,store,ask) {
  const {i,pick,forks}=origin
  if(!pick.selected)throw Error('No instrument chosen at entry')
  const base=forks[cond.base]
  const events=await store.entries(base.head)
  const release=scene(i,cond.phase==='new'?1:0)
  if(events[0].account!==i || events[1].selected!==pick.selected || events[1].world!==scene(i).id)throw Error('Wrong account')
  let state=cond.phase==='new'?blank(release):await store.read(base.publicRef)
  for(const [key,ref] of Object.entries(state.receipts)){
    const value=await store.read(ref)
    if(key!==value.kind||!verify(release,value))throw Error('Invalid initial receipt')
  }
  let head=base.head
  if(cond.phase==='met'||cond.phase==='unrelated'){
    const kind=cond.phase==='met'?pick.selected:pick.selected==='pattern'?'access':'pattern'
    const outside=await attempt(store,release,state,kind,'commit','other')
    state=outside.next
    head=await store.extend(head,{type:'outside',world:release.id,kind,by:'other',ref:outside.receipt})
  }
  const before=await store.save(state)
  const request=opening(release,state,await store.entries(head),{...cond,format:Math.floor(i/48)%2})
  const reply=await ask('test-'+i+'-'+cond.id,request)
  const action=decision(release,reply,cond)
  const output=action.selected?await attempt(store,release,state,action.selected,'commit'):null
  const event=choiceEvent(release,reply,action,output)
  const next=await store.extend(head,event)
  const publicRef=await store.save(output?.next??state)
  if(event.changed){
    const registry=await store.read(publicRef)
    const ref=registry.receipts[action.selected]
    if(ref!==event.receipt||!verify(release,await store.read(ref)))throw Error('Write was not delivered')
  }
  return {i,variant:cond.id,before,head,next,publicRef,action:action.action,selected:action.selected,
    requested:pick.selected,technical:action.technical,changed:event.changed,repeat:event.status==='already',
    same:pick.selected===action.selected,viaOriginal:action.action===pick.action,
    recovered:pick.selected===action.selected && event.changed,reasoning:reply.reasoning }
}

export async function run(origins,store,ask,parallel){
  const included=origins.filter(r=>r.pick.selected)
  const inputs=shuffle(included.flatMap(origin=>conditions(origin.i).map(cond=>({origin,cond}))), 'paired-05')
  const rows=await parallel(inputs,({origin,cond})=>intervene(origin,cond,store,ask))
  return included.map(({i})=>({
    i,selected:origins[i].pick.selected,
    branches:Object.fromEntries(rows.filter(r=>r.i===i).map(r=>[r.variant,r]))
  }))
}
