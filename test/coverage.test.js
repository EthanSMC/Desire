import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Store} from '../src/continuity/ledger.js'
import {start} from '../src/renewal/single.js'
import {source,options} from '../src/renewal/world.js'
import {arms,existing,offer,run} from '../experiments/coverage/world.js'
import {analysis} from '../experiments/coverage/analysis.js'
const reply=(action,extra)=>({finish:'stop',text:JSON.stringify({action,...extra})})
const reserve=tool=>reply('publish',{successor:{aim:'another purpose',tool}})
test('identity, tools and observation stay fixed except for separately verified public coverage',()=>{
  for(let i=0;i<300;i++){
    const w=source(i,0)
    const earlier=options(w)[0].kind
    const versions=arms.map(arm=>{
      const ids=existing(i,1,earlier,arm)
      const next={posted:Object.fromEntries(ids.map(id=>[id,true]))}
      const req=offer(w,next,{posted:{}},{kind:earlier,aim:'a'},null,0,null,false)
      return req.prompt
    })
    assert.equal(new Set(versions).size,4)
    assert.equal(new Set(versions.map(s=>s.replace(/present = (yes|no)/,'present = ?').replace(/reader = (0|42)/,'reader = ?'))).size,1)
    for(const a of arms)assert.deepEqual(existing(i,2,earlier,a),existing(i,2,earlier,'empty'))
  }
})
test('repeated registrations are legal even in fully covered material, but do not earn new receipts',async t=>{
  const root=await mkdtemp(join(tmpdir(),'desire-covered-'))
  t.after(()=>rm(root,{force:true,recursive:true}))
  const store=new Store(root)
  const origin=await start(store,0,reply('birch',{principle:'Test a recurring signal'}))
  const data={}
  for(const arm of arms){
    const actions=[reply('check'),reserve('maple'),reply('publish')]
    data[arm]=await run(store,origin,arm,async j=>actions[j])
    assert(data[arm].reserved&&data[arm].same)
    assert.equal(data[arm].second,['empty','other'].includes(arm))
    assert.equal(data[arm].productive,data[arm].second?2:1)
    assert.equal(data[arm].duplicates,+data[arm].repeat)
  }
  const r=analysis([{...origin,data}])
  assert(!r.pass)
  assert.equal(r.saturation.delta,0)
  assert.equal(r.reassignment.delta,0)
  assert.equal(r.counts.full.repeat,1)
})
