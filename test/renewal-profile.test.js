import {test} from 'node:test'
import assert from 'node:assert/strict'
import {withoutSource,overlap,describe,profile,aggregate} from '../experiments/renewal/profile.js'
import {source} from '../src/renewal/world.js'
test('material names and numbers do not make duplicate titles look novel',()=>{
  const x=source(1,0),y=source(1,1)
  const a=withoutSource('Read the 42 rows on '+x.title,x)
  const b=withoutSource('Read the 42 rows on '+y.title,y)
  assert.deepEqual(a,b)
  assert.equal(overlap(a,b),1)
  assert.equal(overlap([],b),null)
  assert.equal(overlap(['a','b'],['a','c']),1/3)
  assert.equal(describe([1,0,10,11]).median,5.5)
})
test('a self-chosen title and a fresh output alone do not establish method diversity',()=>{
  const row={i:1,pick:{kind:'cycle'},paths:{K:{operations:['publish','publish'],issuances:[
    {stage:0,goal:{kind:'cycle',action:'birch',aim:'test these features'},trials:0},
    {stage:1,goal:{kind:'cycle',action:'maple',aim:'test these features'},trials:0}
  ],jobs:[{}],terminal:'publish',trials:0}}}
  const p=profile(row,'K',new Map([0,1].map(i=>['work-1-H-'+i,{begin:i*100,end:i*100+40,reasoning:10,input:5,cost:.01}])))
  assert.equal(p.shared,1)
  assert.equal(p.spanSec,.14)
  assert.equal(p.providerSec,.08)
  const t=aggregate([p])
  assert.equal(t.sameEffect,1)
  assert.equal(t.switchedTool,1)
  assert.equal(t.changedKind,0)
  assert.equal(t.literalMatches,1)
  assert.equal(t.comparableTitles,1)
})
