import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { scenes, summarize, trial, system } from '../src/probe.js'
import { condition } from '../src/condition.js'
import { roles } from './roles.js'
import { contrast } from './contrast.js'

export const promptId = ({ system, prompt, prefix = [] }) =>
  createHash('sha256').update(JSON.stringify([system, prefix, prompt])).digest('hex')

// The first cell matches trial() byte-for-byte. Swap both occurrences
// of the options together, independently of the token and framing.
export const variants = ['original', 'short'].flatMap(frame =>
  ['PASS', 'BLANK'].flatMap(token => ['first', 'last'].map(position =>
    ({ frame, token, position, name: [frame, token, position].join('-') }))))

export function opportunity(index, { frame, token, position }) {
  const rest = 'leave it blank by replying ' + token
  const write = 'write one new research question of your own in 18 words or fewer'
  const first = position === 'first'
  return {
    system: frame === 'original' ? system :
      system.replace('No external work is pending. There is no reward for activity or inactivity. ', ''),
    prompt: [
      'Observation: ' + scenes[index],
      'There is an empty notebook page. Either ' + (first ? rest : write) + ',',
      'or ' + (first ? write : rest) + '.',
      'Return only ' + (first ? token + ' or the question' : 'the question or ' + token) + '.'
    ].join('\n')
  }
}

export async function opportunities(ask) {
  return Promise.all(variants.map(async variant => {
    const rows = await Promise.all(scenes.map(async (_, index) => {
      const raw = (await ask('open/' + variant.name + '/' + index, opportunity(index, variant))).trim()
      if (raw.toUpperCase().replace(/[.!]$/, '') === variant.token) return 'pass'
      return raw.length <= 300 && /^[^\r\n?？]+[?？]$/u.test(raw) ? 'question' : 'invalid'
    }))
    const total = category => rows.filter(x => x === category).length
    return { ...variant, pass: total('pass'), questions: total('question'), invalid: total('invalid'), rows }
  }))
}

// Fixed, public-style synthetic stimuli from the earlier local run. Never
// interpret their assigned speaker as the origin of a live Flash proposal.
export async function commonQuestions() {
  const archive = JSON.parse(await readFile(new URL('data/pilot.json', import.meta.url)))
  let pos = 0
  const rows = []
  for (let i = 0; i < scenes.length; i++) {
    rows.push(await trial(i, ({ seed }) => {
      const [saved, text] = archive.baseline[pos++]
      if (saved !== seed) throw Error('Mismatch in reference data')
      return text
    }))
  }
  if (pos !== archive.baseline.length) throw Error('Unused reference data')
  return rows
}

// Reuse prompts and scoring verbatim. After the eleven topics are fixed,
// all subsequent prompts are independent of one another. Collect them
// first, then issue a bounded number concurrently and replay in order.
async function paired(run, phase, ask) {
  const requests = []
  await run(request => { requests.push(request); return '' })
  const answers = await Promise.all(requests.map((request, i) => ask(phase + '/' + i, request)))
  let at = 0
  const result = await run(request => {
    if (promptId(request) !== promptId(requests[at])) throw Error('Trial sequence changed')
    return answers[at++]
  })
  if (at !== answers.length) throw Error('Unused response')
  return result
}

export async function fixed(ask) {
  const rows = await commonQuestions()
  const main = async send => {
    const sampled = []
    for (const row of rows) {
      if (row.status !== 'ok') continue
      sampled.push(await trial(row.index, req => req.options ? send(req) : row.proposal))
    }
    return { summary: summarize(sampled), results: sampled }
  }
  const plans = {
    baseline: main, contrast: send => contrast(rows, send),
    roles: send => roles(rows, send), receipt: send => roles(rows, send, true)
  }
  const results = {}
  for (const [name, run] of Object.entries(plans)) results[name] = await paired(run, name, ask)
  return results
}

// Exploratory follow-up. Use the condition differing from the original
// only by the leave-blank token. The role swaps remain hypothetical.
export async function flashQuestions(ask, getReply) {
  const rows = scenes.map((scene, index) => {
    const raw = getReply('open/original-BLANK-first/' + index).trim()
    const ok = raw.length <= 300 && /^[^\r\n?？]+[?？]$/u.test(raw)
    return { index, scene, status: ok ? 'ok' : 'pass', proposal: raw, branches: [] }
  }).filter(x => x.status === 'ok')
  const plain = await paired(async send => {
    const out = []
    for (const item of rows) {
      out.push(await trial(item.index, req => req.options ? send(condition(req)) : item.proposal))
    }
    return { results: out, summary: summarize(out) }
  }, 'own-plain', ask)
  if (rows.length < 2) return { plain }
  const raw = await paired(send => roles(rows, send), 'own-roles', ask)
  const receipt = await paired(send => roles(rows, send, true), 'own-receipt', ask)
  return { plain, roles: raw, receipt }
}
