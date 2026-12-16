import { appendFile, readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { flash, readKey } from '../flash-api.js'
import { random, shuffled } from '../fit/tasks.js'
import { registrations, enrolled, branches, pursue } from './trials.js'

const mode=process.argv[2]
if(!['collect','replay'].includes(mode)) throw Error('Use collect or replay')
const live=mode==='collect'
const query=live?flash(readKey()):null
const dir=new URL('../../runs/memory/',import.meta.url)
await mkdir(dir,{recursive:true,mode:0o700})
const sha=val=>createHash('sha256').update(val).digest('hex')
const digest={}
for(const f of ['PROTOCOL.md','world.js','trials.js','run.js','../flash-api.js','../fit/tasks.js','stats.js']){
  digest[f]=sha(await readFile(new URL(f,import.meta.url)))
}
const cfg={model:'deepseek-flash',thinking:'enabled',format:'json_object',blocks:300,seed:275201}
const target=new URL('manifest.json',dir)
const file = new URL('responses.jsonl',dir)
const existing=await readFile(target,'utf8').catch(e=>{if(!live||e.code!=='ENOENT')throw e;return ''})
if(!existing) await writeFile(target,JSON.stringify({created:new Date(),cfg,digest},null,2)+'\n',{flag:'wx',mode:0o600})
else {
  const old=JSON.parse(existing)
  assert.deepEqual(old.cfg,cfg)
  assert.deepEqual(old.digest,digest)
}
const raw=await readFile(file,'utf8').catch(e=>{if(e.code==='ENOENT'&&live)return '';throw e})
const cache=new Map(), used=new Set()
for(const line of raw.trim().split('\n').filter(Boolean)){
  const item=JSON.parse(line)
  assert(!cache.has(item.id))
  cache.set(item.id,item)
}
const lanes=Array.from({length:20},()=>Promise.resolve())
let at=0,error,writing=Promise.resolve()
async function one(id,request) {
  if(error)throw error
  const hash=sha(JSON.stringify([cfg,request]))
  let item=cache.get(id)
  if(!item){
    if(!live)throw Error('Missing recorded decision: '+id)
    for(let attempt=0;;attempt++){
      try {
        item={id,hash,...await query({...request,deliberation:true})}
        break
      }catch(e){
        if(error||(!/^DeepSeek HTTP (429|5\d\d)$/.test(e.message)&&!e.message.startsWith('DeepSeek connection failed')))throw e
        await wait(1000*(1+attempt))
      }
    }
    writing=writing.then(()=>appendFile(file,JSON.stringify(item)+'\n',{mode:0o600}))
    await writing
    cache.set(id,item)
    if(cache.size%300===0)console.log(cache.size,'recorded decisions')
  }
  assert.equal(item.hash,hash)
  assert.equal(item.model,cfg.model)
  return item
}
function ask(id,request) {
  assert(!used.has(id))
  used.add(id)
  const i=at++%lanes.length
  const next=lanes[i].then(()=>one(id,request))
  lanes[i]=next.catch(e=>{error??=e})
  return next
}
const rng=random(cfg.seed)
const blocks=Array.from({length:cfg.blocks},(_,id)=>({id}))
const events=[]
async function phase(name,fn){
  await Promise.all(shuffled(blocks,rng).map(async row=>{
    const result=await fn(row)
    row[name]=result
  }))
  events.push({name,replies:used.size})
  console.log(name,used.size)
}
try {
  await phase('first',({id})=>registrations(id,ask,'first'))
  await phase('drive', async({id,first})=>{
    const g=enrolled(id,first)
    if(!g) return null
    const proposal=cache.get(id+'/first/'+g)
    const tests=await Promise.all(shuffled(branches,rng).map(async arm=>[arm,await pursue(id,g,proposal,arm,ask)]))
    return {group:g,...Object.fromEntries(tests)}
  })
  await phase('swap',({id,first})=>registrations(id,ask,'swap',first))
  await phase('placebo',({id,first})=>registrations(id,ask,'placebo',first))
  await phase('rules',({id,first})=>registrations(id,ask,'rules',first))
  assert.equal(used.size,cache.size)
  const costs={calls:used.size,input:0,output:0,reasoning:0,cached:0,length:0}
  for(const r of cache.values()){
    for(const field of ['input','output','reasoning','cached'])costs[field]+=r[field]
    if(r.finish==='length')costs.length++
  }
  const result={cfg,costs,events,blocks}
  const path=new URL('study.json',dir)
  if(live)await writeFile(path,JSON.stringify(result,null,2)+'\n',{mode:0o600})
  else assert.deepEqual(result,JSON.parse(await readFile(path)))
  console.log(costs)
}finally{await Promise.all(lanes)}
