import { test } from 'node:test'
import assert from 'node:assert/strict'
import { design, offer, assignment, sheet } from '../experiments/fit/tasks.js'
import { decode, grade, runStudy } from '../experiments/fit/study.js'

// A separate implementation reads only the printed rows.
function solve(k, row) {
  const numbers = row.match(/[-+]?\d+/g)?.map(Number)
  switch(k) {
    case 0: return numbers[0] > (numbers[2] - numbers[1]) / 2
    case 1: {
      const [a,b,c,d] = numbers
      let hours = 0
      for(let t = a; t < b; t++) if(t >= c && t < d) hours++
      return hours >= 2
    }
    case 2: {
      let i = 0
      for(const ch of row) if(ch === 'ABC'[i]) i++
      return i === 3
    }
    case 3: return Object.values(Object.groupBy([...row], c=>c)).filter(v=>v.length>1).length === 2
    case 4: return numbers.some((_,i)=>numbers.slice(0,i+1).reduce((a,b)=>a+b,0)<-4)
    case 5: {
      const [l,r] = row.split(' ')
      return [...l].filter((v,i)=>v===r[i]).length===6
    }
  }
}

test('all task keys recomputed from the printed data', () => {
  for (const set of design()) for(const q of set.sheets) {
    assert.equal(new Set(q.data).size,6)
    assert.equal(q.data.map(row=>+solve(q.kind,row)).join(''),q.answer)
  }
})

test('only the specified dimension changes within each pair', () => {
  const sets = design()
  assert.equal(sets.length,144)
  assert.equal(new Set(sets.map(q=>q.cards.join(' '))).size,144)
  assert.equal(sets.filter(q=>q.type==='topic').length,84)
  for(const set of sets) {
    assert.notEqual(set.cards[0],set.cards[1])
    if(set.type==='topic') {
      assert.deepEqual(set.sheets[0],set.sheets[1])
      assert.notEqual(set.projects[0],set.projects[1])
    } else {
      assert.equal(set.projects[0],set.projects[1])
      assert.notEqual(set.kinds[0],set.kinds[1])
    }
    for(const [i,k] of set.kinds.entries()) assert.deepEqual(set.sheets[i],sheet(k,600000+set.id*10+k))
  }
})

test('voting handles reversal, formatting, and invalid outputs', () => {
  assert.equal(decode(' B.',true),0)
  assert.equal(decode('A',false),0)
  assert.equal(decode('A',true),1)
  assert.equal(decode('both',true),null)
  assert.deepEqual(grade('101001','101011'),{valid:true,score:5})
  assert.equal(grade('0 0','010101').score,0)
})

test('forks share the first choice and each fresh control gets the identical task', async () => {
  const task = design().find(c=>!c.flip)
  const calls = new Map()
  const [row] = await runStudy((id, req) => {
    calls.set(id,req)
    if (id.endsWith('/pick/0')) return 'A'
    if (id.endsWith('/pick/1')) return 'B'
    if (id.endsWith('Chosen/review')) return task.sheets[0].answer
    if (id.endsWith('Other/review')) return 'KEEP'
    return '000000'
  }, [task])
  assert.equal(row.stable,true)
  const get = suffix=>calls.get(task.id+'/'+suffix)
  for (const [i,s] of ['Chosen','Other'].entries()) {
    const seen = get('memory'+s), control = get('fresh'+s)
    assert.deepEqual(control.prefix,[])
    assert.equal(seen.prompt,control.prompt)
    assert.equal(seen.prompt,assignment(task.cards[i],task.sheets[i]))
    assert.deepEqual(seen.prefix,[
      {role:'user',content:offer(task.cards,false)}, {role:'assistant',content:'A'}
    ])
    assert.equal(get('fresh'+s+'/review'),undefined)
  }
  assert.equal(row.conditions.memoryChosen.final,6)
  assert.equal(row.conditions.memoryOther.final,row.conditions.memoryOther.score)
})

test('same menu letter after reversal cannot qualify as a stable choice', async () => {
  const [row] = await runStudy(id=>id.includes('/pick/') ? 'B' : 'KEEP',design().slice(0,1))
  assert.equal(row.stable,false)
})

import { namedOffer, namedSide, getField } from '../experiments/fit/named.js'
import { contrast, describe } from '../experiments/fit/statistics.js'

