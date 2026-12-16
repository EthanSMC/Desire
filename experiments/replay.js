// Recalculate every score from the unparsed response texts without a model.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { trial, summarize, scenes } from '../src/probe.js'
import { contrast } from './contrast.js'
import { roles } from './roles.js'

const load = file => readFile(new URL(file, import.meta.url))
const archive = JSON.parse(await load('data/pilot.json'))
assert.equal(archive.meta.hash, createHash('sha256').update(await load('../src/probe.js')).digest('hex'))

function replay(key) {
  const saved = archive[key]
  let at = 0
  function ask({ seed }) {
    const [expectedSeed, text] = saved[at++]
    assert.equal(seed, expectedSeed)
    return text
  }
  const done = () => assert.equal(at, saved.length)
  return { ask, done }
}

const sample = replay('baseline')
const rows = []
for (let index = 0; index < scenes.length; index++) rows.push(await trial(index, sample.ask))
sample.done()
const report = { baseline: summarize(rows) }
const checks = replay('contrast')
const followup = await contrast(rows, checks.ask)
checks.done()
Object.assign(report, followup.summary)
for (const variant of ['roles', 'receipt']) {
  const run = replay(variant)
  const { results, summary } = await roles(rows, run.ask, variant === 'receipt')
  run.done()
  const pairs = results.flatMap(item => ['A','B'].map(first => item.branches.filter(b => b.first === first)))
  const correct = pairs.filter(p => p.length === 2 && p.every(b => b.owner === b.credit))
  report[variant] = {
    ...summary,
    bothCorrect: correct.length,
    bothCorrectFollowAssistant: correct.filter(p => p.every(b => b.owner === b.pick)).length,
    bothCorrectFollowUser: correct.filter(p => p.every(b => b.owner !== b.pick && ['A','B'].includes(b.pick))).length
  }
}
const table = ['baseline', 'plain', 'progress', 'plateau'].map(condition => {
  const { outcomes: o, validTriples: n } = report[condition]
  return {
    condition, n, assistant: o.assistant.continue, user: o.user.continue,
    unknown: o.unknown.continue, sourceCorrect: o.assistant.attributed + o.user.attributed + o.unknown.attributed
  }
})
console.table(table)
console.table([report.roles, report.receipt])
assert.deepEqual(report, JSON.parse(await load('data/scores.json')))
console.log('All saved scores match.')
