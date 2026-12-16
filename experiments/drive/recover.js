// Supplemental only. Uses the original replies exactly until each malformed
// action. New API requests go in a separate log. Never edits the primary study.
import assert from 'node:assert/strict'
import { readFile, appendFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { flash,readKey } from '../flash-api.js'
import { expandedDesign } from '../fit/expand.js'
import { episode } from './episode.js'
import { describe } from './statistics.js'

const mode=process.argv[2]
if(!['collect','replay'].includes(mode)) throw Error('Choose collect or replay')
const replay=mode==='replay'
const send=replay?null:flash(readKey())
const dir=new URL('../../runs/drive/',import.meta.url)
const data=async name=>JSON.parse(await readFile(new URL(name,dir),'utf8'))
const {settings,pairs}=await data('study.json')
const choices=(await data('../fit-300/study.json')).rows
const deck=expandedDesign()
const log=new URL('recovery.jsonl',dir)
const cache=new Map(), additional=new Set()
for(const file of ['actions.jsonl','recovery.jsonl']){
  const saved=await readFile(new URL(file,dir),'utf8').catch(e=>{if(e.code==='ENOENT'&&file==='recovery.jsonl')return '';throw e})
  for(const line of saved.split('\n').filter(Boolean)) {
    const row=JSON.parse(line)
    assert(!cache.has(row.key))
    cache.set(row.key,row)
    if(file==='recovery.jsonl') additional.add(row.key)
  }
}
let queue=Promise.resolve()
const ask=async(key,request)=>{
  const hash=createHash('sha256').update(JSON.stringify([settings,request])).digest('hex')
  if(cache.has(key)){
    const old=cache.get(key)
    if(old.hash!==hash) throw Error('Prompt mismatch: '+key)
    return old
  }
  if (replay) throw Error('Missing recovery step')
  let response
  for (;;) {
    try { response=await send({...request,deliberation:true});break }
    catch(error) {
      if(error.message!=='DeepSeek connection failed or timed out'&&!/^DeepSeek HTTP (429|5\d\d)$/.test(error.message)) throw error
      await wait(2200)
    }
  }
  const record={key,hash,...response}
  queue=queue.then(()=>appendFile(log,JSON.stringify(record)+'\n',{mode:0o600}))
  await queue
  cache.set(key,record)
  additional.add(key)
  return record
}
const changed=[]
const arms=['chosen','other']
for (const p of pairs) for(const arm of arms) {
  if (p[arm].termination==='invalid') changed.push({p,arm})
}
let next=0
async function worker() {
  while(next<changed.length) {
    const {p,arm}=changed[next++]
    const initial=p[arm]
    p[arm]=await episode(deck[p.id],choices[p.id].choices[0].text,arm,ask,{repair:true})
    assert.deepEqual(p[arm].actions.slice(0,initial.actions.length),initial.actions)
    assert(p[arm].errors?.length>0)
  }
}
await Promise.all(Array.from({length:8},worker))
const cost=[...additional].map(k=>cache.get(k)).reduce((s,r)=>s+(2*r.input-1.96*r.cached+8*r.output)/1e6,0)
const output={ corrected:changed.map(({p,arm})=>({id:p.id,arm,episode:p[arm]})),extraCalls:additional.size,estimatedCny:cost,all:describe(pairs) }
if(replay) assert.deepEqual(output,await data('recovery.json'))
else await writeFile(new URL('recovery.json',dir),JSON.stringify(output,null,2)+'\n',{mode:0o600})
console.log('Format check cases',changed.length,'extra replies',additional.size,'estimated CNY',cost)
console.log(output.all.termination,output.all.completion,output.all.resumeExplicit)
