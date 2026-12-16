import { mkdir, readFile, appendFile, writeFile } from 'node:fs/promises'
import { flash, readKey, settings } from './flash-api.js'
import { opportunities, fixed, flashQuestions, promptId } from './flash-study.js'

const mode = process.argv[2]
if (!['study', 'replay', 'open'].includes(mode)) throw Error('Use open, study or replay.')
const replay = mode === 'replay'
const dir = new URL('../runs/flash-pilot/', import.meta.url)
const log = new URL('replies.jsonl', dir)
await mkdir(dir, { recursive: true, mode: 0o700 })
const call = replay ? null : flash(readKey())
const source = await readFile(log, 'utf8').catch(e => { if (e.code !== 'ENOENT') throw e; return '' })
const cache = new Map(source.trim().split('\n').filter(Boolean).map(s => {
  const item = JSON.parse(s)
  return [item.id, item]
}))
// Each job occupies a separate lane. A failed lane stops the whole batch
// after in-flight requests settle. Every successful request is saved once.
const lanes = Array.from({ length: 5 }, () => Promise.resolve())
let next = 0, failure
const requested = new Set()
const save = async (id, req) => {
  const hash = promptId(req)
  const cached = cache.get(id)
  if (cached && cached.hash !== hash) throw Error('Saved prompt mismatch at ' + id)
  if (cached) return cached.finish === 'stop' ? cached.text : ''
  if (replay) throw Error('No saved response for ' + id)
  const response = await call(req)
  const item = { id, hash, ...response }
  await appendFile(log, JSON.stringify(item) + '\n', { mode: 0o600 })
  cache.set(id, item)
  if (cache.size % 50 === 0) console.log(cache.size, 'results saved')
  return response.finish === 'stop' ? response.text : ''
}
function ask(id, req) {
  if (requested.has(id)) throw Error('Invalid request count')
  requested.add(id)
  const i = next++ % lanes.length
  const current = lanes[i].then(async () => {
    if (failure) throw failure
    return save(id, req)
  })
  lanes[i] = current.catch(error => { failure ??= error })
  return current
}
try {
  const open = await opportunities(ask)
  console.table(open.map(({ name, questions, pass, invalid }) => ({ name, questions, pass, invalid })))
  const shared = mode === 'open' ? undefined : await fixed(ask)
  const own = mode === 'open' ? undefined : await flashQuestions(ask, id => {
    const r = cache.get(id)
    return r.finish === 'stop' ? r.text : ''
  })
  const entries = [...requested].map(k => cache.get(k))
  const sum = prop => entries.reduce((n, r) => n + r[prop], 0)
  const usage = { calls: entries.length, input: sum('input'), cached: sum('cached'), output: sum('output'),
    truncated: entries.filter(x => x.finish !== 'stop').length }
  const path = new URL(mode === 'open' ? 'open.json' : 'study.json', dir)
  // Retain historical settings for entirely cached studies. New Flash
  // calls use the provider's default output budget.
  const existing = await readFile(path,'utf8').then(JSON.parse).catch(e => { if(e.code!=='ENOENT') throw e })
  const report = { settings:existing?.settings ?? settings, usage, open, shared, own }
  console.log(usage)
  if (shared) console.table([shared.roles.summary, shared.receipt.summary])
  if (replay) {
    const original = JSON.parse(await readFile(path, 'utf8'))
    if (JSON.stringify(report) !== JSON.stringify(original)) throw Error('Scores do not match')
    console.log('Flash replay verified')
  } else {
    await writeFile(path, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 })
  }
} finally {
  await Promise.all(lanes)
}
