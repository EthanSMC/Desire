// Offline reference reducer. No I/O, scheduler, model calls or authority to dispatch.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'

const check = (ok, message) => { if (!ok) throw new Error(message) }
const id = s => typeof s === 'string' && s.trim() === s && s.length > 0 && !/[\x00-\x1f\x7f]/u.test(s)
const scopeKeys = ['workspaceId', 'accountId', 'goalId']
const targetKeys = ['materialId', 'version', 'effect']
const envelope = [...scopeKeys, 'v', 'eventId', 'seq', 'at', 'type']
const fields = {
  open: ['target', 'proposer', 'activator', 'parentGoalId'], attempt: ['reason', 'attemptRef'],
  receipt: ['receiptRef'], withdraw: ['withdrawalRef'], pause: ['reason'],
  resume: ['pauseEventId', 'approvalRef'], wake: ['trigger', 'by', 'target', 'checkRef']
}
function shape(obj, keys) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    equal(Object.keys(obj).sort(), [...keys].sort()), 'invalid fields')
}
function target(t) {
  shape(t, targetKeys)
  check(targetKeys.every(k => id(t[k])), 'invalid target')
}
function actor(a, isOwner = false) {
  shape(a, ['kind', 'id'])
  const kinds = isOwner ? ['user','brain','executor'] : ['user','brain','executor','scheduler','event']
  check(a.kind === 'unknown' ? a.id === null : kinds.includes(a.kind) && id(a.id), 'invalid actor')
}
function validate(e) {
  check(e?.v === 1 && typeof e.type === 'string' && Object.hasOwn(fields, e.type), 'invalid version or type')
  shape(e, [...envelope, ...fields[e.type]])
  check([...scopeKeys,'eventId'].every(k => id(e[k])), 'invalid identity')
  check(Number.isSafeInteger(e.seq) && e.seq > 0, 'invalid sequence')
  check(typeof e.at === 'string' && Number.isFinite(Date.parse(e.at)) &&
    new Date(e.at).toISOString() === e.at, 'use UTC ISO timestamps with milliseconds')
  for (const k of fields[e.type]) if (k.endsWith('Ref')) check(id(e[k]), 'invalid reference')
  if ('target' in e) target(e.target)
  if (e.type === 'open') {
    actor(e.proposer, true)
    actor(e.activator)
    check(e.parentGoalId === null || (id(e.parentGoalId) && e.parentGoalId !== e.goalId), 'invalid parent')
  } else if (e.type === 'attempt') {
    check(['failed','offline','preview','parked','unverified'].includes(e.reason), 'invalid attempt')
  } else if (e.type === 'wake') {
    actor(e.by)
    check(['service_restored','evidence_changed','new_material'].includes(e.trigger), 'invalid trigger')
  } else if (e.type === 'pause') {
    check(['user','budget'].includes(e.reason), 'invalid hold')
  } else if (e.type === 'resume') check(id(e.pauseEventId), 'invalid pause reference')
}
const settled = s => s.receipt !== null
function phase(s) {
  if (s.evidence === 'withdrawn') return 'closed'
  if (s.holds.length) return 'paused'
  return s.evidence === null ? 'ready' : 'dormant'
}
function offerFor(s, e, kind) {
  const identity = [...scopeKeys.map(k => s[k]), kind, ...targetKeys.map(k => e.target[k]),
    kind === 'offer_resume' ? s.lastAttempt.eventId : null]
  const offerId = createHash('sha256').update(JSON.stringify(identity)).digest('hex')
  return {offerId, kind, target:e.target, by:e.by, causeEventId:e.eventId}
}

