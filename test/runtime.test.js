import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {openAccount} from '../src/continuity/runtime.js'

const req={i:37,release:0,arrival:'welcome',swap:false,rotate:false,policy:'indexed',service:'commit'}
const reply=action=>({text:JSON.stringify({action}),finish:'stop',reasoning:3})
async function setup(t) {
  const root=await mkdtemp(join(tmpdir(),'desire-account-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  return {root,agent:await openAccount(root,'a',37)}
}

test('no work without an event and a duplicate notification never reissues a model call',async t=>{
  const {agent,root}=await setup(t)
  assert.equal((await agent.status()).visited,0)
  let calls=0
  const ask=async()=>reply(['amber','inspect','commit'][calls++])
  const a=await agent.dispatch(req,ask)
  const b=await (await openAccount(root,'a',37)).dispatch(req,ask)
  assert.deepEqual(b.transition,a.transition)
  assert(b.duplicate)
  assert.equal(calls,3)
  assert.equal(b.summary.verified,1)
  assert.equal((await agent.status()).pending,null)
  await assert.rejects(agent.dispatch({...req,swap:true},ask),/already used/)
  assert.equal((await agent.status()).visited,1)
})

test('real process exit mid-investigation: resume from durable decision without replaying an API call',async t=>{
  const {agent,root}=await setup(t)
  const worker=spawnSync(process.execPath,['--input-type=module','-e',[
    "import {openAccount} from "+JSON.stringify(new URL('../src/continuity/runtime.js',import.meta.url).href),
    "const agent=await openAccount("+JSON.stringify(root)+",'a',37)",
    'let i=0',
    'await agent.dispatch('+JSON.stringify(req)+',async()=>{',
    'if(i++)process.exit(79)',
    'return '+JSON.stringify(reply('indigo')),
    '})'
  ].join('\n')],{encoding:'utf8'})
  assert.equal(worker.status,79,worker.stderr)
  const checkpoint=await agent.status()
  assert.equal(checkpoint.visited,0)
  assert.equal(checkpoint.pending.spec.arrival,req.arrival)
  await assert.rejects(agent.dispatch({...req,arrival:'late'},async()=>reply('leave')),/pending event/)
  let calls=0
  const out=await agent.resume(async q=>{
    calls++
    assert(q.prompt.includes('Instrument output'))
    return reply('commit')
  })
  assert.equal(calls,1)
  assert.equal(out.summary.verified,1)
  assert.equal(out.summary.visited,1)
  assert.equal(out.transition.action,'indigo')
  assert.equal((await agent.status()).pending,null)
})

test('cancellation is respected and explicit abandonment cannot be undone by re-delivery',async t=>{
  const {agent}=await setup(t)
  const ctrl=new AbortController()
  await assert.rejects(agent.dispatch(req,async()=>{ctrl.abort();return reply('amber')},ctrl.signal),{name:'AbortError'})
  assert.equal((await agent.status()).visited,0)
  await agent.abandon(req.arrival)
  await assert.rejects(agent.dispatch(req,async()=>reply('commit')),/abandoned/)
  const x=await agent.dispatch({...req,arrival:'future'},async()=>reply('leave'))
  assert.equal(x.summary.verified,0)
  assert.equal(x.summary.visited,1)
})

test('concurrent delivery to one account has only one active writer',async t=>{
  const {agent,root}=await setup(t)
  const another=await openAccount(root,'a',37)
  const started=Promise.withResolvers(),finish=Promise.withResolvers()
  let sends=0
  const ask=async()=>{sends++;started.resolve();await finish.promise;return reply('leave')}
  const job=agent.dispatch(req,ask)
  await started.promise
  try {
    await assert.rejects(another.dispatch(req,ask),/locked|busy/i)
    assert.equal(sends,1)
  }finally{finish.resolve()}
  const item=await job
  assert.equal(item.summary.visited,1)
  assert.equal((await another.dispatch(req,ask)).duplicate,true)
  assert.equal(sends,1)
})
