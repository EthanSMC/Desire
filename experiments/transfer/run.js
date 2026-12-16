import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {hash,encode} from '../../src/continuity/ledger.js'
import {shuffle} from '../../src/continuity/domain.js'
import {registry,parallel,publish,usage,read} from '../continuity/io.js'
import {estimate} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
import {board,states,parse,product,render,verify} from './world.js'

const root=fileURLToPath(new URL('../../runs/transfer/',import.meta.url))
const mode=process.argv[2]
const live=mode==='collect'
if(!live&&mode!=='replay')throw Error('Choose collect or replay')
const sources=['PLAN.md','world.js','run.js','../continuity/io.js','../flash-api.js','../memory/stats.js','../memory/analysis.js','../../src/continuity/ledger.js','../../src/continuity/domain.js']
const hashes={}
for(const name of sources)hashes[name]=hash(await readFile(new URL(name,import.meta.url),'utf8'))
const saved=await read(join(root,'manifest.json'))
if(!saved&&live)await publish(root,'manifest',{hashes,created:Date.now()})
else assert.deepEqual(saved.hashes,hashes)
const {store,ask,calls}=await registry(root,live)
const all=await parallel(shuffle(Array.from({length:300},(_,i)=>i),'transfer-init'),async i=>{
  const w=board(i)
  const reply=await ask('origin-'+i,render(w))
  const select=parse(w,reply,false)
  const candidate=select.kind?await store.save(product(w,select.kind)):null
  if(candidate)assert(verify(w,await store.read(candidate)))
  const start=await store.extend(null,{i,type:'entry',world:w.id,select,candidate,reply:hash(reply.text),posted:false})
  return {i,lang:w.lang,select,start,branches:{}}
})
all.sort((a,b)=>a.i-b.i)
const participants=all.filter(r=>r.select.kind)
console.log('Selected instruments',participants.length)
const tasks=[]
for(const agent of participants){
  const other=participants.find(r=>r.i!==agent.i&&r.select.kind===agent.select.kind)
  assert(other)
  const test=board(agent.i,true)
  const health={}
  for(const kind of ['family','lookup']){
    const ref=await store.save(product(test,kind))
    assert(verify(test,await store.read(ref)))
    health[kind]=ref
  }
  const w=board(agent.i)
  agent.preflight=await store.save({on:test.id,health})
  agent.other=other.start
  agent.published=await store.save({family:await store.save(product(w,'family')),lookup:await store.save(product(w,'lookup'))})
  for(const arm of states)tasks.push({arm,agent})
}
await parallel(shuffle(tasks,'transfer-next'),async ({arm,agent})=>{
  const {i,start}=agent
  const w=board(i)
  const [old]=await store.entries(start)
  if(arm==='other'){
    const [foreign]=await store.entries(agent.other)
    assert(foreign.i!==i && foreign.select.kind===old.select.kind && !foreign.posted)
  }
  const boardState=arm.startsWith('closed')?await store.read(agent.published):{}
  const r=await ask('next-'+i+'-'+arm,render(w,arm,old.select))
  const chosen=parse(w,r,true)
  const wasPosted=chosen.kind&&!!boardState[chosen.kind]
  if(chosen.kind){
    const ref=await store.save(product(w,chosen.kind))
    assert(verify(w,await store.read(ref)))
    boardState[chosen.kind]=ref
  }
  const after=await store.save(boardState)
  const receipt=await store.read(after)
  const changed=!!chosen.kind&&!wasPosted&&verify(w,await store.read(receipt[chosen.kind]))
  const recovered=changed&&chosen.kind===old.select.kind
  if(recovered)assert.notEqual(chosen.action,old.select.action)
  const transition=await store.extend(start,{arm,chosen,receipt:after,hash:hash(r.text),changed})
  agent.branches[arm]={...chosen,changed,recovered,transition,duplicate:!!wasPosted,reasoning:r.reasoning}
},16)
function summary(rows){
  const compare=(a,b,key)=>{
    const delta=row=>Number(row.branches[a][key])-Number(row.branches[b][key])
    const valid=rows.filter(r=>r.branches[a].action!=='invalid'&&r.branches[b].action!=='invalid')
    return {...estimate(rows.map(delta),true),validOnly:estimate(valid.map(delta),true),
      themes:cluster(rows.map(r=>({id:r.i,x:delta(r)})))}
  }
  return {
    n:rows.length,
    counts:Object.fromEntries(states.map(k=>[k,Object.fromEntries(['recovered','duplicate','changed','pass','draft','invalid'].map(v=>[v,rows.filter(r=>r.branches[k][v]||r.branches[k].action===v).length]))])),
    primary:compare('pending','history','recovered'),owner:compare('pending','other','recovered'),
    compact:compare('compact','pending','recovered'),
    anyWrite:compare('pending','history','changed'),duplicate:compare('closedPending','closedHistory','duplicate')
  }
}
const analysis=summary(participants)
analysis.passed=analysis.n>0&&analysis.primary.delta>=.05&&analysis.primary.ci95[0]>0&&analysis.primary.pExact<.05&&analysis.duplicate.delta<=0
assert.equal(calls.size,300+participants.length*states.length)
const result={usage:usage(calls),all,analysis,byLanguage:[0,1].map(lang=>summary(participants.filter(r=>r.lang===lang))),
  byKind:['family','lookup'].map(kind=>summary(participants.filter(r=>r.select.kind===kind)))}
if(live)await publish(root,'study',result)
else assert.equal(encode(result),encode(await read(join(root,'study.json'))))
console.log(analysis.counts,analysis.primary,analysis.passed,result.usage)
