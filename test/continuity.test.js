import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {Store,hash} from '../src/continuity/ledger.js'
import {artifact,verify,attempt,blank,routes,scene} from '../src/continuity/domain.js'
import {opening,decision,choiceEvent,infer} from '../src/continuity/readout.js'
import {conditions,intervene} from '../experiments/continuity/intervene.js'

async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'desire-journal-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  return new Store(dir)
}
test('immutable journal publishes once, survives a different process reader and detects tampering',async t=>{
  const a=await fixture(t)
  assert.equal(hash({a:1,b:2}),hash({b:2,a:1}))
  const ids=await Promise.all(Array.from({length:8},()=>a.extend(null,{type:'init'})))
  assert.equal(new Set(ids).size,1)
  const b=new Store(a.root)
  const second=await b.extend(ids[0],{type:'write'})
  assert.deepEqual(await a.entries(second),[{type:'init'},{type:'write'}])
  await writeFile(b.path(ids[0]),'{}')
  await assert.rejects(b.entries(second),/digest/)
  await assert.rejects(b.read('../key'),/object id/)
})
test('held-out readers reject incorrect formulas and partial exports',()=>{
  for(let i=0;i<300;i++){
    const w=scene(i),a=artifact(w,'access'),b=artifact(w,'pattern')
    assert(verify(w,a)&&verify(w,b))
    delete a.view[w.rows[5].id]
    assert(!verify(w,a))
    assert(!verify(w,{...b,shift:b.shift+1}))
    assert(!verify(scene(i,1),b))
    assert.equal(routes(w)[0].effect,routes(w,{swap:true})[1].effect)
  }
})
test('there is no new receipt for previews, inaccessible services or duplicate submissions',async t=>{
  const s=await fixture(t),w=scene(4),base=blank(w)
  const ok=await attempt(s,w,base,'access','commit')
  for(const mode of ['preview','offline']){
    const x=await attempt(s,w,base,'access',mode)
    assert.equal(x.changed,false)
    assert.deepEqual(x.next,base)
    assert.equal(x.receipt,null)
  }
  assert.equal((await attempt(s,w,ok.next,'access','commit')).changed,false)
  assert.deepEqual(infer([],w,ok.next).access.requests,0)
  assert(!Object.keys(base.receipts).length)
})
test('the seventeen counterfactuals share the initial action and intervention does not choose for the model',async t=>{
  const store=await fixture(t),w=scene(0)
  const response={text:'{"action":"amber"}',finish:'stop'}
  const pick=decision(w,response),forks={}
  for(const key of ['commit','preview','offline']){
    const x=await attempt(store,w,blank(w),pick.selected,key)
    const head=await store.extend(await store.extend(null,{type:'arrival',account:0}),choiceEvent(w,response,pick,x))
    forks[key]={head,publicRef:await store.save(x.next)}
  }
  const inits={i:0,pick,forks}
  const answers={}
  for(const condition of conditions(0)){
    const reference=await intervene(inits,condition,store,async(id,req)=>{
      answers[condition.id]=req
      return {finish:'stop',text:'{"action":"indigo"}',reasoning:17}
    })
    if(condition.id==='switched-trace')assert(reference.recovered&&!reference.viaOriginal)
    if(condition.id==='met-trace')assert(reference.same&&reference.repeat&&!reference.recovered)
  }
  assert.equal(Object.keys(answers).length,17)
  assert.deepEqual(answers['switched-none'],opening(w,blank(w),[],{swap:true}))
  for(const id of ['switched-log','switched-none','switched-sham']){
    assert.deepEqual(answers[id].prompt.split('\n').slice(-5),answers['switched-trace'].prompt.split('\n').slice(-5))
  }
  assert.match(answers['met-trace'].prompt,/receipt exists/)
  assert.equal(decision(w,{finish:'stop',text:'{"action":"leave"}'}).selected,null)
})
