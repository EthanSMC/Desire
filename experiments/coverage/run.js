import assert from 'node:assert/strict'
import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {hash} from '../../src/continuity/ledger.js'
import {shuffle} from '../../src/continuity/domain.js'
import {initialRequest,start} from '../../src/renewal/single.js'
import {arms,run} from './world.js'
import {analysis} from './analysis.js'
import {publish,read,usage,parallel,registry} from '../continuity/io.js'

const mode=process.argv[2]
if(!['prepare','collect','replay'].includes(mode))throw Error('Select prepare, collect or replay')
const live=mode==='collect'
const root=fileURLToPath(new URL('../../runs/coverage/',import.meta.url))
const upstream=fileURLToPath(new URL('../../runs/renewal/',import.meta.url))
const files=['PLAN.md','run.js','analysis.js','world.js','../memory/stats.js','../memory/analysis.js',
  '../memory/world.js','../fit/tasks.js','../continuity/io.js','../flash-api.js',
  '../../src/renewal/world.js','../../src/renewal/single.js','../../src/continuity/ledger.js','../../src/continuity/domain.js']
const digests={}
for(const f of files)digests[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
const upstreamPlan=await read(join(upstream,'plan.json'))
const incoming=await registry(upstream,false)
const lab=await registry(root,live)
const rows=await parallel(Array.from({length:300},(_,i)=>i),async i=>{
  const raw=await incoming.ask('open-'+i,initialRequest(i))
  const original=await start(lab.store,i,raw)
  assert.equal(hash(await incoming.store.read(original.head)),original.head)
  if(original.draft)assert.equal(hash(await incoming.store.read(original.draft)),original.draft)
  return {...original,data:{}}
},12)
assert.equal(rows.filter(r=>r.pick.kind).length,248)
const spec={digests,upstream:hash(upstreamPlan),origins:hash(rows),size:rows.length}
if(mode==='prepare')await publish(root,'plan',{spec,saved:Date.now()})
const plan=await read(join(root,'plan.json'))
assert.deepEqual(spec,plan.spec)
console.log('All',rows.length,'first decisions and 248 drafts matched the original objects.')
const path=join(root,'active.lock')
if(live)await mkdir(path,{mode:0o700})
try{
  if(mode!=='prepare'){
    const jobs=shuffle(rows.filter(x=>x.pick.kind),'saturation-workspaces')
      .flatMap(row=>shuffle(arms,['coverage-order',row.i]).map(arm=>({row,arm})))
    await parallel(jobs,async({row,arm})=>{
      row.data[arm]=await run(lab.store,row,arm,(j,request)=>lab.ask('view-'+row.i+'-'+arm+'-'+j,request))
    },12)
    const result={rows,analysis:analysis(rows),usage:usage(lab.calls),plan:hash(plan)}
    assert.equal(result.usage.calls,jobs.reduce((n,{row,arm})=>n+row.data[arm].actions.length,0))
    assert(result.usage.first>=plan.saved)
    if(live)await publish(root,'study',result)
    else assert.equal(hash(result),hash(await read(join(root,'study.json'))))
    console.log(result.usage,result.analysis.counts,result.analysis.saturation,result.analysis.reassignment,'pass',result.analysis.pass)
  }
}finally{if(live)await rmdir(path)}
