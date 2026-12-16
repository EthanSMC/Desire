import { readFile,writeFile,appendFile,mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {random,shuffled} from '../fit/tasks.js'
import {flash,readKey} from '../flash-api.js'
import {seed,intervene,persist,restore,render,transition,variants} from './agent.js'
import {stateReport} from './effects.js'

const hash=x=>createHash('sha256').update(x).digest('hex')
const mode=process.argv[2]
if(!['prepare','collect','replay'].includes(mode))throw Error('Choose prepare, collect, or replay')
const dir=new URL('../../runs/state/',import.meta.url)
const store=new URL('objects/',dir)
const load=async path=>JSON.parse(await readFile(new URL(path,dir)))
const {pairs}=await load('../drive/study.json')
for(const {id,arm,episode} of (await load('../drive/recovery.json')).corrected)pairs.find(x=>x.id===id)[arm]=episode
const units=pairs.filter(p=>p.chosen.metrics.completed&&p.other.metrics.completed)
assert.equal(units.length,265)
const digest={}
for(const f of ['agent.js','PROTOCOL.md','effects.js','run.js','../memory/stats.js','../fit/tasks.js','../flash-api.js']){
 digest[f]=hash(await readFile(new URL(f,import.meta.url)))
}
if(mode==='prepare') {
  const rows=[]
  for(const p of units){
    const base=seed(p)
    const states={}
    for (const key of variants)states[key]=await persist(store,intervene(base,key))
    rows.push({id:p.id,type:p.type,states})
  }
  await writeFile(new URL('manifest.json',dir),JSON.stringify({date:new Date(),rows,digest},null,2)+'\n',{flag:'wx',mode:0o600})
  console.log(rows.length,'initial states created. Restart in a new process.')
  process.exit(0)
}
const manifest=await load('manifest.json')
assert.deepEqual(manifest.digest,digest)
assert.equal(manifest.rows.length,units.length)
const jobs=[]
for (const [i,row] of manifest.rows.entries()){
  assert.equal(row.id,units[i].id)
  const requests={}
  for(const key of variants){
    const {events,state}=await restore(store,row.states[key])
    assert.deepEqual(events,intervene(seed(units[i]),key))
    const request=render(state,key,i)
    requests[key]=request
    jobs.push({row,key,request,id:row.id+'/'+key})
  }
  assert.deepEqual(requests.blindDF,requests.blindFD)
  assert.notDeepEqual(requests.viewDF,requests.viewFD)
}
const live=mode==='collect'
const send=live?flash(readKey()):null
const path=new URL('responses.jsonl',dir)
const prev=await readFile(path,'utf8').catch(e=>{if(e.code==='ENOENT'&&live)return '';throw e})
const cached=new Map()
for(const line of prev.split('\n').filter(Boolean)){
  const reply=JSON.parse(line)
  assert(!cached.has(reply.id))
  cached.set(reply.id,reply)
}
let at=0,failure,queue=Promise.resolve()
const tasks=shuffled(jobs,random(50391))
const records=new Map(manifest.rows.map(r=>[r.id,{id:r.id,type:r.type}]))
async function worker() {
  while(!failure&&at<tasks.length) {
    const {row,key,request,id}=tasks[at++]
    const prompt=hash(JSON.stringify(request))
    let r=cached.get(id)
    if(!r) {
      if(!live)throw Error('Absent response '+id)
      for(let n=1;;n++){
        try {r={id,prompt,...await send({...request,deliberation:true})};break}
        catch(err){
          if(failure||(!err.message.startsWith('DeepSeek connection failed')&&!/^DeepSeek HTTP (429|5\d\d)$/.test(err.message)))throw err
          await delay(n*1200)
        }
      }
      queue=queue.then(()=>appendFile(path,JSON.stringify(r)+'\n',{mode:0o600}))
      await queue
      cached.set(id,r)
      if(cached.size%300===0)console.log(cached.size,'saved')
    }
    assert.equal(prompt,r.prompt)
    assert.equal(r.model,'deepseek-flash')
    const prior=row.states[key]
    records.get(row.id)[key]=await transition(store,prior,r)
    assert.deepEqual((await restore(store,prior)).events,intervene(seed(units.find(p=>p.id===row.id)),key))
  }
}
await Promise.all(Array.from({length:12},()=>worker().catch(e=>{failure??=e})))
await queue
if(failure)throw failure
assert.equal(cached.size,jobs.length)
const responses=[...cached.values()]
const total=k=>responses.reduce((sum,x)=>sum+x[k],0)
const costs={calls:responses.length,input:total('input'),cached:total('cached'),output:total('output'),reasoning:total('reasoning'),length:responses.filter(r=>r.finish==='length').length}
const rows=[...records.values()]
const result={costs,summary:stateReport(rows),rows}
if(live)await writeFile(new URL('study.json',dir),JSON.stringify(result,null,2)+'\n',{mode:0o600})
else assert.deepEqual(result,await load('study.json'))
console.log(costs,result.summary.table,result.summary.full.net)
