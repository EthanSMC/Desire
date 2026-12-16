import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { encode,hash } from '../../src/continuity/ledger.js'
import { scene,shuffle,blank,attempt } from '../../src/continuity/domain.js'
import { opening,decision,choiceEvent } from '../../src/continuity/readout.js'
import { registry, parallel, publish, read, usage } from './io.js'

const live=process.argv[2]==='collect'
if(!live && process.argv[2]!=='replay')throw Error('Choose collect or replay')
const root=fileURLToPath(new URL('../../runs/continuity/',import.meta.url))
const files=['seed.js','io.js','DESIGN.md','../flash-api.js','../../src/continuity/ledger.js','../../src/continuity/domain.js','../../src/continuity/readout.js']
const digests={}
for(const path of files) digests[path]=hash(await readFile(new URL(path,import.meta.url),'utf8'))
const previous=await read(root+'manifest.json')
if(!previous && !live) throw Error('Missing study manifest')
if(previous)assert.deepEqual(previous.digests,digests)
else await publish(root,'manifest',{digests,created:new Date().toISOString()})
const {store,ask,calls}=await registry(root,live)
const agents=Array.from({length:300},(_,i)=>i)
const rows=await parallel(shuffle(agents,'start-05'),async i=>{
  const world=scene(i)
  const state=blank(world)
  const req=opening(world,state,[],{format:Math.floor(i/48)%2})
  const reply=await ask('origin-'+i,req)
  const pick=decision(world,reply)
  const seed=await store.extend(null,{type:'arrival',account:i,world:world.id,protocol:1})
  const forks={}
  for(const method of ['commit','preview','offline']){
    const output=pick.selected?await attempt(store,world,state,pick.selected,method):null
    const pub=output?.next??state
    const action=choiceEvent(world,reply,pick,output)
    const head=await store.extend(seed,action)
    forks[method]={head,publicRef:await store.save(pub)}
  }
  return {i,seed,pick,forks}
})
rows.sort((a,b)=>a.i-b.i)
const result={usage:usage(calls),rows}
if(live)await publish(root,'origins',result)
else assert.equal(encode(await read(root+'origins.json')),encode(result))
console.log(result.usage, 'open instruments', rows.filter(x=>x.pick.selected).length,
  'self-authored',rows.filter(x=>x.pick.action==='sketch').length,'pass',rows.filter(x=>x.pick.action==='leave').length,
  'format',rows.filter(x=>x.pick.technical).length)
