import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {registry,publish,parallel,usage,read} from '../continuity/io.js'
import {hash} from '../../src/continuity/ledger.js'
import {shuffle} from '../../src/continuity/domain.js'
import {initialRequest} from '../../src/renewal/single.js'
import {compatibleStart} from '../../src/renewal/notebook.js'
import {allocation,trajectory,startId,sampleSize} from './lab.js'
import {analyze} from './stats.js'

const root=fileURLToPath(new URL('../../runs/adaptation/',import.meta.url))
const mode=process.argv[2]
if(!['prepare','collect','replay'].includes(mode))throw Error('Choose a mode')
const live=mode==='collect'
const batch=await read(new URL('../../batch.json',import.meta.url))
if(!batch||batch.kind!=='12')throw Error('Use the isolated replication launcher')
if(live){
  if(process.env.DESIRE_EXECUTION_SITE!=='ethan-laptop'||!process.env.DESIRE_LAPTOP_API_KEY?.trim()||
     process.env.DESIRE_BATCH_TAG!==batch.tag)throw Error('Not an authorized independent executor')
  if(Date.now()<batch.start)throw Error('The declared start has not arrived')
}
const digests={}
for(const name of ['run.js','PLAN.md','lab.js','stats.js','../continuity/io.js','../flash-api.js',
  '../memory/stats.js','../memory/analysis.js','../memory/world.js','../fit/tasks.js',
  '../../src/continuity/domain.js','../../src/continuity/ledger.js',
  '../../src/renewal/world.js','../../src/renewal/single.js','../../src/renewal/notebook.js']){
  digests[name]=hash(await readFile(new URL(name,import.meta.url),'utf8'))
}
const spec={startId,sampleSize,batch:hash(batch),digests}
const saved=await read(join(root,'plan.json'))
if(mode==='prepare'&&!saved){
  const locked=Date.now()
  assert(locked<batch.start)
  await publish(root,'plan',{spec,locked})
}
const plan=await read(join(root,'plan.json'))
assert.deepEqual(plan.spec,spec)
assert(plan.locked<batch.start)
const lock=join(root,'active.lock')
if(live)await mkdir(lock,{mode:0o700})
async function archive(name,record){
  if(live)await publish(root,name,record)
  else assert.equal(hash(record),hash(await read(join(root,name+'.json'))),name+' changed during replay')
}
try{
  if(mode!=='prepare'){
    const {store,calls,ask}=await registry(root,live)
    const ids=shuffle(Array.from({length:sampleSize},(_,j)=>startId+j),'adaptation-start')
    const rows=await parallel(ids,async i=>{
      const out=await ask('open-'+i,initialRequest(i))
      return {...await compatibleStart(store,i,out),paths:{}}
    },12)
    rows.sort((a,b)=>a.i-b.i)
    const jobs=allocation(rows)
    const entry=usage(calls)
    assert(entry.first>=batch.start)
    const grouping=jobs.map(({i,arm,condition,note})=>({i,arm,condition,noteSource:note?.head??null}))
    await archive('groups',{entry,grouping,roots:rows.map(r=>r.head)})
    const lookup=new Map(rows.map(r=>[r.i,r]))
    const decisions=new Map()
    await parallel(jobs,async job=>{
      const {i,arm,condition}=job
      const row=lookup.get(i),key=arm+'-'+condition
      row.paths[key]=await trajectory(store,row,job,async(step,request)=>{
        const name='work-'+i+'-'+key+'-'+step
        const out=await ask(name,request)
        decisions.set(name,calls.get(name))
        return out
      })
    },12)
    const analysis=analyze(rows)
    const result={rows,analysis,entry,plan:hash(plan),usage:usage(calls),
      decisions:decisions.size?usage(decisions):{calls:0}}
    if(decisions.size)assert(result.decisions.first>=entry.last)
    assert.equal(result.usage.calls,sampleSize+Object.values(analysis.observed).reduce((n,x)=>n+x.calls,0))
    await archive('study',result)
    console.log(JSON.stringify({flow:analysis.flow,calls:result.usage.calls,passed:analysis.passed}))
  }else console.log('Study 12 sealed without model calls.')
}finally{if(live)await rmdir(lock)}
