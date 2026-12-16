import {readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {shuffle} from '../../src/continuity/domain.js'
import {hash} from '../../src/continuity/ledger.js'
import {noteOf} from '../../src/renewal/notebook.js'
import {initialRequest,initialChoice} from '../../src/renewal/single.js'
import {read,publish,registry} from '../continuity/io.js'
import {fit,evaluate} from './model.js'

const mode=process.argv[2]
if(!['lock','analyze','replay'].includes(mode))throw Error('Select lock, analyze or replay')
const root=fileURLToPath(new URL('../../runs/tendency/',import.meta.url))
const lab=fileURLToPath(new URL('../../runs/readback/',import.meta.url))
const original=fileURLToPath(new URL('../../runs/renewal/',import.meta.url))
const old=await registry(original,false)
const records=[]
for(let i=0;i<300;i++){
  const reply=await old.ask('open-'+i,initialRequest(i))
  const first=initialChoice(i,reply)
  const note=noteOf(reply)
  if(first.kind&&note.text)records.push({i,kind:first.kind,note:note.text,omitted:!first.principle})
}
assert.equal(records.length,210)
const ordered=shuffle(records.filter(r=>r.omitted),'notebook-order')
assert.equal(ordered.length,167)
const held=ordered.slice(-100)
const models=Array.from({length:20},(_,j)=>fit(records,j))
const forecast=held.map(r=>models[r.i%20](r))
const digests={}
for(const name of ['PLAN.md','model.js','run.js','../readback/run.js','../memory/stats.js','../memory/analysis.js',
  '../fit/tasks.js','../../src/renewal/notebook.js','../../src/renewal/single.js','../../src/renewal/world.js','../../src/continuity/domain.js'])
  digests[name]=hash(await readFile(new URL(name,import.meta.url),'utf8'))
const spec={input:hash(records),treatment:hash(await read(join(lab,'plan.json'))),forecast,digests}
if(mode==='lock'){
  const have=new Set((await readdir(join(lab,'calls'))).filter(x=>x.endsWith('.json')).map(s=>Number(s.split('-')[1])))
  assert(!held.some(row=>have.has(row.i)))
  await publish(root,'plan',{spec,saved:Date.now(),alreadyObserved:have.size})
}
const plan=await read(join(root,'plan.json'))
assert.deepEqual(spec,plan.spec)
console.log('Locked',held.length,'predictions. Earlier cases visible when locked:',plan.alreadyObserved)
if(mode!=='lock'&&await read(join(lab,'study.json'))){
  const study=await read(join(lab,'study.json'))
  for(const r of held)for(const a of ['H','K']){
    const req=await read(join(lab,'calls','work-'+r.i+'-'+a+'-0.json'))
    assert(req.begin>plan.saved,'A forecast did not precede a decision')
  }
  const result=evaluate(forecast,study.rows)
  if(mode==='analyze')await publish(root,'study',result)
  else assert.deepEqual(result,await read(join(root,'study.json')))
  console.log(result.all,result.conflict,result.byInitial)
}
