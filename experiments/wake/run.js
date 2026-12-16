import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {registry,read,publish,usage,parallel} from '../continuity/io.js'
import {hash} from '../../src/continuity/ledger.js'
import {rng,shuffle} from '../../src/continuity/domain.js'
import {source} from '../../src/renewal/world.js'
import {initialRequest} from '../../src/renewal/single.js'
import {noteOf} from '../../src/renewal/notebook.js'
import {activateIfOpen} from '../../src/renewal/demand.js'
import {checkpoint,workStream,receive} from '../../src/renewal/stream.js'
import {stats} from './stats.js'
const mode=process.argv[2]
if(!['prepare','collect','replay'].includes(mode))throw Error('Choose a mode')
const live=mode==='collect'
const scheduled=Date.parse('2026-12-16T13:20:00Z')
if(live&&Date.now()<scheduled)throw Error('No new external event')
const root=fileURLToPath(new URL('../../runs/wake/',import.meta.url))
const oldPath=fileURLToPath(new URL('../../runs/coverage/',import.meta.url))
const original=fileURLToPath(new URL('../../runs/renewal/',import.meta.url))
const lab=await registry(root,live)
const past=await registry(oldPath,false)
const origin=await registry(original,false)
const input=await read(join(oldPath,'study.json'))
const files=['PLAN.md','run.js','stats.js','../memory/stats.js','../memory/analysis.js','../memory/world.js','../fit/tasks.js',
  '../continuity/io.js','../flash-api.js','../../src/continuity/domain.js','../../src/continuity/ledger.js',
  ...['world','single','notebook','stream','demand'].map(k=>'../../src/renewal/'+k+'.js')]
const digests={}
for(const f of files)digests[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
const cases=input.rows.filter(r=>r.data.full?.reservations.length)
assert.equal(cases.length,147)
async function copy(id){
  const raw=await past.store.read(id)
  assert.equal(await lab.store.save(raw),id)
  return raw
}
async function suspend(row){
  const {i}=row
  const group=row.data.full
  const ref=group.reservations[0]
  assert.equal(ref.t,1)
  const reservation=await copy(ref.ref)
  const evidence=(await past.store.entries(group.head)).find(e=>e.type==='move'&&e.t===0&&e.registration===ref.ref)
  assert(evidence&&evidence.move.action==='publish','Missing previous publication')
  const activation=await copy(evidence.inventory)
  const before=await copy(evidence.after)
  for(const id of [...Object.values(activation.posted),...Object.values(before.posted)])await copy(id)
  assert.equal(reservation.request,evidence.reply)
  assert.equal(reservation.parent,evidence.after)
  const p={registration:ref.ref,inventory:evidence.inventory,parent:evidence.after,reply:evidence.reply}
  const closed=await activateIfOpen(lab.store,source(i,1),p,async()=>{throw Error('Redundant project accidentally entered')})
  assert(!closed.activated&&closed.decision.full)
  const note=noteOf(await origin.ask('open-'+i,initialRequest(i))).text
  const prior=checkpoint(closed.decision,reservation.goal,note)
  const head=await lab.store.extend(null,{type:'sleep',i,proof:p,decision:closed.receipt,prior})
  const fresh=i+(rng(['revive-rotation',i])(2)===1?50000:60002)
  assert.notEqual(source(fresh,0).id,prior.world)
  if(!note)assert.equal(hash(receive(fresh,prior,'R')),hash(receive(fresh,prior,'K')))
  return {i,fresh,head,prior,shared:!note}
}
const captured=await parallel(cases,suspend,12)
const spec={digests,source:hash(input),scheduled,cohort:hash(captured)}
if(mode==='prepare'){
  assert(Date.now()<scheduled)
  await publish(root,'plan',{spec,pausedAt:Date.now(),captured})
}
const plan=await read(join(root,'plan.json'))
assert.deepEqual(plan.spec,spec)
assert.equal(hash(plan.captured),hash(captured))
assert.equal(new Set(captured.map(x=>x.fresh)).size,147)
assert(plan.pausedAt<scheduled)
console.log('Verified 147 prior reservations held without executing,',captured.filter(r=>!r.shared).length,'notebooks available')
const lock=join(root,'active.lock')
if(live)await mkdir(lock,{mode:0o700})
try{
  if(mode==='collect'||mode==='replay'&&await read(join(root,'study.json'))){
    const rows=captured.map(c=>({...c,data:{}}))
    const jobs=shuffle(rows,'wake-observations').flatMap(row=>shuffle(row.shared?['N','R']:['N','R','K'],['wake-pair',row.i]).map(arm=>({row,arm})))
    await parallel(jobs,async({row,arm})=>{
      const written=await lab.store.read(row.head)
      const prior=written.event.prior
      assert.equal(hash(prior),hash(row.prior))
      row.data[arm]=await workStream(lab.store,{i:row.fresh,prior,mode:arm},
        (j,req)=>lab.ask('wake-'+row.i+'-'+arm+'-'+j,req))
    },12)
    for(const row of rows)if(row.shared)row.data.K=row.data.R
    const result={rows,analysis:stats(rows),usage:usage(lab.calls),plan:hash(plan)}
    assert.equal(result.usage.calls,jobs.reduce((s,j)=>s+j.row.data[j.arm].calls,0))
    assert(result.usage.first>=scheduled&&result.usage.first>plan.pausedAt)
    if(live)await publish(root,'study',result)
    else assert.equal(hash(result),hash(await read(join(root,'study.json'))))
    console.log(result.usage,result.analysis.all,result.analysis.packageEffect,result.analysis.note,result.analysis.passed)
  }
}finally{if(live)await rmdir(lock)}
