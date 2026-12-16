import { readFile, appendFile, mkdir, writeFile } from 'node:fs/promises'
import { flash, readKey, settings } from '../flash-api.js'
import { promptId } from '../flash-study.js'
import { expandedDesign } from './expand.js'
import { namedOffer, namedSide } from './named.js'
import { system, shuffled, random } from './tasks.js'
import { runStudy } from './study.js'
import { single } from './single.js'
import assert from 'node:assert/strict'

const mode = process.argv[2]
if (!['replay','collect'].includes(mode)) throw Error('Choose replay or collect')
const dir = new URL('../../runs/fit-300/',import.meta.url)
const target = 300
const deck = expandedDesign()
const replay = mode === 'replay'
const send = replay ? null : flash(readKey())
const cache = new Map(), added = new Set(), checked = new Set()
await mkdir(dir,{recursive:true, mode:0o700})
const log = new URL('answers.jsonl', dir)
const load = async (path, prefix, original) => {
  const text = await readFile(new URL(path,dir),'utf8').catch(e=>{
    if(!original && e.code==='ENOENT') return ''
    throw e
  })
  for(const line of text.trim().split('\n').filter(Boolean)) {
    const item=JSON.parse(line)
    const id=prefix+item.id
    assert(!cache.has(id))
    cache.set(id,item)
    if(!original) added.add(id)
  }
}
await load('../fit-named/answers.jsonl','',true)
await load('../fit-single/answers.jsonl','single/',true)
await load('answers.jsonl','',false)
const lanes=Array.from({length:8},()=>Promise.resolve())
let next=0, failure, writes=Promise.resolve()
async function run(id,req) {
  if(failure) throw failure
  const hash = promptId(req)
  let record = cache.get(id)
  if (!record) {
    if(replay) throw Error('Missing cached response ' + id)
    if (Number(id.replace(/^single\//,'').split('/')[0])<144) throw Error('Missing original reply')
    if (added.size>=3300) throw Error('Unexpected number of extra requests')
    const reply = await send({...req,json:true})
    record={ id,hash,...reply }
    writes=writes.then(()=>appendFile(log,JSON.stringify(record)+'\n',{mode:0o600}))
    await writes
    cache.set(id,record)
    added.add(id)
    if(added.size%250===0) console.log('Additional replies',added.size)
  }
  if(record.hash!==hash || record.model!==settings.model) throw Error('Prompt or model changed for '+id)
  checked.add(id)
  return record.finish==='stop'?record.text:''
}
const ask=(id,req)=>{
  const i=next++%lanes.length
  const result=lanes[i].then(()=>run(id,req))
  lanes[i]=result.catch(e=>{ failure??=e })
  return result
}
const usage = ids => {
  const rows=[...ids].map(k=>cache.get(k))
  const total=field=>rows.reduce((s,r)=>s+r[field],0)
  return {calls:rows.length,input:total('input'),cached:total('cached'),output:total('output'),
    truncated:rows.filter(r=>r.finish!=='stop').length}
}

try {
  let seen=0, stable=0
  const rng=random(92686)
  while(stable<target) {
    const n=seen===0?144:seen===144?156:Math.min(36,target-stable)
    const block=deck.slice(seen,seen+n)
    if(!block.length) throw Error('Candidate deck exhausted')
    const jobs=shuffled(block,rng).map(async c=>{
      const selected=await Promise.all([0,1].map(async t=>{
        const prompt=namedOffer(c.cards,t===0 ? c.flip : !c.flip)
        return namedSide(await ask(c.id+'/pick/'+t,{system,prompt}),c.cards)
      }))
      return selected[0]!==null && selected[0]===selected[1]
    })
    seen+=block.length
    stable+=(await Promise.all(jobs)).filter(Boolean).length
    console.log('Candidates',seen,'consistent',stable)
  }
  assert.equal(stable,target)
  const cases=deck.slice(0,seen)
  const rows=await runStudy(ask,cases,true)
  assert.equal(rows.filter(r=>r.stable).length,target)
  const short=await single((id,req)=>ask('single/'+id,req),rows,cases)
  assert.equal(short.length,target)
  assert.equal(checked.size,cache.size)
  const base=JSON.parse(await readFile(new URL('../fit-named/study.json',dir)))
  const early=JSON.parse(await readFile(new URL('../fit-single/study.json',dir)))
  assert.deepEqual(rows.slice(0,144),base.rows)
  assert.deepEqual(short.slice(0,87),early.rows)
  const report={settings:base.settings,usage:usage(checked),additional:usage(added),rows,short}
  const filename=new URL('study.json',dir)
  if (replay) {
    assert.deepEqual(report,JSON.parse(await readFile(filename)))
    console.log('Verified all original and added results offline.')
  } else {
    await writeFile(filename, JSON.stringify(report,null,2)+'\n',{mode:0o600})
  }
  console.log(report.usage,report.additional)
} finally {
  await Promise.all(lanes)
}
