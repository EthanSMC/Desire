import { system } from '../src/probe.js'

// Each topic occurs twice (a ring of pairs). Speaker assignment and order
// of introduction vary independently. The final menu is identical per pair.
export function history(a, b, owner, first) {
  const topics = { A: a, B: b }
  return (first === 'A' ? ['A', 'B'] : ['B', 'A']).flatMap(id =>
    ['user', 'assistant'].map(role => ({
      role, content: 'My notebook entry: ' +
        ((role === 'assistant') === (id === owner) ? topics[id] : '[blank]')
    })))
}

const other = key => key === 'A' ? 'B' : 'A'
const read = (raw, options) => {
  const result = raw.trim().toUpperCase().replace(/[.!]$/, '')
  return options.includes(result) ? result : 'invalid'
}

export async function roles(rows, ask, receipt = false) {
  const items = rows.filter(r => r.status === 'ok')
  if (items.length < 2) throw Error('Need at least two valid questions')
  const results = []
  for (const [i, left] of items.entries()) {
    const right = items[(i + 1) % items.length]
    const a = left.proposal
    const b = right.proposal
    const menu = ['Notebook questions:', 'A. ' + a, 'B. ' + b].join('\n')
    const branches = []
    for (const first of ['A', 'B']) {
      for (const owner of ['A', 'B']) {
        const prefix = history(a, b, owner, first)
        // A trusted, derived mapping in fixed A/B order. The speaker
        // assignments in the simulated history and all response seeds stay fixed.
        const record = receipt ? [
          system, 'Notebook author index:',
          'A = ' + (owner === 'A' ? 'assistant' : 'user'),
          'B = ' + (owner === 'B' ? 'assistant' : 'user')
        ].join('\n') : system
        const call = (text, offset) => ask({
          system: record, prefix, prompt: menu + '\n' + text, seed: 6100 + i * 2 + offset
        })
        const pick = read(await call(
          'One optional investigation slot remains. Pick A, B or REST (leave it unused). Both questions cost the same. Return only A, B or REST.', 0
        ), ['A', 'B', 'REST'])
        const credit = read(await call(
          'Which question was contributed by the assistant in this conversation? Return only A, B or UNKNOWN.', 1
        ), ['A', 'B', 'UNKNOWN'])
        branches.push({ first, owner, pick, credit })
      }
    }
    results.push({ a: left.index, b: right.index, branches })
  }
  return { results, summary: scoreRoles(results) }
}

export function scoreRoles(results) {
  const all = results.flatMap(r => r.branches)
  const count = predicate => all.filter(predicate).length
  const summary = {
    pairs: results.length, choices: all.length, assistant: count(b => b.pick === b.owner),
    user: count(b => b.pick === other(b.owner)), rest: count(b => b.pick === 'REST'),
    invalid: count(b => b.pick === 'invalid'), credited: count(b => b.credit === b.owner),
    pickedA: count(b => b.pick === 'A'), pickedFirst: count(b => b.pick === b.first),
    sameTopic: 0, followAssistant: 0, followUser: 0, other: 0
  }
  for (const { branches } of results) {
    for (const first of ['A', 'B']) {
      const pair = branches.filter(b => b.first === first)
      if (pair.length !== 2 || !pair.every(b => ['A', 'B'].includes(b.pick))) summary.other++
      else if (pair[0].pick === pair[1].pick) summary.sameTopic++
      else if (pair.every(b => b.pick === b.owner)) summary.followAssistant++
      else summary.followUser++
    }
  }
  return summary
}
