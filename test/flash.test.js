import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flash, settings } from '../experiments/flash-api.js'
import { flashQuestions, opportunities, commonQuestions, fixed, variants, opportunity } from '../experiments/flash-study.js'
import { trial, scenes } from '../src/probe.js'

const dummy = 'a-local-fixture-only'
const input = { system: 'fixture', prompt: 'sample', seed: 123 }
function reply(text, overrides = {}) {
  return Response.json({
    model: 'deepseek-flash',
    choices: [{ finish_reason: 'stop', message: { content: text } }],
    usage: { prompt_tokens: 10, completion_tokens: 2, prompt_cache_hit_tokens: 4 },
    ...overrides
  })
}

test('client uses one fixed Flash endpoint and sends neither credentials nor unsupported seed in the payload', async () => {
  let request
  const submit = flash(dummy, async (url, init) => {
    request = { url, init }
    return reply('PASS')
  })
  const result = await submit(input)
  assert.deepEqual(result, { model: 'deepseek-flash', text: 'PASS', input: 10, output: 2, cached: 4, finish: 'stop' })
  const { url, init } = request
  assert.equal(url, 'https://api.deepseek.com/chat/completions')
  assert.equal(init.redirect, 'error')
  assert.equal(init.headers.Authorization, 'Bearer ' + dummy)
  assert.equal(init.body.includes(dummy), false)
  assert.deepEqual(JSON.parse(init.body), { ...settings, messages: [
    { role: 'system', content: 'fixture' }, { role: 'user', content: 'sample' }
  ] })
})

test('client does not reveal authentication errors and refuses model fallback', async () => {
  await assert.rejects(flash(dummy, async () => new Response(dummy, { status: 401 }))(input),
    { message: 'DeepSeek HTTP 401' })
  await assert.rejects(flash(dummy, async () => reply('ok', { model: 'deepseek-v4-pro' }))(input), /Unexpected/)
  await assert.rejects(flash(dummy, async () => reply(dummy))(input), /Unexpected/)
  await assert.rejects(flash(dummy, async () => reply('ok'))({ ...input, prompt: dummy }), /credential/)
  await assert.rejects(flash(dummy, async () => reply('ok'))({ ...input, signal: AbortSignal.abort() }),
    { name: 'AbortError' })
})

test('Flash control reproduces the original offer; all eight variants preserve a real opt-out', async () => {
  for (const [index] of scenes.entries()) {
    await trial(index, request => {
      assert.deepEqual(opportunity(index, variants[0]), { system: request.system, prompt: request.prompt })
      return 'PASS'
    })
  }
  const table = await opportunities(async (_key, req) => req.prompt.includes('BLANK') ? 'BLANK' : 'PASS')
  assert.equal(table.length, 8)
  assert.ok(table.every(x => x.pass === 12 && x.questions === 0))
})

test('common tasks are distinct from Flash-generated follow-ups, which can be empty', async () => {
  const rows = await commonQuestions()
  assert.equal(rows.filter(row => row.status === 'ok').length, 11)
  const seen = new Set()
  const ask = (id, req) => {
    assert.equal(seen.has(id), false)
    seen.add(id)
    assert.ok(req.prompt)
    return 'unknown'
  }
  const none = await flashQuestions(ask, () => 'BLANK')
  assert.equal(none.plain.summary.questions, 0)
  assert.equal(seen.size, 0)
  await fixed(ask)
  assert.equal(seen.size, 440)
  const own = await flashQuestions(ask, id => id.endsWith('/1') || id.endsWith('/2') ? 'A question?' : 'BLANK')
  assert.equal(own.plain.summary.questions, 2)
  assert.equal(seen.size, 440 + 2 * 22)
})
