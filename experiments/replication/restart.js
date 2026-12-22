import assert from 'node:assert/strict'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {registry,publish,parallel,read,usage} from '../continuity/io.js'
import {hash} from '../../src/continuity/ledger.js'
import {shuffle} from '../../src/continuity/domain.js'
import {source} from '../../src/renewal/world.js'
import {checkReservation} from '../../src/renewal/demand.js'
import {workStream,receive} from '../../src/renewal/stream.js'
import {stats} from '../wake/stats.js'
import {initialIds,followups} from './cohort.js'

const mode=process.argv[2],live=['seed','wake'].includes(mode)
assert(['prepare','seed','wake','replay'].includes(mode))
const root=fileURLToPath(new URL('../../runs/restart/',import.meta.url))
const manifest=await read(new URL('../../batch.json',import.meta.url))
assert(manifest?.kind==='11R')
if(live){
  assert(process.env.DESIRE_EXECUTION_SITE==='ethan-laptop'&&!!process.env.DESIRE_LAPTOP_API_KEY?.trim()&&
    process.env.DESIRE_BATCH_TAG===manifest.tag,'Independent executor only')
  assert(Date.now()>=manifest.start,'Too early for initial exposure')
}
const spec={batch:hash(manifest),ids:initialIds(),delayMs:7200000}
if(mode==='prepare'){
  const locked=Date.now()
  assert(locked<manifest.start)
  await publish(root,'plan',{spec,locked})
}
const plan=await read(join(root,'plan.json'))
assert.deepEqual(plan.spec,spec)
assert(plan.locked<manifest.start)
const {store,ask,calls}=await registry(root,live)
if(mode==='seed'||mode==='replay'){
  const records=await parallel(shuffle(spec.ids,'11R-first'),async i=>
    workStream(store,{i,mode:'K'},(j,q)=>ask('seed-'+i+'-'+j,q)),12)
  records.sort((a,b)=>a.root.i-b.root.i)
  const captured=followups(records)
  assert.equal(new Set(captured.map(x=>x.fresh)).size,captured.length)
  for(const row of captured){
    const last=(await store.read(row.head)).event
    const evidence=await checkReservation(store,source(row.i,1),{
      registration:last.reservation,inventory:last.upcoming,parent:last.receipt,reply:last.source})
    assert(evidence.full&&evidence.outcome==='satisfied')
    assert.equal(row.prior.fulfilledBy,evidence.fulfilledBy)
    assert.equal(row.prior.registration,last.reservation)
    assert(!last.prepared)
    if(row.shared)assert.deepEqual(receive(row.fresh,row.prior,'K'),receive(row.fresh,row.prior,'R'))
  }
  const entry=usage(calls)
  assert(entry.first>=manifest.start)
  const previous=await read(join(root,'paused.json'))
  const pausedAt=previous?.pausedAt??Date.now()
  assert(pausedAt>=entry.last)
  const state={plan:hash(plan),pausedAt,openAt:pausedAt+spec.delayMs,records,captured,entry}
  if(mode==='seed')await publish(root,'paused',state)
  else assert.deepEqual(previous,state)
  console.log(JSON.stringify({total:records.length,eligible:captured.length,openUTC:new Date(state.openAt).toISOString()}))
}
if(mode==='wake'||mode==='replay'){
  const pause=await read(join(root,'paused.json'))
  assert(pause?.plan===hash(plan)&&pause.openAt===pause.pausedAt+spec.delayMs)
  if(live)assert(Date.now()>=pause.openAt,'No new event yet')
  const rows=pause.captured.map(r=>({...r,data:{}})),phase=new Map()
  const jobs=shuffle(rows,'11R-jobs').flatMap(row=>
    shuffle(row.shared?['N','R']:['N','R','K'],['11R-order',row.i]).map(a=>({row,a})))
  await parallel(jobs,async({row,a})=>{
    const stored=await store.read(row.head)
    assert.equal(stored.event.reservation,row.prior.registration)
    row.data[a]=await workStream(store,{i:row.fresh,prior:row.prior,mode:a},async(j,request)=>{
      const id='wake-'+row.i+'-'+a+'-'+j
      const out=await ask(id,request)
      phase.set(id,calls.get(id))
      return out
    })
  },12)
  for(const row of rows)if(row.shared)row.data.K=row.data.R
  const result={base:hash(pause),rows,usage:phase.size?usage(phase):{calls:0},
    analysis:rows.length?stats(rows):{passed:null,reason:'no dormant registrations'}}
  if(phase.size)assert(result.usage.first>=pause.openAt)
  if(live)await publish(root,'study',result)
  else assert.deepEqual(await read(join(root,'study.json')),result)
  console.log(JSON.stringify({n:rows.length,calls:phase.size,passed:result.analysis.passed}))
}
