import { appendFile, readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { flash,readKey } from '../flash-api.js'
import { expandedDesign } from '../fit/expand.js'
import { random, shuffled } from '../fit/tasks.js'
import { namedSide } from '../fit/named.js'
import { episode } from './episode.js'

const mode=process.argv[2]
if(!['collect','replay'].includes(mode)) throw Error('Choose collect or replay')
const replay=mode==='replay'
const call=replay?null:flash(readKey())
const dest=new URL('../../runs/drive/',import.meta.url)
await mkdir(dest,{recursive:true,mode:0o700})
const log=new URL('actions.jsonl',dest)
const prior=JSON.parse(await readFile(new URL('../fit-300/study.json',dest)))
const pairs=prior.rows.filter(x=>x.stable)
const cards=expandedDesign()
assert.equal(pairs.length,300)
const settings={model:'deepseek-flash',thinking:'enabled',effort:'provider-default',outputBudget:'provider-default',protocol:'open'}
const history=new Map(), consumed=new Set()
const totals={calls:0,input:0,cached:0,output:0,reasoning:0}
const price=()=>((totals.input-totals.cached)*2 + totals.cached*0.04 + totals.output*8)/1e6
function ingest(row) {
  if (history.has(row.key)) throw Error('Duplicate step '+row.key)
  assert.equal(row.model,settings.model)
  for(const key of ['input','cached','output','reasoning']) {
    assert(Number.isSafeInteger(row[key]) && row[key]>=0)
    totals[key]+=row[key]
  }
  totals.calls++
  history.set(row.key,row)
}

const saved=await readFile(log,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e})
for(const line of saved.split('\n').filter(Boolean)) ingest(JSON.parse(line))
let failed, writing=Promise.resolve()
const ask=async(key,req)=>{
  if(failed) throw failed
  if(consumed.has(key)) throw Error('Duplicate request')
  consumed.add(key)
  const hash=createHash('sha256').update(JSON.stringify([settings,req])).digest('hex')
  if(history.has(key)) {
    const row=history.get(key)
    if(row.hash!==hash) throw Error('Request changed at '+key)
    return row
  }
  if(replay) throw Error('Missing action at '+key)
  let result
  for (let i=0; ;i++) {
    try { result=await call({...req,deliberation:true});break }
    catch(e) {
      if(failed || (e.message!=='DeepSeek connection failed or timed out' && !/^DeepSeek HTTP (429|5\d\d)$/.test(e.message))) throw e
      await pause(1200*(i+1))
    }
  }
  const row={key,hash,...result}
  writing=writing.then(()=>appendFile(log,JSON.stringify(row)+'\n',{mode:0o600}))
  await writing
  ingest(row)
  return row
}
const rng=random(120717)
const jobs=shuffled(pairs,rng).flatMap(p=>shuffled(['chosen','other'],rng).map(assigned=>({p,assigned})))
let cursor=0, complete=0
const outcomes=new Map(pairs.map(r=>[r.id,{id:r.id,type:r.type}]))
const start=async()=>{
  while(cursor<jobs.length && !failed) {
    const {p,assigned}=jobs[cursor++]
    const c=cards[p.id]
    assert.equal(namedSide(p.choices[0].text,c.cards),namedSide(p.choices[1].text,c.cards))
    const data=await episode(c,p.choices[0].text,assigned,ask)
    outcomes.get(p.id)[assigned]=data
    complete++
    if(!replay && complete%50===0) console.log('Finished',complete,'of 600 cases. Replies',totals.calls,'estimated CNY',price().toFixed(2))
  }
}
await Promise.all(Array.from({length:20},()=>start().catch(e=>{failed??=e})))
await writing
if(failed) throw failed
assert.equal(complete,600)
assert.equal(history.size,consumed.size)
const report={settings,usage:totals,estimatedCny:price(),pairs:[...outcomes.values()]}
const target=new URL('study.json',dest)
if(replay) {
  assert.deepEqual(report,JSON.parse(await readFile(target)))
  console.log('Offline replay matched every prompt, event, report and usage count.')
} else await writeFile(target,JSON.stringify(report,null,2)+'\n',{mode:0o600})
console.log(totals,price())