export class DesireLedger {
  #host
  #state = null
  #seen = new Map()
  #offers = new Set()
  constructor(host) {
    check(typeof host?.readVerified === 'function', 'verified evidence reader required')
    this.#host = host
  }
  snapshot() { return structuredClone(this.#state) }

  apply(input) {
    const e = structuredClone(input)
    validate(e)
    const prev = this.#state
    if (prev) check(scopeKeys.every(k => e[k] === prev[k]), 'foreign stream')
    const prior = this.#seen.get(e.eventId)
    if (prior) {
      check(equal(prior, e), 'event ID conflict')
      return {applied:false, reason:'duplicate', selfCredit:0, offer:null, snapshot:this.snapshot()}
    }
    check(e.seq === (prev?.seq ?? 0) + 1, 'out of order')
    check((prev === null) === (e.type === 'open'), 'open exactly once')
    const s = this.snapshot() ?? {
      workspaceId:e.workspaceId, accountId:e.accountId, goalId:e.goalId, parentGoalId:e.parentGoalId,
      target:e.target, proposer:e.proposer, activator:e.activator, evidence:null,
      lastAttempt:null, receipt:null, withdrawalRef:null, holds:[]
    }
    let reason = 'recorded', selfCredit = 0, offer = null
    if (e.type === 'pause') {
      s.holds.push({eventId:e.eventId, reason:e.reason})
    } else if (e.type === 'resume') {
      const hold = s.holds.find(h => h.eventId === e.pauseEventId)
      check(hold && this.#host.approveResume?.(structuredClone(e), structuredClone(hold)) === true,
        'unapproved resume')
      s.holds = s.holds.filter(h => h !== hold)
      reason = 'hold_released'
    } else if (s.evidence === 'withdrawn') {
      reason = 'withdrawn'
    } else if (e.type === 'receipt') {
      const r = this.#host.readVerified(e.receiptRef)
      check(r?.kind === 'receipt', 'unverified receipt')
      shape(r, ['kind','workspaceId','target','producerId','receiptId'])
      check(r.workspaceId === s.workspaceId && equal(r.target,s.target) &&
        id(r.producerId) && id(r.receiptId), 'receipt mismatch')
      if (settled(s)) {
        check(equal(r,s.receipt), 'conflicting receipt')
        reason = 'already_settled'
      } else {
        s.receipt = structuredClone(r)
        selfCredit = Number(r.producerId === s.accountId)
        s.evidence = selfCredit ? 'delivered_self' : 'satisfied_other'
      }
    } else if (e.type === 'wake') {
      const different = e.target.materialId !== s.target.materialId || e.target.version !== s.target.version
      if (s.holds.length) reason = 'on_hold'
      else if (e.trigger === 'new_material' ? !different || !settled(s)
        : !equal(e.target,s.target) || s.evidence !== 'attempted_unmet') reason = 'ineligible'
      else {
        const p = this.#host.readVerified(e.checkRef)
        check(p?.kind === 'probe', 'unverified probe')
        shape(p, ['kind',...scopeKeys,'target','afterSeq','writable','missing'])
        check(scopeKeys.every(k => p[k] === s[k]) && equal(p.target,e.target) && p.afterSeq === prev.seq &&
          typeof p.missing === 'boolean' && typeof p.writable === 'boolean', 'stale or foreign probe')
        if (!p.missing) reason = 'already_present'
        else if (!p.writable) reason = 'unavailable'
        else {
          const next = offerFor(s, e, different ? 'offer_new' : 'offer_resume')
          if (this.#offers.has(next.offerId)) reason = 'already_offered'
          else { offer = next; reason = 'offer' }
        }
      }
    } else if (settled(s)) {
      reason = 'already_settled'
    } else if (e.type === 'withdraw') {
      s.evidence = 'withdrawn'
      s.withdrawalRef = e.withdrawalRef
    } else if (e.type === 'attempt') {
      check(!s.holds.length,'attempt while paused')
      s.lastAttempt = {eventId:e.eventId, reason:e.reason, attemptRef:e.attemptRef}
      s.evidence = 'attempted_unmet'
    }
    s.seq = e.seq
    s.phase = phase(s)
    if (offer) this.#offers.add(offer.offerId)
    this.#seen.set(e.eventId,e)
    this.#state = s
    return {applied:true, reason, selfCredit, offer:structuredClone(offer), snapshot:this.snapshot()}
  }
}
