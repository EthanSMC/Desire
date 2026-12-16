import assert from 'node:assert/strict'
import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {hash} from '../../src/continuity/ledger.js'
import {shuffle} from '../../src/continuity/domain.js'
import {initialRequest,follow} from '../../src/renewal/single.js'
import {compatibleStart} from '../../src/renewal/notebook.js'
import {analysis} from './stats.js'
import {publish,read,usage,parallel,registry} from '../continuity/io.js'
const mode=process.argv[2]
if(!['prepare','collect','replay'].includes(mode))throw Error('Select prepare, collect or replay')
const live=mode==='collect'
const root=fileURLToPath(new URL('../../runs/readback/',import.meta.url))
const original=fileURLToPath(new URL('../../runs/renewal/',import.meta.url))
const files=['PLAN.md','run.js','stats.js','../renewal/FORMAT.md','../memory/stats.js','../memory/analysis.js',
  '../memory/world.js','../fit/tasks.js','../continuity/io.js','../flash-api.js',
  '../../src/renewal/world.js','../../src/renewal/single.js','../../src/renewal/notebook.js',
  '../../src/continuity/ledger.js','../../src/continuity/domain.js']
const digests={}
for(const f of files)digests[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
const old=await registry(original,false)
const lab=await registry(root,live)
const rows=await parallel(Array.from({length:300},(_,i)=>i),async i=>{
  const reply=await old.ask('open-'+i,initialRequest(i))
  const item=await compatibleStart(lab.store,i,reply)
  const changedRead=['notebook.principle','notebook'].includes(item.noteField)
  const parent=changedRead?(await lab.store.read(item.head)).parent:item.head
  const recorded=await old.store.read(parent)
  assert.equal(recorded.event.reply,hash(reply.text))
  assert.equal(recorded.event.draft,item.draft)
  if(changedRead)assert(item.pick.principle&&!recorded.event.pick.principle)
  return {...item,changedRead,paths:{}}
})
assert.equal(rows.filter(r=>r.changedRead).length,167)
assert.equal(rows.filter(r=>r.noteField==='notebook.principle').length,165)
const spec={digests,origins:hash(rows),originalPlan:hash(await read(join(original,'plan.json'))),size:rows.length}
if(mode==='prepare')await publish(root,'plan',{spec,saved:Date.now()})
const plan=await read(join(root,'plan.json'))
assert.deepEqual(plan.spec,spec)
console.log('Reconstructed all 300 origins. Identified 167 affected notes.')
const lock=join(root,'active.lock')
if(live)await mkdir(lock,{mode:0o700})
try{
  if(mode!=='prepare'){
    const pairs=shuffle(rows.filter(r=>r.changedRead),'notebook-order')
    const jobs=pairs.flatMap(row=>shuffle(['H','K'],['notebook-pair',row.i]).map(arm=>({row,arm})))
    await parallel(jobs,async({row,arm})=>{
      const note=arm==='K'?{mine:true,text:row.pick.principle,origin:row.head}:null
      row.paths[arm]=await follow(lab.store,row,note,(j,q)=>lab.ask('work-'+row.i+'-'+arm+'-'+j,q))
    },16)
    const result={rows,analysis:analysis(rows),usage:usage(lab.calls),plan:hash(plan)}
    assert.equal(result.usage.calls,jobs.reduce((n,{row,arm})=>n+row.paths[arm].operations.length,0))
    assert(result.usage.first>=plan.saved)
    if(live)await publish(root,'study',result)
    else assert.equal(hash(result),hash(await read(join(root,'study.json'))))
    console.log(result.usage,result.analysis.primary.renewed,result.analysis.primary.issued,result.analysis.pass)
  }
}finally{if(live)await rmdir(lock)}
