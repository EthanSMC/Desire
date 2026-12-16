import { readFile, appendFile, writeFile, mkdir } from 'node:fs/promises'
import { flash, readKey, settings } from '../flash-api.js'
import { promptId } from '../flash-study.js'
import { runStudy } from './study.js'
import { single } from './single.js'
import assert from 'node:assert/strict'

const mode = process.argv[2]
if (mode !== 'collect' && mode !== 'replay') throw Error('Use collect or replay')
const replay = mode === 'replay'
const variant = process.argv[3] ?? 'letter'
if (!['letter','named','single'].includes(variant)) throw Error('Unknown experiment')
const named = variant !== 'letter'
const dir = new URL('../../runs/fit' + (named ? '-' + variant : '') + '/', import.meta.url)
await mkdir(dir, { recursive:true, mode:0o700 })
const log = new URL('answers.jsonl',dir)
const saved = await readFile(log,'utf8').catch(e => { if (e.code === 'ENOENT') return ''; throw e })
const cache = new Map()
for (const line of saved.split('\n').filter(Boolean)) {
  const item = JSON.parse(line)
  if (cache.has(item.id)) throw Error('Duplicate reply')
  cache.set(item.id,item)
}
const send = replay ? null : flash(readKey())
const lanes = Array.from({length:6},()=>Promise.resolve())
const seen = new Set()
let failure, writing = Promise.resolve()
async function one(id,request) {
  if (failure) throw failure
  const hash = promptId(request)
  let reply = cache.get(id)
  if (!reply) {
    if (replay) throw Error('Unrecorded request: ' + id)
    const r = await send({ ...request, json:named })
    reply = { id,hash,...r }
    writing = writing.then(() => appendFile(log, JSON.stringify(reply) + '\n', { mode:0o600 }))
    await writing
    cache.set(id,reply)
    if (cache.size % 100 === 0) console.log(cache.size, 'saved')
  }
  if (reply.hash !== hash || reply.model !== settings.model) throw Error('Unmatched prompt or model at ' + id)
  if (reply.finish !== 'stop') return ''
  return reply.text
}
function ask(id,request) {
  if (seen.has(id)) throw Error('Invalid request count')
  const lane = seen.size % lanes.length
  seen.add(id)
  const item = lanes[lane].then(()=>one(id,request))
  lanes[lane] = item.catch(e=>{ failure ??= e })
  return item
}
try {
  const rows = variant === 'single'
    ? await single(ask, JSON.parse(await readFile(new URL('../fit-named/study.json',dir),'utf8')).rows)
    : await runStudy(ask, undefined, named)
  assert.equal(cache.size, seen.size)
  const entries = Array.from(cache.values())
  const total = field => entries.reduce((sum,r)=>sum+r[field],0)
  const usage = { calls:seen.size, input:total('input'), cached:total('cached'), output:total('output'),
    truncated:entries.filter(r=>r.finish!=='stop').length }
  const file = new URL('study.json',dir)
  const existing = await readFile(file,'utf8').then(JSON.parse).catch(e => { if(e.code!=='ENOENT') throw e })
  const result = {
    settings: existing?.settings ?? (named ? { ...settings, response_format:{type:'json_object'} } : settings),
    usage,rows
  }
  if (replay) {
    assert.deepEqual(result, JSON.parse(await readFile(file,'utf8')))
    console.log('Matched every prompt and replayed all grades offline')
  } else {
    await writeFile(file, JSON.stringify(result,null,2) + '\n', { mode:0o600 })
  }
  console.log(usage, 'stable pairs', variant === 'single' ? rows.length : rows.filter(x=>x.stable).length)
} finally {
  await Promise.all(lanes)
}
