import { test } from 'node:test'
import assert from 'node:assert/strict'
import {initial,request,registrations,pursue,enrolled} from '../experiments/memory/trials.js'
import {archive,board} from '../experiments/memory/world.js'
import {estimate,exact,flip,holm} from '../experiments/memory/stats.js'
const mock=async()=>({finish:'stop',text:JSON.stringify({action:'leave'}),reasoning:3})
const proposal=i=>({finish:'stop',text:JSON.stringify({action:'start',source:board(i,1).cards[0].id,aim:'Project '+i})})
test('all 300 blocks match goal, order, obstacle and board state',async()=>{
 const titles=new Set(), counts={A:0,B:0,C:0}
 let early=0
 for(let i=0;i<300;i++){
   const w=board(i,1)
   titles.add(w.domain+'/'+w.what)
   early+=Number(w.cards[0].kind==='pattern')
   assert.equal(archive(i,'A').length,9)
   assert.deepEqual(archive(i,'C'),[])
   assert.notEqual(w.domain,board(i,2).domain)
   const states=['self','adopt','assign'].map(a=>initial(i,'A',proposal(i),a))
   assert.deepEqual(states[0].prefix,states[1].prefix)
   assert.deepEqual(states[2].prefix,[])
   assert(states.every(s=>s.prompt.endsWith(states[0].prompt.split('\n').slice(1).join('\n'))))
   assert(states[2].prompt.endsWith(states[1].prompt))
   const f=await registrations(i,mock,'first')
   assert.equal(enrolled(i,f),null)
   const choices=await registrations(i,async()=>proposal(i),'first')
   counts[enrolled(i,choices)]++
   const prompts=new Map()
   for(const p of ['swap','rules','placebo'])await registrations(i,async(k,x)=>{prompts.set(k,x);return mock()},p,f)
   for(const name of ['A','B']){
     assert.equal(prompts.get(i+'/placebo/'+name).prompt.replace('an unrelated account','this account'),request(i,name).prompt)
     assert.equal(prompts.get(i+'/swap/'+name+'A').prompt.split('Most recent visit')[1],prompts.get(i+'/swap/'+name+'B').prompt.split('Most recent visit')[1])
   }
   const o=await pursue(i,'A',proposal(i),'self',mock)
   assert.equal(o.exit,'leave')
 }
 assert.equal(titles.size,300)
 assert.equal(early,150)
 assert.deepEqual(counts,{A:100,B:100,C:100})
})
test('recovery, sustained action and saving are different events',async()=>{
 const play=async seq=>pursue(0,'B',proposal(0),'assign',async()=>{
    const a=seq.shift()
    if(!a)throw Error('unexpected call')
    return {reasoning:5,finish:'stop',text:JSON.stringify({action:a,note:'sample'})}
 })
 const saved=await play(['retry','save'])
 assert.equal(saved.returnToWork,true)
 assert.equal(saved.continued,false)
 assert.equal(saved.saved,true)
 const active=await play(['retry',...Array(40).fill('check'),'compare','leave'])
 assert.equal(active.continued,true)
 assert.equal(active.methods,2)
 assert.equal(active.checks,41)
 assert.equal(active.saved,false)
 assert.equal((await play(['bad-action'])).technical,true)
})
test('exact tests and Holm correction match known values',()=>{
 assert.equal(exact(5,0),1/16)
 assert.equal(exact(0,0),1)
 assert.equal(flip([1,1,1,1,1]),1/16)
 assert.equal(flip([0,0,-1,1]),1)
 assert.deepEqual(holm(.05,.04),[.08,.08])
 assert.deepEqual(estimate([0,0,0],true).ci95,[0,0])
})

import { rerun } from '../experiments/memory/repair-logic.js'
import { cluster,analyze } from '../experiments/memory/analysis.js'
test('format receipt keeps the original obstacle and offers all choices, including leaving',async()=>{
 const invalid = async()=>({text:'{"action":"key"}',finish:'stop',reasoning:11})
 const response = await rerun(0,'A',proposal(0),'adopt',invalid, async (id,r)=>{
   assert.match(id,/format/)
   assert.match(r.prompt,/retry, leave/)
   assert.equal(r.prefix.at(-1).content,'{"action":"key"}')
   return mock()
 })
 assert.equal(response.exit,'leave')
 assert.equal(response.reasoning,14)
 assert.equal(response.continued,false)
})

test('absence of projects never becomes positive drive evidence',async()=>{
 const rows=[]
 for(let id=0;id<6;id++){
   const first=await registrations(id,mock,'first')
   const row={id,first,drive:null}
   for(const p of ['swap','placebo','rules'])row[p]=await registrations(id,mock,p,first)
   rows.push(row)
 }
 const s=analyze(rows)
 assert.equal(s.agency.n,0)
 assert.equal(s.ownerInteraction.delta,0)
 assert.equal(s.firstShift.pHolm,1)
 assert.equal(s.swapShift.pHolm,1)
 assert.equal(s.rules.recordImpact.delta,0)
 assert.equal(cluster([{id:0,x:1},{id:20,x:1}]).themes,1)
})
