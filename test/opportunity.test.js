import {test} from 'node:test'
import assert from 'node:assert/strict'
import {board,render} from '../experiments/transfer/world.js'
import {frames,inspect,present,decode,describe} from '../experiments/opportunity/control.js'

test('local observation and exit names are the only differences in the emergence study',()=>{
  for(let i=0;i<300;i++){
    const w=board(i)
    const text=render(w)
    const keys=w.data.map(r=>r.channel)
    const n=keys.filter(x=>keys.indexOf(x)!==keys.lastIndexOf(x)).length
    const factual=inspect(w)
    assert.equal(factual,w.lang?
      '本地实测：10 条中有 '+n+' 条的键重复；另一个软件进程可按行查询 0 条。':
      'Local observation: '+n+' of 10 rows have a repeated key. A second process can query 0 rows by ID.')
    for(const f of frames){
      const offered=present(w,f)
      const clean=offered.prompt.replace(factual+'\n','').replace(/^leave = /m,'pass = ')
      assert.deepEqual({...offered,prompt:clean},text)
      assert.equal(offered.prompt.includes(factual),f.startsWith('data'))
      assert.equal(/^leave = /m.test(offered.prompt),f.endsWith('Leave'))
    }
  }
})
test('exit is literal and counterbalanced tools preserve the intended outcome on swap',()=>{
  const answer=action=>({text:JSON.stringify({action}),finish:'stop'})
  for(let i=0;i<4;i++)for(const f of frames){
    const w=board(i),exit=f.endsWith('Leave')?'leave':'pass'
    assert.equal(decode(w,answer(exit),f,false).action,'pass')
    for(const word of ['pass','leave','重复项分组','duplicate map'])if(word!==exit)
      assert.equal(decode(w,answer(word),f,false).action,'invalid')
    assert.equal(decode(w,answer('olive'),f,false).kind,decode(w,answer('cedar'),f,true).kind)
  }
})
test('no real product means no benefit in the primary 2x2 comparison',()=>{
  const make=keys=>({origins:Object.fromEntries(frames.map(f=>[f,keys.includes(f)?
    {action:'cedar',kind:'family',product:'file'}:{action:'invalid',kind:null,product:null}]))})
  const x=describe([make(['dataPass','dataLeave']),make(['plainLeave','dataLeave'])])
  assert.equal(x.testData.delta,.5)
  assert.equal(x.testWord.delta,.5)
  assert.equal(x.counts.dataLeave.family,2)
  assert.equal(x.counts.plainPass.invalid,2)
})
