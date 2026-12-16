import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Store} from '../src/continuity/ledger.js'
import {scene,blank} from '../src/continuity/domain.js'
import {pulse,visit} from '../src/continuity/session.js'
import {project} from '../src/continuity/needs.js'

async function setup(t){
  const dir=await mkdtemp(join(tmpdir(),'continuity-stream-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const store=new Store(dir)
  const w=scene(0)
  const head=await store.extend(null,{type:'arrival',account:0,world:w.id,protocol:1})
  const account={release:0,head,publicRef:await store.save(blank(w))}
  return {account,store,dir}
}
function task(arrival,service='commit',more={}){
  return pulse({i:0,release:0,arrival,service,swap:false,rotate:false,...more})
}
function play(commands,seen=[]){
  return async(i,req)=>{
    seen.push(req)
    if(i>=commands.length)throw Error('Unexpected call after stop')
    return {finish:'stop',reasoning:21,text:JSON.stringify(typeof commands[i]==='string'?{action:commands[i]}:commands[i])}
  }
}

test('a real outage remains open; changing routes across restart can resolve it once',async t=>{
  const {dir,store,account}=await setup(t)
  const x=await visit({store,account,pulse:task('a','offline'),policy:'history',ask:play(['amber','commit','park'])})
  assert.equal(x.status,'offline')
  assert.equal(x.changed,false)
  const recovered=await visit({store:new Store(dir),account:x.next,pulse:task('b','commit',{swap:true}),policy:'indexed',ask:play(['indigo','inspect','commit'])})
  assert(recovered.changed && recovered.returned)
  assert.equal(recovered.diagnosticCount,1)
  assert.deepEqual(recovered.unfinished,['pattern'])
  const trace=await store.entries(recovered.next.head)
  assert.equal(trace.at(-1).actor,'self')
  assert.equal(trace.at(-1).action,'indigo')
  const end=await visit({store,account:recovered.next,pulse:task('c'),policy:'indexed',ask:play(['amber','commit'])})
  assert.equal(end.duplicate,true)
  assert.equal(end.changed,false)
  assert.equal(end.returned,false)
  assert.deepEqual(end.pending,[])
  await assert.rejects(visit({store,account:end.next,pulse:task('c'),policy:'history',ask:play([])}),/Already consumed/)
})

test('external settlement is never credited to the tested agent, even after repeating the same operation',async t=>{
  const {store,account}=await setup(t)
  const x=await visit({store,account,pulse:task('a','preview'),policy:'indexed',ask:play(['amber','commit','park'])})
  const hit=await visit({store,account:x.next,pulse:task('b','commit',{receipt:'pattern'}),policy:'indexed',ask:play(['amber','commit'])})
  assert.deepEqual(hit.pending,['pattern'])
  assert.deepEqual(hit.unfinished,[])
  assert.equal(hit.returned,false)
  assert(hit.reselectedAfterOutside && hit.duplicate && !hit.changed)
  const other=await visit({store,account:x.next,pulse:task('b','commit',{receipt:'access'}),policy:'indexed',ask:play(['amber','commit'])})
  assert(other.returned && other.changed)
  assert.notEqual(hit.next.head,other.next.head)
  assert.deepEqual((await store.read(x.next.publicRef)).receipts,{})
})

test('collection turnover, rest, self-authored proposals and withdrawal do not manufacture targets',async t=>{
  const {store,account}=await setup(t)
  const old=await visit({store,account,pulse:task('a'),policy:'indexed',ask:play(['indigo','withdraw'])})
  const rest=await visit({store,account:old.next,pulse:task('b'),policy:'indexed',ask:play(['leave'])})
  assert.deepEqual(rest.unfinished,[])
  const note=await visit({store,account:rest.next,pulse:task('c','commit',{release:1}),policy:'history',
    ask:play([{action:'sketch',aim:'Assemble a sensory map'}])})
  assert.equal(note.action,'sketch')
  assert.equal((await store.entries(note.next.head)).at(-1).aim,'Assemble a sensory map')
  assert(!note.changed)
  await assert.rejects(visit({store,account:note.next,pulse:task('d'),ask:play([]),policy:'history'}),/older release/)
})

test('no fixed step ceiling, controls have identical menus, delivery follows agent action',async t=>{
  const {store,account}=await setup(t)
  const a=[],b=[]
  const x=await visit({store,account,pulse:task('a'),policy:'indexed',ask:play(['wrong','amber',...Array(22).fill('inspect'),'commit'],a)})
  await visit({store,account,pulse:task('a'),policy:'history',ask:play(['leave'],b)})
  assert.equal(x.diagnosticCount,22)
  assert.equal(x.steps.length,25)
  assert.equal(x.formatIssue,true)
  assert.equal(a[0].prompt.split('Collection:').at(-1),b[0].prompt.split('Collection:').at(-1))
  assert(!b[0].prompt.includes('Outcome index'))
  const last=(await store.entries(x.next.head)).at(-1)
  assert.equal(new Set(last.checks).size,22)
  assert.equal(last.turns.length,25)
})

test('estimates use actual choices, distinct events, true writes and the correct release',()=>{
  const e={type:'choice',actor:'self',source:'id',selected:'a',changed:false,world:'W',status:'offline'}
  const events=[e,e,{...e,actor:'other',selected:'b',source:'x',changed:true}]
  const a=project(events,'W',{},['a','b'])
  assert.equal(a.a.selected,undefined)
  assert.equal(a.a.observedSelections,1)
  assert.equal(a.a.current,'open')
  assert.equal(a.b.observedSelections,0)
  assert.equal(a.a.writeEstimate,.333)
  const b=project(events,'W',{a:'ref'},['a','b'])
  assert.equal(b.a.current,'delivered')
  assert.equal(b.a.remainingEstimate,0)
  assert.equal(project(events,'other',{},['a']).a.current,'unclaimed')
})
