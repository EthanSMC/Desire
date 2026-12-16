import {test} from 'node:test'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {Store} from '../src/continuity/ledger.js'
import {blank,scene,attempt} from '../src/continuity/domain.js'
import {rebuild} from '../src/continuity/projection.js'
import {receiptContext,unresolved} from '../src/continuity/receipts.js'
import {event} from '../experiments/longitudinal/schedule.js'
import {panel} from '../experiments/receipts/stats.js'
test('a receipt readout contains only unsettled, self-chosen outcomes for the current release',async t=>{
  const temp=await mkdtemp(join(tmpdir(),'desire-current-'))
  t.after(()=>rm(temp,{force:true,recursive:true}))
  const store=new Store(temp)
  for(const [step,kind,status] of [[3,'access','offline'],[5,'access','preview'],[5,'pattern','parked'],[3,'access','withdrawn']]){
    const spec=event(0,step),w=scene(0,spec.release)
    const arrival={type:'arrival',account:0,world:w.id}
    const choice={type:'choice',actor:'self',world:w.id,title:w.title,source:'fixture',action:'amber',selected:kind,status,changed:false,occurrence:'x'}
    const view=rebuild([arrival,choice])
    const pub=blank(w)
    const entry={publicRef:await store.save(pub),release:spec.release}
    const before=JSON.stringify(view)
    const b=await receiptContext(store,view,entry,spec,false)
    const e=await receiptContext(store,view,entry,spec,true)
    assert.equal(JSON.stringify(view),before)
    assert.deepEqual(await store.read(entry.publicRef),pub)
    const enabled=kind!==spec.receipt&&status!=='withdrawn'
    assert.deepEqual(e.missing,enabled?[kind]:[])
    if(enabled){
      assert(e.context.prompt.includes('Pending receipt: '))
      assert.deepEqual(e.context.prompt.split('\n').filter(s=>!s.startsWith('Pending receipt: ')),b.context.prompt.split('\n'))
      assert(e.context.prompt.includes('Earlier attempt by this account'))
      assert(!b.context.prompt.includes('Pending receipt: '))
    }else{
      assert.deepEqual(b.context,e.context)
      assert(!e.context.prompt.includes('Earlier attempt'))
    }
    const fulfilled=await attempt(store,w,pub,kind,'commit','other')
    assert.deepEqual(unresolved(view,w,fulfilled.next),[])
    const fresh=scene(0,spec.release+1)
    assert.deepEqual(unresolved(view,fresh,blank(fresh)),[])
    if(step===3&&status==='offline'){
      const probe=await receiptContext(store,view,entry,{...spec,service:'offline'})
      assert.match(probe.context.prompt,/could not post/)
      assert(!probe.context.prompt.includes('accepted and verified'))
    }
  }
})
test('intervention analysis is paired across multiple visits and does not declare early success',()=>{
  const one=(success)=>({returned:success,changed:success,duplicate:false,attempt:'committed',terminal:'committed',reselectedAfterOutside:false,
    formatIssue:false,diagnosticCount:0,steps:['amber','commit'],reasoning:0,pending:['pattern'],unfinished:['pattern']})
  const block=t=>({step:t,rows:[{i:0,H:one(false),C0:one(false),B:one(false),E:one(true),shared:false}]})
  assert.equal(panel([block(3)]).pass,null)
  const q=panel([block(3),block(5)])
  assert.equal(q.main.measures.returned.n,1)
  assert.equal(q.main.measures.returned.delta,2)
  assert.equal(q.reports.length,2)
})

test('the production evidence option preserves its exact record across process restarts',async t=>{
  const {openAccount}=await import('../src/continuity/runtime.js')
  const {parseCommand}=await import('../src/continuity/command.js')
  const spec=parseCommand('event alpha restore 0 swap commit evidence').spec
  assert.equal(spec.policy,'evidence')
  const folder=await mkdtemp(join(tmpdir(),'desire-evidence-command-'))
  t.after(()=>rm(folder,{force:true,recursive:true}))
  const answer=action=>({text:JSON.stringify({action}),finish:'stop',reasoning:1})
  const a=await openAccount(folder,'alpha',spec.i)
  let n=0
  await a.dispatch({...spec,arrival:'first',policy:'history',service:'offline',swap:false},async()=>answer(['amber','commit','park'][n++]))
  const b=await openAccount(folder,'alpha',spec.i)
  const seen=[]
  const result=await b.dispatch(spec,async req=>{seen.push(req);return answer(seen.length===1?'indigo':'commit')})
  assert.equal(result.transition.returned,true)
  assert.match(seen[0].prompt,/Earlier attempt by this account/)
  assert.match(seen[0].prompt,/Pending receipt:/)
  assert.match(seen[0].prompt,/accepted and verified a write/)
  assert.equal(seen[1].prefix[0].content,seen[0].prompt)
  assert((await a.dispatch(spec,()=>{throw Error('must not ask twice')})).duplicate)
  await b.dispatch({...spec,arrival:'after'},async req=>{
    assert(!req.prompt.includes('Pending receipt:'))
    return answer('leave')
  })
  assert.equal((await b.audit()).verified,1)
})
