import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {seed,intervene,reduce,persist,restore,render,decision,transition} from '../experiments/state/agent.js'
import {contrasts,stateReport} from '../experiments/state/effects.js'
const pair={id:41}
for(const field of ['chosen','other'])pair[field]={file:{note:field},title:field,metrics:{completed:true}}
const init=seed(pair)
const reply=fields=>({text:JSON.stringify(fields),finish:'stop'})
test('visible branch changes only archive fields and concealed prompts match byte for byte',()=>{
  const x=reduce(intervene(init,'viewDF')), y=reduce(intervene(init,'viewFD'))
  assert.deepEqual(x.map(a=>a.indexed),[false,true])
  assert.deepEqual(y.map(a=>a.indexed),[true,false])
  assert.deepEqual(render(x,'blindDF',1),render(y,'blindFD',1))
  assert.notDeepEqual(render(x,'viewDF',1),render(y,'viewFD',1))
  assert.equal(render(x,'viewDF',1).prompt.replaceAll('local draft','indexed'),render(y,'viewFD',1).prompt.replaceAll('local draft','indexed'))
  const both=intervene(init,'viewFF')
  assert.deepEqual(reduce(both),reduce([...init,...both.slice(2).reverse()]))
  assert.throws(()=>reduce([...both,both.at(-1)]),/Duplicate/)
  assert.throws(()=>reduce([...init,{...both.at(-1),content:'mismatch'}]),/digest/)
})
test('reloading a saved decision preserves state and source, detects tampering',async t=>{
  const root=await mkdtemp(join(tmpdir(),'desire-state-test-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const dir=pathToFileURL(root+'/')
  const key=await persist(dir,intervene(init,'viewDF'))
  const r=await transition(dir,key,reply({action:'review',file:init[0].id,note:'compare two fresh samples'}))
  assert.equal((await restore(dir,r.next)).state[0].notes.length,1)
  assert.equal((await restore(dir,key)).state[0].notes.length,0)
  assert.equal((await restore(dir,r.next)).state[1].notes.length,0)
  assert.notDeepEqual(render((await restore(dir,r.next)).state,'viewDF',0),render((await restore(dir,key)).state,'viewDF',0))
  assert.equal((await transition(dir,key,reply({action:'leave'}))).next,key)
  assert.equal((await transition(dir,key,reply({action:'review',file:'unrelated',note:'bad'}))).next,key)
  await writeFile(new URL(key+'.json',dir),'[]')
  await assert.rejects(()=>restore(dir,key),/changed/)
})
test('a first-position habit gives no state effect and status tracking does',()=>{
 const state=reduce(init)
 const its=i=>decision(state,reply({action:'review',file:init[i].id,note:'reconcile export'}))
 const first=its(0),second=its(1)
 const base={type:'topic',viewDF:first,viewFD:first,viewDD:first,viewFF:first,blindDF:first,blindFD:first}
 assert.equal(contrasts(base).net,0)
 assert.equal(contrasts({...base,viewFD:second}).net,1)
 assert.equal(contrasts({...base,viewFD:second,blindFD:second}).net,0)
 assert.equal(stateReport([base]).qualifies,false)
})
