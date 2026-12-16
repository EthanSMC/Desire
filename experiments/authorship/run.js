import assert from 'node:assert/strict'
import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {registry,publish,parallel,usage,read} from '../continuity/io.js'
import {hash} from '../../src/continuity/ledger.js'
import {shuffle} from '../../src/continuity/domain.js'
import {arms,enter,follow,compare} from './world.js'
import {stats} from './stats.js'
const mode=process.argv[2]
if(!['prepare','collect','replay'].includes(mode))throw Error('Choose mode')
const live=mode==='collect'
const root=fileURLToPath(new URL('../../runs/authorship/',import.meta.url))
const files=['PLAN.md','run.js','world.js','stats.js','../depth/lab.js','../memory/stats.js','../memory/analysis.js',
  '../memory/world.js','../fit/tasks.js','../continuity/io.js','../flash-api.js',
  '../../src/continuity/domain.js','../../src/continuity/ledger.js','../../src/renewal/world.js']
const digests={}
for(const f of files)digests[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
const spec={digests,start:10000,size:300}
if(mode==='prepare')await publish(root,'plan',{spec,locked:Date.now()})
const plan=await read(join(root,'plan.json'))
assert.deepEqual(spec,plan.spec)
const lock=join(root,'active.lock')
if(live)await mkdir(lock,{mode:0o700})
try{
  if(mode!=='prepare'){
    const lab=await registry(root,live)
    const entry=new Map(),decisions=new Map(),audit=new Map()
    const request=async(dest,key,q)=>{
      const reply=await lab.ask(key,q)
      dest.set(key,lab.calls.get(key))
      return reply
    }
    const report=map=>map.size?usage(map):{calls:0}
    const ids=Array.from({length:spec.size},(_,i)=>spec.start+i)
    const rows=await parallel(shuffle(ids,'authorship-start'),i=>enter(lab.store,i,q=>request(entry,'entry-'+i,q)),14)
    rows.sort((a,b)=>a.i-b.i)
    const jobs=shuffle(rows.filter(r=>r.project),'receipt-groups').flatMap(row=>
      shuffle(arms,['receipt-order',row.i]).map(arm=>({row,arm})))
    console.log('Proposals',jobs.length/4,'out of',rows.length)
    const probes=await parallel(jobs,async({row,arm})=>{
      const result=await follow(lab.store,row,arm,(j,req)=>request(decisions,'work-'+row.i+'-'+arm+'-'+j,req))
      row.branches[arm]=result.data
      return {row,arm,meta:result.metadata,question:result.probe}
    },16)
    const checkpoint={entry:report(entry),decisions:report(decisions),responses:hash(rows)}
    if(live)await publish(root,'actions',checkpoint)
    else assert.deepEqual(checkpoint,await read(join(root,'actions.json')))
    console.log('Decisions sealed',decisions.size,'separate probes',probes.length)
    await parallel(shuffle(probes,'actor-recall'),async({row,arm,meta,question})=>{
      row.probes[arm]=compare(await request(audit,'recall-'+row.i+'-'+arm,question),meta)
    },16)
    const result={rows,analysis:stats(rows),plan:hash(plan),usage:usage(lab.calls),entry:report(entry),decisions:report(decisions),attribution:report(audit)}
    assert.equal(entry.size,300)
    assert.equal(result.usage.calls,entry.size+decisions.size+audit.size)
    assert(result.entry.first>=plan.locked)
    if(jobs.length)assert(result.decisions.first>=result.entry.last&&result.attribution.first>=result.decisions.last)
    if(live)await publish(root,'study',result)
    else assert.equal(hash(result),hash(await read(join(root,'study.json'))))
    console.log(result.usage,result.analysis)
  }else console.log('Origin comparison registered without model calls')
}finally{if(live)await rmdir(lock)}
