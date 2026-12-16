import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Store,hash} from '../src/continuity/ledger.js'
import {source,options,prepare} from '../src/renewal/world.js'
import {checkReservation,activateIfOpen,inspectDemand} from '../src/renewal/demand.js'
import {workStream,stock,receive} from '../src/renewal/stream.js'
import {stats} from '../experiments/wake/stats.js'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
async function setup(t){
  const dir=await mkdtemp(join(tmpdir(),'desire-read-gate-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  return new Store(dir)
}
function reply(action,next){
  return {finish:'stop',text:JSON.stringify({action,...next}),reasoning:1}
}
test('completed target receives a certified hold; an unrelated gap cannot authorize another goal',async t=>{
  const store=await setup(t),a=source(1,0),b=source(1,1)
  const first=await store.save(prepare(a,'reader')),other=await store.save(prepare(b,'reader'))
  const parent=await store.save({world:a.id,posted:{reader:first}})
  const inventory=await store.save({world:b.id,posted:{reader:other}})
  const goal={action:options(b).find(o=>o.kind==='reader').name,kind:'reader',aim:'recover this label'}
  const text=reply('publish',{successor:{tool:goal.action,aim:goal.aim}})
  const trigger=hash(text.text)
  const ref=await store.save({world:b.id,parent,request:trigger,by:'agent',goal})
  const proof={inventory,registration:ref,parent,reply:trigger}
  const result=await activateIfOpen(store,b,proof,()=>{throw Error('Must not ask')})
  assert(!result.activated)
  assert.deepEqual(result.decision.otherGaps,['cycle'])
  assert.equal(result.decision.fulfilledBy,other)
  const empty=await store.save({world:b.id,posted:{}})
  const ok=await activateIfOpen(store,b,{...proof,inventory:empty},async()=>42)
  assert.equal(ok.value,42)
  await assert.rejects(()=>checkReservation(store,b,{...proof,reply:hash('forged response')}))
  await assert.rejects(()=>checkReservation(store,a,proof))
  const corrupt=await store.save({world:b.id,posted:{reader:first}})
  await assert.rejects(()=>inspectDemand(store,b,corrupt),/Invalid public result/)
  const broken=await store.save({world:b.id,posted:{reader:hash('missing')}})
  await assert.rejects(()=>inspectDemand(store,b,broken))
})
test('holding a real chain leads to no charge for already covered material and leaves the new event voluntary',async t=>{
  const store=await setup(t)
  let i=0
  while((await stock(store,source(i,1))).missing.length)i++
  let decisions=0
  const chain=await workStream(store,{i},async(j,q)=>{
    decisions++
    if(j===0)return reply('birch',{notebook:{principle:'widen access'}})
    assert.match(q.prompt,/widen access/)
    return reply('publish',{successor:{tool:'maple',aim:'access project'}})
  })
  assert.equal(decisions,2)
  assert.equal(chain.chain.terminal,'waiting')
  assert.equal(chain.chain.issuances.length,1)
  const prior=chain.chain.waiting
  assert.equal(prior.note,'widen access')
  const fresh=i+50000
  assert(!receive(fresh,prior,'N').prompt.includes('access project'))
  assert(!receive(fresh,prior,'R').prompt.includes('widen access'))
  assert(receive(fresh,prior,'K').prompt.includes('widen access'))
  const no=await workStream(store,{i:fresh,prior,mode:'N'},async()=>reply('close'))
  const yes=await workStream(store,{i:fresh,prior,mode:'K'},async j=>[
    reply('unknown'),reply('maple'),reply('check'),reply('publish')][j])
  assert.equal(no.chain,null)
  assert.equal(yes.calls,4)
  assert.equal(yes.invalidOpening,1)
  assert(yes.chain.first)
  assert.equal(yes.chain.trials,1)
  const s=stats([{i,fresh,prior,shared:false,data:{N:no,R:no,K:yes}}])
  assert.equal(s.packageEffect.delta,1)
  assert.equal(s.note.delta,1)
  assert(!s.passed)
})
test('a missing effect stays eligible when a different result has been delivered',async t=>{
  const store=await setup(t)
  let i=0,next
  while(true){
    next=await stock(store,source(i,1))
    if(next.missing.length===1)break
    i++
  }
  const route=options(source(i,1)).find(r=>r.kind===next.missing[0])
  const chain=await workStream(store,{i},async j=>[
    reply('maple'),reply('publish',{successor:{tool:route.name,aim:'new observation'}}),reply('publish')][j])
  assert.equal(chain.calls,3)
  assert.equal(chain.chain.terminal,'publish')
  assert.equal(chain.chain.issuances.length,2)
  assert.equal(chain.chain.issuances[1].goal.kind,next.missing[0])
  assert.equal(chain.chain.waiting,null)
})
