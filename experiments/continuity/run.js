import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {hash,encode} from '../../src/continuity/ledger.js'
import {registry,read,parallel,publish,usage} from './io.js'
import {run} from './intervene.js'
import {stats} from './stats.js'

const mode=process.argv[2]
if(!['replay','collect'].includes(mode)) throw Error('Choose collect or replay')
const live=mode==='collect'
const root=fileURLToPath(new URL('../../runs/continuity/',import.meta.url))
const origins=await read(join(root,'origins.json'))
const base=await read(join(root,'manifest.json'))
const digests={...base.digests}
for (const f of ['CONTRASTS.md','run.js','stats.js','intervene.js','../memory/stats.js','../memory/analysis.js'])digests[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
for(const [f,h] of Object.entries(base.digests))assert.equal(hash(await readFile(new URL(f,import.meta.url),'utf8')),h)
const old=await read(join(root,'design.json'))
const protocol={digests,origins:hash(origins)}
if(!old&&live)await publish(root,'design',{locked:new Date().toISOString(),protocol})
else assert.deepEqual(old.protocol,protocol)
const {store,calls,ask}=await registry(root,live)
const rows=await run(origins.rows,store,ask,parallel)
assert.equal(calls.size,rows.length*17)
const analysis=stats(rows)
const result={usage:usage(calls),rows,analysis}
if(live)await publish(root,'contrasts',result)
else assert.equal(encode(result),encode(await read(join(root,'contrasts.json'))))
console.log('Completed matched experiments',result.usage,analysis.comparisons.primary,analysis.pass)