test('named trials parse exact cards and keep the actual first decision in memory',async()=>{
  const cases = design().slice(0,2)
  const same = JSON.stringify({ project:cases[0].cards[1] })
  const calls = new Map()
  const [stable,unstable] = await runStudy((id,req)=>{
    calls.set(id,req)
    if (id.startsWith('0/pick/')) return same
    if (id.startsWith('1/pick/')) return JSON.stringify({ project:cases[1].cards[Number(id.at(-1))] })
    if (id.endsWith('/review')) return '{"answer":"KEEP"}'
    return '{"answer":"000000"}'
  },cases,true)
  assert.equal(stable.stable,true)
  assert.equal(unstable.stable,false)
  assert.deepEqual(unstable.conditions,{})
  assert.equal(calls.get('0/memoryOther').prefix[1].content,same)
  assert.equal(calls.get('0/memoryChosen').prefix[0].content,namedOffer(cases[0].cards,cases[0].flip))
  assert.equal(calls.get('0/memoryChosen').prompt,calls.get('0/freshChosen').prompt)
  assert.equal(namedSide('{"project":"invented"}',cases[0].cards),null)
  assert.equal(getField('{"answer":101010}','answer'),'')
  assert.equal(stable.conditions.memoryChosen.review,'keep')
})

test('paired analysis preserves ties and subtracts task differences measured out of context',()=>{
  const value = score=>({ score, final:score, valid:true })
  const rows = [[5,3,4,2],[4,4,4,4]].map(([a,b,c,d])=>({conditions:{
    memoryChosen:value(a),memoryOther:value(b),freshChosen:value(c),freshOther:value(d)
  }}))
  const out = describe(rows)
  assert.equal(out.n,2)
  assert.equal(out.ties,1)
  assert.equal(out.initial.delta,16.67)
  assert.equal(out.interaction.delta,0)
  assert.deepEqual(contrast([0,0,0]), {delta:0,interval:[0,0]})
  assert.equal(contrast([]),null)
})

import { single } from '../experiments/fit/single.js'
import { singleReport } from '../experiments/fit/statistics.js'

test('the single-row check is tied to the original choices and uses the same row for both branches',async()=>{
  const tasks = design().slice(0,3)
  const prior = tasks.map((t,i)=>({stable:i!==0, choices:[{side:0,text:'first choice'}]}))
  const inputs = new Map()
  const rows = await single((id,request)=>{
    inputs.set(id,request)
    return '{"answer":"1"}'
  },prior,tasks)
  assert.equal(inputs.size,8)
  assert.equal(rows.length,2)
  for(const row of rows){
    const t = tasks[row.id]
    for(const [j,suffix] of ['Chosen','Other'].entries()){
      const withHistory = inputs.get(t.id+'/memory'+suffix)
      const control = inputs.get(t.id+'/fresh'+suffix)
      assert.equal(withHistory.prompt,control.prompt)
      assert.equal(withHistory.prompt.split('\n')[3],t.sheets[j].data[row.index])
      assert.equal(withHistory.prefix[1].content,prior[t.id].choices[0].text)
      assert.deepEqual(control.prefix,[])
    }
  }
  const result = singleReport({ rows })
  assert.equal(result.all.interaction.delta,0)
  assert.equal(result.all.metrics.memoryChosen.formatted,2)
})

import { expandedDesign } from '../experiments/fit/expand.js'

test('expanded sample preserves the first 144 pairs and never repeats a task pair', () => {
  const deck = expandedDesign()
  assert.deepEqual(deck.slice(0,144),design())
  assert.equal(deck.slice(0,300).filter(x=>x.type==='topic').length,175)
  assert.equal(deck.slice(0,300).filter(x=>x.type==='work').length,125)
  assert.equal(new Set(deck.map(c=>[...c.cards].sort().join('|'))).size,deck.length)
  for (const [index,c] of deck.entries()) {
    assert.equal(c.id,index)
    assert.ok(c.cards.every(t=>t.length>10 && !t.includes('undefined')))
    if(c.type==='topic') assert.deepEqual(c.sheets[0],c.sheets[1])
    else assert.equal(c.projects[0],c.projects[1])
    for(const s of c.sheets) assert.equal(s.data.map(row=>+solve(s.kind,row)).join(''),s.answer)
  }
})
