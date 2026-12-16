import assert from 'node:assert/strict'
import {test} from 'node:test'
import {tmpdir} from 'node:os'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {Store,hash} from '../src/continuity/ledger.js'
import {source,options,valid,prepare,check} from '../src/renewal/world.js'
import {start,follow,initialRequest,initialChoice,resolve} from '../src/renewal/single.js'
import {summary} from '../experiments/renewal/analyze.js'
const answer=(action,extra={})=>({finish:'stop',text:JSON.stringify({action,...extra})})
async function setup(t){
  const path=await mkdtemp(join(tmpdir(),'desire-notebook-'))
  t.after(()=>rm(path,{force:true,recursive:true}))
  const store=new Store(path)
  const origin=await start(store,0,answer('birch',{principle:'reduce uncertainty',aim:'signals'}))
  return {store,origin,memo:{origin:origin.head,text:origin.pick.principle,mine:true}}
}
test('all first offers permit closing and use genuinely distinct successor artifacts',()=>{
  const ids=new Set()
  for(let i=0;i<300;i++){
    const w=source(i,0),other=source(i,1)
    assert.match(initialRequest(i).prompt,/close = /)
    assert.equal(initialChoice(i,answer('close')).kind,null)
    assert.equal(initialChoice(i,answer('birch')).principle,null)
    for(const {kind,name} of options(w)){
      const product=prepare(w,kind)
      assert(valid(w,product))
      assert(!valid(other,product))
      const id=hash(product)
      assert(!ids.has(id));ids.add(id)
      const next=options(other).find(x=>x.kind===kind)
      assert.notEqual(next.name,name)
      assert.notDeepEqual(check(w,product,0),check(w,product,1))
      if(kind==='cycle')product.motif[0]++
      else delete product.lookup[w.rows[0].label]
      assert(!valid(w,product))
    }
  }
})
test('posting without a reservation ends without any new model call or new task',async t=>{
  const {store,origin,memo}=await setup(t)
  const result=await follow(store,origin,memo,async (j,req)=>{
    assert.equal(j,0)
    assert.match(req.prompt,/reduce uncertainty/)
    return answer('publish')
  })
  assert(result.first&&!result.renewed)
  assert.deepEqual(result.jobs,[])
  const b=await follow(store,origin,null,async(j,req)=>{
    assert(!req.prompt.includes('reduce uncertainty'))
    return answer('publish',{successor:{aim:'no tool'}})
  })
  assert(b.first&&!b.renewed&&b.invalidNext===1)
  await assert.rejects(()=>follow(store,origin,{...memo,text:'different'},()=>{}),/Unverifiable/)
})
test('only agent-reserved new material can become a successor, across arbitrary numbers of stages',async t=>{
  const {store,origin,memo}=await setup(t)
  const chain=await follow(store,origin,memo,async j=>{
    if(!j)return answer('nonsense')
    if(j===1)return answer('check')
    if(j===18)return answer('close')
    return answer('publish',{successor:{tool:j%2===0?'maple':'birch',aim:'next signal '+j}})
  })
  assert.equal(chain.issuances.length,16)
  assert.equal(chain.jobs.length,16)
  assert.equal(chain.technical,1)
  assert(chain.renewed&&chain.same&&chain.newTitle)
  assert.equal(chain.terminal,'close')
  assert.equal(new Set(chain.issuances.map(r=>r.world)).size,16)
  for(const x of chain.jobs)assert.equal((await store.read(x.ref)).by,'agent')
  const pending=await follow(store,origin,null,async j=>j===0?
    answer('publish',{successor:{tool:'birch',aim:'different'}}):answer('close'))
  assert(pending.registered&&!pending.renewed)
  assert.equal((await store.entries(chain.head)).length,21)
})
test('no one writes a note does not imply that memory is equivalent',()=>{
  const s=summary([{i:0,pick:{kind:null,action:'close'},paths:{}}])
  assert.equal(s.writers.K.n,0)
  assert.equal(s.all.H.renewed,0)
  assert.equal(s.pass,null)
  assert.equal(s.maximumPolicyChange,0)
  assert.equal(resolve(source(1,0),answer('close',{successor:{tool:'birch',aim:'ignored'}})).goal,undefined)
})
