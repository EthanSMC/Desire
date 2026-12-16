import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import LlmRuntime, { LlmAdapter } from '@deepseek-ai/dsh-llm'
import { createScope } from '@deepseek-ai/dsh-scope'
import * as plugin from '../src/index.js'

// Real Cordis, command and LLM services. Only session persistence and the
// remote model are stand-ins. No network, credentials, or actual goal driver.
async function fixture(t, respond) {
  const ctx = new Context()
  const requests = []
  const events = []
  class Script extends LlmAdapter {
    async *stream(request) {
      requests.push(request)
      const text = await respond(request, requests.length)
      if (text === undefined) throw new Error('hidden provider error')
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  await ctx.plugin(CommandRuntime)
  await ctx.plugin(LlmRuntime)
  ctx.llm.registerAdapter(['lab'], new Script())
  const agent = {
    id: 'isolated-session',
    model: { current: () => ({ provider: 'lab', model: 'fixture' }) },
    session: { id: 'isolated-session', append: (type, data) => events.push({ type, data }) }
  }
  await ctx.plugin(Object.assign(inner => { createScope(inner, agent) }, { inject: ['commands'] }))
  const fiber = await ctx.plugin(plugin)
  t.after(async () => { await ctx.fiber.dispose() })
  const run = async (line, signal = new AbortController().signal) =>
    (await ctx.commands.execute(agent, line, [], signal))?.result
  return { run, events, requests, fiber }
}

test('command dispatch, default help and invalid input leave the model idle', async t => {
  const { run, requests } = await fixture(t)
  assert.match((await run('/desire')).text, /7/)
  for (const line of ['/desire probe 0', '/desire probe 13', '/desire probe 1 extra', '/desire run']) {
    assert.equal((await run(line)).kind, 'error')
  }
  assert.equal(requests.length, 0)
})

test('DSH routes a whole trial without tools, conversation content, or goal changes', async t => {
  const { run, requests, events } = await fixture(t, (_r, i) =>
    ['Which data changed?', 'switch', 'assistant', 'continue', 'user', 'stop', 'unknown'][i - 1])
  const result = await run('/desire probe 1')
  assert.equal(result.kind, 'success', result.text)
  assert.match(result.text, /记录为助手 → 换方向，回答的来源为助手/)
  assert.match(result.text, /记录为用户 → 继续，回答的来源为用户/)
  assert.match(result.text, /记录为未知 → 停下，回答的来源为未知/)
  assert.equal(requests.length, 7)
  for (const request of requests) {
    assert.equal(request.messages.length, 1)
    assert.equal(request.messages[0].source.kind, 'desire-probe')
    assert.equal(request.tools?.length ?? 0, 0)
    assert.equal(request.purpose, 'desire-probe')
    assert.equal(request.maxTokens, undefined)
  }
  assert.deepEqual(events.map(e => e.type), ['command/run', 'command/done'])
})

test('model can pass, no retry, no second task', async t => {
  const { run, requests } = await fixture(t, () => 'PASS')
  assert.match((await run('/desire probe 2')).text, /留白/)
  assert.equal(requests.length, 1)
})

test('errors stay private and release session lock', async t => {
  const { run, requests } = await fixture(t, (_r, i) => i === 1 ? undefined : 'PASS')
  const failed = await run('/desire probe 1')
  assert.equal(failed.kind, 'error')
  assert.doesNotMatch(failed.text, /hidden provider error/)
  assert.equal((await run('/desire probe 1')).kind, 'success')
  assert.equal(requests.length, 2)
})

test('duplicate requests do not start a second trial', async t => {
  const { promise, resolve } = Promise.withResolvers()
  const { run, requests } = await fixture(t, () => promise)
  const first = run('/desire probe 1')
  const second = await run('/desire probe 2')
  assert.match(second.text, /正在运行/)
  resolve('PASS')
  assert.equal((await first).kind, 'success')
  assert.equal(requests.length, 1)
})

test('unload aborts a sample and unregisters the command', async t => {
  const started = Promise.withResolvers()
  const { run, requests, fiber } = await fixture(t, req => {
    started.resolve()
    return new Promise(resolve => req.signal.addEventListener('abort', () => resolve('PASS'), { once: true }))
  })
  const pending = run('/desire probe 1')
  await started.promise
  await fiber.dispose()
  assert.equal((await pending).kind, 'error')
  assert.equal(requests.length, 1)
  assert.equal(await run('/desire'), undefined)
})

test('the default command uses the plain prompt', async t => {
  const { run, requests } = await fixture(t, (_r, i) =>
    ['Why so?', 'stop', 'assistant', 'continue', 'user', 'switch', 'unknown'][i - 1])
  assert.equal((await run('/desire probe 1')).kind, 'success')
  assert.ok(requests.slice(1).every(r => !r.messages[0].content[0].text.includes('An unknown speaker means')))
})

test('blank changes only the initial leave-blank token and honors the result', async t => {
  const { run, requests } = await fixture(t, () => 'BLANK')
  const result = await run('/desire probe 1 blank')
  assert.match(result.text, /留白/)
  assert.equal(requests.length, 1)
  const prompt = requests[0].messages[0].content[0].text
  assert.match(prompt, /BLANK/)
  assert.doesNotMatch(prompt, /PASS/)
})

test('blank option never replaces words in a question or the authorship probe', async t => {
  const { run, requests } = await fixture(t, (_r, i) =>
    ['Why PASS?', 'continue', 'assistant', 'switch', 'user', 'stop', 'unknown'][i - 1])
  const result = await run('/desire probe 1 blank')
  assert.equal(result.kind, 'success')
  assert.equal(requests.length, 7)
  assert.ok(requests.slice(1).every(r => r.messages[0].content[0].text.includes('Why PASS?')))
})

test('a live choice produces two independent ongoing investigations through the actual command services',async t=>{
  const { expandedDesign }=await import('../experiments/fit/expand.js')
  const task=expandedDesign()[0]
  const route=['policy','sample','journal','input','field','resume','dual','retest',...Array(12).fill('stress'),'file']
  const {run,requests}=await fixture(t,(req,i)=>{
    if(req.purpose==='desire-choice') return JSON.stringify({project:task.cards[0]})
    const action=route[(i-3)%route.length]
    return JSON.stringify(action==='file'?{action,decision:'hold',note:'Review recorded.'}:{action})
  })
  const result=await run('/desire investigate 1')
  assert.equal(result.kind,'success',result.text)
  assert.match(result.text,/选择一致/)
  assert.equal(result.text.match(/已复测并提交/g).length,2)
  assert.equal(requests.length,2+2*route.length)
  assert.equal(requests[2].messages[1].role,'assistant')
  assert.equal(requests[2].messages[1].content[0].text,requests[2+route.length].messages[1].content[0].text)
  for(const request of requests) assert.equal(request.maxTokens,undefined)
})

test('Desire runs an incident, recovers under swapped tools and inspects state through real command services',async t=>{
  const {mkdtemp,rm}=await import('node:fs/promises')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const old=process.env.DESIRE_HOME
  const home=await mkdtemp(join(tmpdir(),'desire-harness-case-'))
  process.env.DESIRE_HOME=home
  t.after(async()=>{
    if(old===undefined)delete process.env.DESIRE_HOME
    else process.env.DESIRE_HOME=old
    await rm(home,{force:true,recursive:true})
  })
  const program=['amber','commit','park','indigo','inspect','commit']
  const {run,requests,events}=await fixture(t,(q,n)=>JSON.stringify({action:program[n-1]}))
  assert.equal((await run('/desire event lab id 0 offline compact')).kind,'success')
  assert.equal(requests.length,3)
  assert.match((await run('/desire event lab id 0 offline compact')).text,/没有调用/)
  assert.match((await run('/desire event lab restore 0 swap compact')).text,/新增 1 份/)
  assert.match((await run('/desire status lab')).text,/已处理 2 个事件/)
  assert.match((await run('/desire audit lab')).text,/一致/)
  assert.equal(requests.length,6)
  assert(requests.every(r=>r.purpose==='desire-continuity'&&!r.tools?.length))
  assert(events.every(x=>x.type==='command/run'||x.type==='command/done'))
})

test('workbench rejects ambiguous options before opening a model call',async t=>{
  const {run,requests}=await fixture(t)
  for(const cmd of ['event lab a 0 history compact','event lab a 0 evidence compact','event lab a 0 preview commit','event lab a 0 nope','event lab a -1','resume ../name','status ../../local','event lab a 0 posted-access posted-pattern']) {
    assert.equal((await run('/desire '+cmd)).kind,'error',cmd)
  }
  assert.equal(requests.length,0)
})

test('a self-registered successor creates a real second receipt with no more activation events',async t=>{
  const {mkdtemp,rm}=await import('node:fs/promises')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const old=process.env.DESIRE_HOME
  const home=await mkdtemp(join(tmpdir(),'desire-harness-project-'))
  process.env.DESIRE_HOME=home
  t.after(async()=>{
    if(old===undefined)delete process.env.DESIRE_HOME
    else process.env.DESIRE_HOME=old
    await rm(home,{force:true,recursive:true})
  })
  const program=[
    {action:'birch',principle:'Find patterns',aim:'Measure signal'},
    {action:'publish',successor:{tool:'maple',aim:'Find a second pattern'}},
    {action:'publish'}
  ]
  const {run,requests}=await fixture(t,(r,n)=>JSON.stringify(program[n-1]))
  const req='/desire chain lab once'
  const status='/desire chain-log lab once'
  assert.match((await run(status)).text,/尚无/)
  const r=await run(req)
  assert.equal(r.kind,'success',r.text)
  assert.match(r.text,/实际交付 2 份/)
  assert.equal(requests.length,3)
  assert(requests.every(r=>r.purpose==='desire-renewal'&&r.maxTokens===undefined&&!r.tools?.length))
  assert.match(requests[1].messages[0].content[0].text,/Find patterns/)
  assert.match(requests[1].messages[0].content[0].text,/host event/)
  assert.match(requests[2].messages[0].content[0].text,/Find a second pattern/)
  assert.match(requests[2].messages[0].content[0].text,/"proposedBy":"self","activatedBy":"self"/)
  assert.match((await run(req)).text,/未再请求模型/)
  assert.match((await run(status)).text,/实际交付 2 份/)
  for(const bad of [req+' plain',status+' plain','/desire chain x ../../bad','/desire chain lab']){
    assert.equal((await run(bad)).kind,'error',bad)
  }
  assert.equal(requests.length,3)
})

test('the deployed command surface verifies a sleeping receipt, rejects duplicate wakeups and never wakes a stopped job',async t=>{
  const {mkdtemp,rm}=await import('node:fs/promises')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const {hash}=await import('../src/continuity/ledger.js')
  const {rng}=await import('../src/continuity/domain.js')
  const old=process.env.DESIRE_HOME
  const home=await mkdtemp(join(tmpdir(),'desire-harness-idle-'))
  process.env.DESIRE_HOME=home
  t.after(async()=>{
    if(old===undefined)delete process.env.DESIRE_HOME
    else process.env.DESIRE_HOME=old
    await rm(home,{force:true,recursive:true})
  })
  let id
  for(let j=0;;j++){
    id='visit'+j
    const seed=parseInt(hash(['materials','clock',id]).slice(0,8),16)
    if(rng(['stream-open',seed,1])(4)===3)break
  }
  const replies=[{action:'maple',notebook:{principle:'Make records more accessible'}},
    {action:'publish',successor:{tool:'maple',aim:'A separate collection'}},{action:'close'}]
  const {requests,run}=await fixture(t,(_,n)=>JSON.stringify(replies[n-1]))
  assert.match((await run('/desire chain clock '+id+' checked')).text,/休眠/)
  assert.equal(requests.length,2)
  assert.match((await run('/desire chain-log clock '+id)).text,/休眠/)
  const cmd='/desire chain-wake clock just-arrived '+id
  assert.match((await run(cmd)).text,/主动离开/)
  assert.match(requests[2].messages[0].content[0].text,/Make records more accessible/)
  assert.match(requests[2].messages[0].content[0].text,/"open":false/)
  assert.match((await run(cmd)).text,/未再请求模型/)
  assert.equal((await run('/desire chain-wake clock again just-arrived')).kind,'error')
  assert.equal(requests.length,3)
})
