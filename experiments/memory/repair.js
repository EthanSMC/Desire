import { readFile, appendFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { flash, readKey } from '../flash-api.js'
import { askPlan, rerun } from './repair-logic.js'
import { agency } from './stats.js'
import { branches, enrolled, registrations } from './trials.js'

const mode=process.argv[2]
if(!['collect','replay'].includes(mode))throw Error('Choose collect or replay')
const replay=mode==='replay'
const send=replay?null:flash(readKey())
const dir=new URL('../../runs/memory/',import.meta.url)
const load=async name=>JSON.parse(await readFile(new URL(name,dir)))
const {cfg}=await load('manifest.json')
const sha=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const log=new URL('repair.jsonl',dir)
const lines=async name=>(await readFile(new URL(name,dir),'utf8')
  .catch(e=>{if(name==='repair.jsonl'&&e.code==='ENOENT'&&!replay)return '';throw e})).split('\n').filter(Boolean).map(JSON.parse)
const archive=await lines('responses.jsonl')
if(!archive.some(r=>r.id.includes('/swap/')))throw Error('Wait for the primary persistence phase to finish')
const cache=new Map(archive.map(r=>[r.id,r]))
const extra=new Map((await lines('repair.jsonl')).map(r=>[r.id,r]))
let writing=Promise.resolve()
const original=(id,request)=>{
 const reply=cache.get(id)
 assert.equal(reply?.hash,sha([cfg,request]),'Mismatch '+id)
 return reply
}

const repaired=async(id,request)=>{
 const hash=sha([cfg,'format',request])
 if(extra.has(id)){
   const r=extra.get(id)
   assert.equal(r.hash,hash)
   return r
 }
 if(replay)throw Error('Missing response '+id)
 let answer
 for(let i=1;;i++){
   try { answer=await send({...request,deliberation:true});break }
   catch(e){
     if(!e.message.startsWith('DeepSeek connection failed')&&!/^DeepSeek HTTP (429|5\d\d)$/.test(e.message)) throw e
     await delay(1000*i)
   }
 }
 const record={id,hash,...answer}
 writing=writing.then(()=>appendFile(log,JSON.stringify(record)+'\n',{mode:0o600}))
 await writing
 extra.set(id,record)
 return record
}
const blocks=[]
const jobs=[]
for(let id=0;id<cfg.blocks;id++){
 const first=await registrations(id,original,'first')
 const group=enrolled(id,first)
 const block={id,first,drive:group?{group}:null}
 blocks.push(block)
 if(!group)continue
 for(const arm of branches){
   const args=[id,group,cache.get(id+'/first/'+group),arm]
   const prior=await askPlan(...args,original)
   block.drive[arm]=prior
   if(prior.exit==='invalid')jobs.push({block,arm,args,prior})
 }
}
let at=0
const work=async()=>{
 while(at<jobs.length) {
   const x=jobs[at++]
   const result=await rerun(...x.args, original, repaired)
   assert.deepEqual(result.actions.slice(0,x.prior.actions.length),x.prior.actions)
   x.block.drive[x.arm]=result
 }
}
await Promise.all(Array.from({length:8},work))
await writing
const corrected=jobs.map(({block,arm})=>({id:block.id,arm,episode:block.drive[arm]}))
const costs={calls:extra.size,input:0,cached:0,output:0,reasoning:0}
for(const r of extra.values()) for(const key of ['input','cached','output','reasoning'])costs[key]+=r[key]
const result={costs,corrected,analysis:agency(blocks)}
if(replay)assert.deepEqual(result,await load('repair.json'))
else await writeFile(new URL('repair.json',dir),JSON.stringify(result,null,2)+'\n',{mode:0o600})
console.log('Corrected trajectories',corrected.length,'Usage',costs)
