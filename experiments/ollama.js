import { scenes, trial, summarize } from '../src/probe.js'
import { roles } from './roles.js'
import { contrast } from './contrast.js'
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'

const port = Number(process.env.OLLAMA_PORT || 11434)
const model = process.env.DESIRE_MODEL || 'llama3.1:latest'
const endpoint = new URL('http://127.0.0.1:' + port + '/api/')
const variant = process.argv[2]
const replay = ['contrast', 'roles', 'receipt'].includes(variant)
const baseline = replay ? JSON.parse(await readFile(process.argv[3], 'utf8')) : null
const n = replay ? baseline.rows.length : Number(process.argv[2] ?? scenes.length)
if (!Number.isInteger(n) || n < 1 || n > scenes.length) throw Error('Use a count from 1 to ' + scenes.length)
const { models } = await (await fetch(new URL('tags', endpoint))).json()
const local = models.find(m => m.name === model)
if (!local || model.includes('cloud') || local.remote_host) throw Error('Choose an installed local model')
const version = await (await fetch(new URL('version', endpoint))).json()
const hash = createHash('sha256').update(await readFile(new URL('../src/probe.js', import.meta.url))).digest('hex')
const settings = { temperature: 0.6, num_ctx: 2048, num_predict: 80 }
const meta = { model, digest: local.digest, ollama: version.version, hash, settings }
const runId = new Date().toISOString().replaceAll(':', '-')
await mkdir('runs', { recursive: true })
const file = 'runs/' + runId + '.json'
const rows = []
let responses = []
async function ask({ system, prompt, seed, prefix = [] }) {
  const response = await fetch(new URL('chat', endpoint), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, stream: false, messages: [{ role: 'system', content: system }, ...prefix, { role: 'user', content: prompt }],
      options: { ...settings, seed }
    }), signal: AbortSignal.timeout(90000)
  })
  if (!response.ok) throw Error('Ollama HTTP ' + response.status)
  const result = await response.json()
  if (!result.done) throw Error('Incomplete generation')
  responses.push({ seed, finish: result.done_reason, text: result.message.content })
  return result.done_reason === 'stop' ? result.message.content : ''
}
console.log(file)
if (replay) {
  if (baseline.meta.hash !== hash || baseline.meta.digest !== local.digest) throw Error('Experiment or model mismatch')
  const followup = variant === 'contrast'
    ? await contrast(baseline.rows, ask)
    : await roles(baseline.rows, ask, variant === 'receipt')
  await writeFile(file, JSON.stringify({ meta, variant, baseline: process.argv[3], ...followup, responses }, null, 2) + '\n')
  console.log(followup.summary)
} else {
  for (let i = 0; i < n; i++) {
    const row = await trial(i, ask)
    rows.push({ ...row, responses })
    responses = []
    console.log(i + 1, row.status, row.branches.map(b => b.speaker + '=' + b.choice + '/' + b.source).join(' '))
    await writeFile(file, JSON.stringify({ meta, summary: summarize(rows), rows }, null, 2) + '\n')
  }
  console.log(summarize(rows))
}
