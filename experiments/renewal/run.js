import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {join} from 'node:path'
import {hash} from '../../src/continuity/ledger.js'
import {shuffle} from '../../src/continuity/domain.js'
import {start,follow,initialRequest} from '../../src/renewal/single.js'
import {registry,publish,read,usage,parallel} from '../continuity/io.js'
import {summary} from './analyze.js'
const mode=process.argv[2]
if(!['prepare','collect','replay'].includes(mode))throw Error('Choose a mode')
const live=mode==='collect'
const root=fileURLToPath(new URL('../../runs/renewal/',import.meta.url))
const files=['run.js','analyze.js','PLAN.md','../memory/stats.js','../memory/analysis.js','../fit/tasks.js',
  '../memory/world.js','../continuity/io.js','../flash-api.js','../../src/renewal/world.js','../../src/renewal/single.js',
  '../../src/continuity/domain.js','../../src/continuity/ledger.js']
const filesHash={}
for(const f of files)filesHash[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
if(mode==='prepare')await publish(root,'plan',{filesHash,saved:Date.now(),size:300})
const plan=await read(join(root,'plan.json'))
assert.deepEqual(plan.filesHash,filesHash)
const lock=join(root,'active.lock')
if(live)await mkdir(lock,{mode:0o700})
async function study(){
  const {ask,store,calls}=await registry(root,live)
  const cases=shuffle(Array.from({length:plan.size},(_,i)=>i),'renewal-start')
  const rows=await parallel(cases,async i=>{
    const r=await ask('open-'+i,initialRequest(i))
    return {...await start(store,i,r),paths:{},donor:null}
  },16)
  rows.sort((x,y)=>x.i-y.i)
  const assignments=[]
  const donors=shuffle(rows.filter(x=>x.pick.principle),'renewal-donor')
  for(const row of rows){
    if(!row.pick.kind)continue
    assignments.push({row,arm:'H',memo:null})
    if(!row.pick.principle)continue
    assignments.push({row,arm:'K',memo:{mine:true,text:row.pick.principle,origin:row.head}})
    const group=donors.filter(r=>r.pick.kind===row.pick.kind)
    if(group.length>1){
      const next=group[(group.indexOf(row)+1)%group.length]
      assert.notEqual(row.i,next.i)
      row.donor=next.i
      assignments.push({row,arm:'Y',memo:{mine:false,text:next.pick.principle,origin:next.head}})
    }
  }
  console.log('Initial workspaces',rows.length,'drafts',rows.filter(r=>r.pick.kind).length,'writers',donors.length,'trajectories',assignments.length)
  await parallel(shuffle(assignments,'renewal-branches'),async({row,arm,memo})=>{
    row.paths[arm]=await follow(store,row,memo,(j,req)=>ask('work-'+row.i+'-'+arm+'-'+j,req))
  },16)
  for(const r of rows)if(r.paths.H&&!r.pick.principle)r.paths.K=r.paths.H
  assert.equal(calls.size,plan.size+assignments.reduce((s,{row,arm})=>s+row.paths[arm].operations.length,0))
  const result={rows,analysis:summary(rows),usage:usage(calls),plan:hash(plan)}
  assert(result.usage.first>=plan.saved)
  if(live)await publish(root,'study',result)
  else assert.equal(hash(result),hash(await read(join(root,'study.json'))))
  console.log(result.usage,result.analysis.initial)
  console.log('All',result.analysis.all.H,result.analysis.all.K,result.analysis.all.changes.renewed)
  console.log('Note subset',result.analysis.matched,'pass',result.analysis.pass)
}
try{
  if(mode!=='prepare')await study()
  else console.log('Registered without paid calls',hash(plan))
}finally{if(live)await rmdir(lock)}
