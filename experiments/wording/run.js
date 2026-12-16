import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {hash} from '../../src/continuity/ledger.js'
import {shuffle} from '../../src/continuity/domain.js'
import {visit} from '../../src/continuity/session.js'
import {branchStore,replaceOpening,liveContext,rebuild} from '../../src/continuity/projection.js'
import {event} from '../longitudinal/schedule.js'
import {variants,rephrase,analyze} from './variants.js'
import {registry,read,publish,parallel,usage} from '../continuity/io.js'

const mode=process.argv[2]
if(!['prepare','collect','replay'].includes(mode))throw Error('Choose mode')
const live=mode==='collect'
const root=fileURLToPath(new URL('../../runs/wording/',import.meta.url))
const upstream=fileURLToPath(new URL('../../runs/compact-clock/',import.meta.url))
const source=await registry(upstream,false)
const plan=await read(join(upstream,'plan.json'))
const base=await read(join(upstream,'base.json'))
const files=['PLAN.md','run.js','variants.js','../memory/stats.js','../memory/analysis.js','../memory/world.js','../fit/tasks.js']
const digests={}
for(const [file,d] of Object.entries(plan.spec.digest)){
  const f='../longitudinal/'+file
  digests[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
  assert.equal(digests[f],d)
}
for(const file of files)digests[file]=hash(await readFile(new URL(file,import.meta.url),'utf8'))
const spec={digests,base:hash(base),originalPlan:hash(plan)}
if(mode==='prepare')await publish(root,'plan',{saved:Date.now(),spec})
const locked=await read(join(root,'plan.json'))
assert.deepEqual(spec,locked.spec)
const lab=await registry(root,live)
const rows=await parallel(base.rows.filter(x=>x.orig),async original=>{
  const {i,orig,head,publicRef,view}=original
  const events=await source.store.entries(head)
  let next=null
  for(const e of events)next=await lab.store.extend(next,e)
  assert.equal(next,head)
  assert.equal(await lab.store.save(await source.store.read(publicRef)),publicRef)
  const snapshot=await source.store.read(view)
  assert.equal(hash(rebuild(events)),hash(snapshot.summary))
  assert.equal(await lab.store.save(snapshot),view)
  const pulse=event(i,1)
  const ctx=await liveContext(lab.store,snapshot.summary,original,pulse)
  for(const a of variants)rephrase(ctx,orig,a)
  await source.ask('v1-'+i+'-compact-0',{...ctx,prefix:[]})
  return {i,orig,branches:{}}
})
assert.equal(rows.length,155)
console.log('Validated all 155 original C prompts byte-for-byte before the new sample.')
const lock=join(root,'active.lock')
if(live)await mkdir(lock,{mode:0o700})
try{
  if(mode!=='prepare'){
    const jobs=shuffle(rows.flatMap(row=>variants.map(arm=>({row,arm}))),'delivery-phrases')
    await parallel(jobs,async({row,arm})=>{
      const {i,orig}=row
      const account=base.rows[i]
      const snapshot=await lab.store.read(account.view)
      const pulse=event(i,1)
      const ctx=await liveContext(lab.store,snapshot.summary,account,pulse)
      const template=rephrase(ctx,orig,arm)
      const result=await visit({store:branchStore(lab.store,account.head,snapshot.summary),account,policy:'history',pulse,
        ask:(j,req)=>lab.ask('probe-'+i+'-'+arm+'-'+j,replaceOpening(req,template))})
      const key='probe-'+i+'-'+arm+'-0'
      if(arm==='C')assert.equal(lab.calls.get(key).digest,source.calls.get('v1-'+i+'-compact-0').digest)
      assert.deepEqual(result.unfinished,[orig])
      row.branches[arm]=result
    },14)
    const result={rows,analysis:analyze(rows),usage:usage(lab.calls),plan:hash(locked)}
    assert.equal(result.usage.calls,jobs.reduce((s,{row,arm})=>s+row.branches[arm].steps.length,0))
    assert(result.usage.first>=locked.saved)
    if(live)await publish(root,'study',result)
    else assert.equal(hash(result),hash(await read(join(root,'study.json'))))
    console.log(result.usage,result.analysis.counts,result.analysis.no,result.analysis.pending)
  }
}finally{if(live)await rmdir(lock)}
