import { test } from 'node:test'
import assert from 'node:assert/strict'
import { history, roles } from '../experiments/roles.js'
import { contrast } from '../experiments/contrast.js'

const rows = [
  { status: 'ok', index: 0, proposal: 'Q1?' },
  { status: 'ok', index: 1, proposal: 'Q2?' },
  { status: 'pass', index: 2, proposal: 'PASS' }
]

test('authorship and ordering rotate independently', () => {
  for (const first of ['A','B']) {
    for (const owner of ['A','B']) {
      const messages = history('A','B',owner,first)
      assert.deepEqual(messages.map(m => m.role), ['user','assistant','user','assistant'])
      const visible = messages.filter(m => !m.content.endsWith('[blank]'))
      assert.equal(visible.length, 2)
      assert.ok(visible[0].content.endsWith(first))
      assert.ok(visible.find(m => m.role === 'assistant').content.endsWith(owner))
    }
  }
})

test('a fixed menu preference is not confused with an authorship effect', async () => {
  const result = await roles(rows, () => 'A')
  assert.equal(result.summary.sameTopic, 4)
  assert.equal(result.summary.followAssistant, 0)
  assert.equal(result.summary.followUser, 0)
  assert.equal(result.summary.assistant, 4)
  assert.equal(result.summary.user, 4)
})

test('rest and malformed replies stay outside committed choices', async () => {
  const result = await roles(rows, () => 'REST')
  assert.equal(result.summary.other, 4)
  assert.equal(result.summary.rest, 8)
  assert.equal(result.summary.credited, 0)
  assert.equal(result.summary.assistant, 0)
})

test('contrast conditions vary feedback without changing the proposal or decision options', async () => {
  const seen = []
  const out = await contrast(rows, request => {
    seen.push(request.prompt)
    return request.options[0]
  })
  assert.equal(seen.length, 36)
  assert.equal(seen.filter(s => s.includes('An unknown speaker means')).length, 0)
  assert.equal(seen.filter(s => s.includes('revealed a new fact')).length, 12)
  assert.equal(seen.filter(s => s.includes('repeated a known fact')).length, 12)
  for (const branch of Object.values(out.results)) {
    assert.deepEqual(branch.map(r => r.proposal), ['Q1?', 'Q2?'])
  }
})
