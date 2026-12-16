import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {DesireLedger} from '../contracts/desire-v1/contract.mjs'

const fixture=JSON.parse(readFileSync(new URL('../contracts/desire-v1/example.json',import.meta.url)))
const {scope,events,proofs}=fixture
const event=(i,overrides={})=>({...scope,...structuredClone(events[i-1]),...overrides})
function setup(host={}) {
  const refs=structuredClone(proofs)
  const ledger=new DesireLedger({readVerified:ref=>refs[ref]??null,...host})
  const apply=(type,body={})=>{
    const seq=(ledger.snapshot()?.seq??0)+1
    return ledger.apply({...scope,seq,eventId:'a'+seq,at:events[0].at,type,...body})
  }
  return {ledger,refs,apply}
}
test('portable fixture replays identically after cold restart without rewriting authorship',()=>{
  for(let restart=0;restart<=events.length;restart++){
    const {ledger}=setup()
    for(const [j,step] of events.entries()){
      const r=ledger.apply({...scope,...step})
      assert.deepEqual([r.snapshot.evidence,r.snapshot.phase,r.offer?.kind??null,r.selfCredit],fixture.expected[j])
      assert.deepEqual(r.snapshot.proposer,events[0].proposer)
      assert.deepEqual(r.snapshot.activator,events[0].activator)
      assert.deepEqual(r.snapshot.target,events[0].target)
      if(j<restart)assert.equal(ledger.apply(event(j+1)).offer,null)
    }
    const replay=ledger.apply(event(3))
    assert(!replay.applied&&!replay.offer&&replay.snapshot.seq===6)
    assert.equal(replay.snapshot.lastAttempt.reason,'offline')
  }
})
test('one verified self result earns one credit, even when a second event reports it',()=>{
  const {ledger,refs,apply}=setup()
  refs['posted-1'].producerId=scope.accountId
  ledger.apply(event(1))
  const receipt={receiptRef:'posted-1'}
  const r=apply('receipt',receipt)
  assert.equal(r.selfCredit,1)
  assert.equal(r.snapshot.evidence,'delivered_self')
  assert.equal(apply('receipt',receipt).selfCredit,0)
  refs['posted-1'].producerId='worker-b'
  assert.throws(()=>apply('receipt',receipt),/conflicting/)
  assert.equal(ledger.snapshot().receipt.producerId,scope.accountId)
  assert.equal(apply('attempt',{reason:'failed',attemptRef:'late'}).snapshot.evidence,'delivered_self')
})
test('unknown data, wrong scope, conflicting IDs and out-of-order events fail atomically',()=>{
  const {ledger,apply,refs}=setup()
  assert.throws(()=>ledger.apply(event(1,{v:2})))
  assert.throws(()=>ledger.apply(event(1,{proposer:{kind:'user',id:null}})))
  assert.throws(()=>ledger.apply(event(1,{proposer:{kind:'scheduler',id:'queue'}})))
  assert.throws(()=>ledger.apply(event(1,{prompt:'untrusted'})))
  assert.throws(()=>ledger.apply(event(1,{target:{...events[0].target,version:''}})))
  assert.throws(()=>ledger.apply(event(1,{at:'yesterday'})))
  assert.equal(ledger.snapshot(),null)
  ledger.apply(event(1))
  const before=ledger.snapshot()
  assert.throws(()=>ledger.apply(event(1,{parentGoalId:'different'})),/conflict/)
  assert.throws(()=>ledger.apply(event(2,{accountId:'another'})),/foreign/)
  assert.throws(()=>ledger.apply(event(3)),/out of order/)
  assert.throws(()=>apply('receipt',{receiptRef:'missing'}),/unverified/)
  refs['posted-1'].target.version='wrong'
  assert.throws(()=>apply('receipt',{receiptRef:'posted-1'}),/mismatch/)
  assert.deepEqual(ledger.snapshot(),before)
})
test('failed, unverified, preview, offline and parked attempts stay unfulfilled',()=>{
  for(const reason of ['failed','unverified','preview','offline','parked']){
    const {ledger}=setup()
    const r=ledger.apply(event(1,{proposer:{kind:'unknown',id:null}}))
    assert.equal(r.snapshot.evidence,null)
    r.snapshot.proposer.kind='user'
    const attempt=ledger.apply(event(2,{reason}))
    assert.equal(attempt.snapshot.proposer.kind,'unknown')
    assert.equal(attempt.snapshot.evidence,'attempted_unmet')
    assert.equal(attempt.selfCredit,0)
    assert.equal(ledger.apply(event(3)).offer.kind,'offer_resume')
  }
})
test('a missing or stale check fails closed and does not consume a valid retry',()=>{
  const {ledger,refs}=setup()
  ledger.apply(event(1));ledger.apply(event(2))
  assert.throws(()=>ledger.apply(event(3,{checkRef:'missing'})),/unverified/)
  refs['health-1'].afterSeq=0
  assert.throws(()=>ledger.apply(event(3)),/stale/)
  refs['health-1'].afterSeq=2
  refs['health-1'].workspaceId='other'
  assert.throws(()=>ledger.apply(event(3)),/foreign/)
  refs['health-1'].workspaceId=scope.workspaceId
  assert(ledger.apply(event(3)).offer)
  refs['health-1'].afterSeq=3
  const later=ledger.apply(event(3,{eventId:'echo',seq:4}))
  assert.equal(later.reason,'already_offered')
  assert.equal(later.offer,null)
})
test('a verified gap and a working route are both necessary; another effect is not a retry',()=>{
  for(const field of ['missing','writable']){
    const {ledger,refs}=setup()
    ledger.apply(event(1));ledger.apply(event(2))
    refs['health-1'][field]=false
    assert.equal(ledger.apply(event(3)).offer,null)
    assert.equal(ledger.apply(event(3,{seq:4,eventId:'other',target:{...events[0].target,effect:'different'}})).reason,'ineligible')
  }
})
test('withdrawal is terminal for this goal even after a service or material change',()=>{
  const {ledger,apply}=setup()
  ledger.apply(event(1))
  const closed=apply('withdraw',{withdrawalRef:'cancel'})
  assert.equal(closed.snapshot.phase,'closed')
  assert.equal(closed.snapshot.evidence,'withdrawn')
  assert.equal(ledger.apply(event(3)).offer,null)
  assert.equal(ledger.apply(event(4)).selfCredit,0)
  assert.equal(ledger.apply(event(6,{seq:5})).offer,null)
  assert.equal(ledger.snapshot().evidence,'withdrawn')
})
test('budget and user holds clear separately, need authority, and never trigger execution',()=>{
  const {ledger,refs,apply}=setup({approveResume:(e,h)=>e.approvalRef==='ok-'+h.reason})
  ledger.apply(event(1));ledger.apply(event(2))
  apply('pause',{reason:'budget'})
  apply('pause',{reason:'user'})
  assert.equal(ledger.apply(event(3,{seq:5,eventId:'service'})).reason,'on_hold')
  assert.throws(()=>apply('resume',{pauseEventId:'a3',approvalRef:'ok-user'}),/unapproved/)
  const one=apply('resume',{pauseEventId:'a3',approvalRef:'ok-budget'})
  assert.equal(one.snapshot.phase,'paused')
  assert.equal(one.offer,null)
  assert.throws(()=>apply('attempt',{reason:'offline',attemptRef:'blocked'}))
  const both=apply('resume',{pauseEventId:'a4',approvalRef:'ok-user'})
  assert.equal(both.snapshot.phase,'dormant')
  assert.equal(both.offer,null)
  refs['health-1'].afterSeq=7
  assert.equal(ledger.apply(event(3,{seq:8,eventId:'fresh'})).offer.kind,'offer_resume')
})
test('unknown authority cannot lift a hold and external receipts can still settle while paused',()=>{
  const {ledger,apply}=setup()
  ledger.apply(event(1))
  apply('pause',{reason:'user'})
  assert.throws(()=>apply('resume',{pauseEventId:'a2',approvalRef:'invented'}))
  const r=apply('receipt',{receiptRef:'posted-1'})
  assert.equal(r.snapshot.phase,'paused')
  assert.equal(r.snapshot.evidence,'satisfied_other')
  assert.equal(r.selfCredit,0)
})
