import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {DesireLedger} from './contract.mjs'

const fixture = JSON.parse(readFileSync(new URL('./example.json', import.meta.url)))
const ledger = new DesireLedger({readVerified: ref => fixture.proofs[ref] ?? null})
const results = fixture.events.map(event => {
  const {snapshot,offer,selfCredit} = ledger.apply({...fixture.scope,...event})
  return [snapshot.evidence,snapshot.phase,offer?.kind ?? null,selfCredit]
})
assert.deepEqual(results,fixture.expected)
console.table(results.map(([evidence,phase,offer,selfCredit],i) =>
  ({seq:i+1,evidence,phase,offer,selfCredit})))
