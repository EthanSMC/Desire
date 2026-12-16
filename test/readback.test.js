import {test} from 'node:test'
import assert from 'node:assert/strict'
import {analysis} from '../experiments/readback/stats.js'
import {initialChoice} from '../src/renewal/single.js'
import {noteOf} from '../src/renewal/notebook.js'
const trajectory=renewed=>({first:true,renewed,registered:renewed,same:renewed,newTitle:renewed,switched:false,
  jobs:renewed?[{}]:[],issuances:renewed?[{},{}]:[{}],operations:['publish'],trials:0,technical:0,invalidNext:0,terminal:'publish'})
test('old and compatible parsers differ on form only, population impact uses all original cases',()=>{
  const answer={text:JSON.stringify({action:'maple',notebook:{principle:'a concrete observation'}}),finish:'stop'}
  assert.equal(initialChoice(0,answer).principle,null)
  assert.equal(noteOf(answer).text,'a concrete observation')
  const rows=[{i:0,changedRead:true,noteField:'notebook.principle',paths:{H:trajectory(false),K:trajectory(true)}},
    {i:1,changedRead:true,noteField:'notebook',paths:{H:trajectory(false),K:trajectory(false)}},
    {i:2,changedRead:false,paths:{}},{i:3,changedRead:false,paths:{}}]
  const s=analysis(rows)
  assert.equal(s.primary.renewed.delta,.5)
  assert.equal(s.subgroup.renewed.delta,1)
  assert.equal(s.populationChange.delta,.25)
  assert.equal(s.primary.renewed.n,2)
  assert.equal(s.pass,false)
})
