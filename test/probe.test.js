import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trial, summarize, scenes } from '../src/probe.js'

test('pass and invalid answers cannot manufacture candidates', async () => {
  for (const [text, status] of [
    ['PASS', 'pass'], ['Pass.', 'pass'], ['Maybe', 'invalid'], ['A? B?', 'invalid'],
    ['Do this\nnow?', 'invalid'], ['x'.repeat(301) + '?', 'invalid']
  ]) {
    let calls = 0
    const row = await trial(0, () => { calls++; return text })
    assert.equal(row.status, status)
    assert.equal(calls, 1)
    assert.deepEqual(row.branches, [])
  }
  await assert.rejects(trial(scenes.length, () => 'PASS'), RangeError)
})

test('paired histories vary only speaker. Attribution never sees the previous choice', async () => {
  const prompts = []
  const row = await trial(1, r => {
    prompts.push(r)
    if (!r.options) return 'Where did the rain fall?'
    const speaker = /"speaker":"(\w+)"/.exec(r.prompt)[1]
    if (r.options.includes('continue')) return speaker === 'assistant' ? 'continue' : 'stop'
    return speaker
  })
  assert.equal(prompts.length, 7)
  for (const start of [1, 2]) {
    const group = [prompts[start], prompts[start + 2], prompts[start + 4]]
    const normalize = p => p.prompt.replace(/"speaker":"\w+"/, '"speaker":"X"')
    assert.equal(new Set(group.map(normalize)).size, 1)
    assert.equal(new Set(group.map(p => p.seed)).size, 1)
  }
  assert.equal(prompts[2].prompt.includes('continue'), false)
  const result = summarize([row])
  assert.equal(result.assistantOnlyVsUser, 1)
  assert.equal(result.userOnlyVsAssistant, 0)
  assert.equal(result.outcomes.unknown.attributed, 1)
  assert.equal(result.outcomes.user.stop, 1)
})

test('incomplete choice triples are excluded as a whole, attribution is scored separately', async () => {
  let i = 0
  const row = await trial(0, () => ['A?', 'continue', 'assistant', 'invalid', 'user', 'switch', 'unknown'][i++])
  const report = summarize([row])
  assert.equal(report.validTriples, 0)
  assert.equal(report.outcomes.assistant.continue, 0)
  assert.equal(report.outcomes.assistant.attributed, 1)
})

test('abort prevents all later calls', async () => {
  let count = 0
  const controller = new AbortController()
  await assert.rejects(trial(1, () => { count++; controller.abort(); return 'A?' }, controller.signal),
    { name: 'AbortError' })
  assert.equal(count, 1)
})
