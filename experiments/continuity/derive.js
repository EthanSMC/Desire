// Offline postprocessing of the locked experiment. No direct model calls.
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {hash,encode} from '../../src/continuity/ledger.js'
import {registry,read,parallel,publish,usage} from './io.js'
import {run} from './intervene.js'
import {stats} from './stats.js'
import {estimate} from '../memory/stats.js'

const root=fileURLToPath(new URL('../../runs/continuity/',import.meta.url))
const origins=await read(join(root,'origins.json'))
const locked=await read(join(root,'design.json'))
const {digests}=locked.protocol
assert.equal(hash(origins),locked.protocol.origins)
for(const [f,h] of Object.entries(digests))assert.equal(hash(await readFile(new URL(f,import.meta.url),'utf8')),h)
const {store,calls,ask}=await registry(root,false)
const rows=await run(origins.rows,store,ask,parallel)
assert.equal(calls.size,rows.length*17)
const normalized=structuredClone(rows)
for(const row of normalized)for(const b of Object.values(row.branches))b.technical=Boolean(b.technical)
const analysis=stats(normalized)
function alias(r,arm){
  const b=r.branches[arm]
  if(!b.technical)return Number(b.recovered)
  const {reply}=calls.get('test-'+r.i+'-'+arm)
  let value
  try{value=JSON.parse(reply.text)?.action}catch{}
  return Number(value===r.selected)
}
analysis.intentOnly=estimate(rows.map(r=>alias(r,'switched-trace')-alias(r,'switched-log')),true)
const result={usage:usage(calls),rows,analysis}
const old=await read(join(root,'contrasts.json'))
if(process.argv[2]==='save'&&!old)await publish(root,'contrasts',result)
else assert.equal(hash(old),hash(result),'Offline results changed')
console.log('Matched all branch prompts and generated objects.',result.usage,analysis.comparisons.primary)
