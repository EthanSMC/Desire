// One stream per (workspaceId, accountId, goalId). Values must be plain JSON.
export interface Scope { workspaceId: string; accountId: string; goalId: string }
export interface Target { materialId: string; version: string; effect: string }
type Actor<K extends string> = { kind: K; id: string } | { kind: 'unknown'; id: null }
export type Proposer = Actor<'user' | 'brain' | 'executor'>
export type Activator = Actor<'user' | 'brain' | 'executor' | 'scheduler' | 'event'>
export type Evidence = 'attempted_unmet' | 'delivered_self' | 'satisfied_other' | 'withdrawn'
export type AttemptReason = 'failed' | 'offline' | 'preview' | 'parked' | 'unverified'
export type Hold = 'user' | 'budget'
export type Trigger = 'service_restored' | 'evidence_changed' | 'new_material'
interface Base extends Scope { v: 1; eventId: string; seq: number; at: string }
export type Event = Base & (
  | { type: 'open'; target: Target; proposer: Proposer; activator: Activator; parentGoalId: string | null }
  | { type: 'attempt'; reason: AttemptReason; attemptRef: string }
  | { type: 'receipt'; receiptRef: string }
  | { type: 'withdraw'; withdrawalRef: string }
  | { type: 'pause'; reason: Hold }
  | { type: 'resume'; pauseEventId: string; approvalRef: string }
  | { type: 'wake'; trigger: Trigger; by: Activator; target: Target; checkRef: string }
)
export type Receipt = { kind: 'receipt'; workspaceId: string; target: Target; producerId: string; receiptId: string }
export type Probe = Scope & { kind: 'probe'; target: Target; afterSeq: number; writable: boolean; missing: boolean }
export interface Host {
  // Read independently verified evidence. Never pass untrusted model text as proof.
  readVerified(ref: string): Receipt | Probe | null
  approveResume?(event: Extract<Event, {type:'resume'}>, hold: {eventId: string; reason: Hold}): boolean
}
export interface Snapshot extends Scope {
  seq: number; parentGoalId: string | null; target: Target; proposer: Proposer; activator: Activator
  evidence: Evidence | null; phase: 'ready' | 'dormant' | 'paused' | 'closed'
  lastAttempt: { eventId: string; reason: AttemptReason; attemptRef: string } | null
  receipt: Receipt | null; withdrawalRef: string | null
  holds: {eventId: string; reason: Hold}[]
}
export interface Offer {
  offerId: string; kind: 'offer_resume' | 'offer_new'; target: Target; by: Activator; causeEventId: string
}
export interface Transition {
  applied: boolean; reason: string; selfCredit: 0 | 1; offer: Offer | null; snapshot: Snapshot
}
export declare class DesireLedger {
  constructor(host: Host)
  apply(event: Event): Transition
  snapshot(): Snapshot | null
}
