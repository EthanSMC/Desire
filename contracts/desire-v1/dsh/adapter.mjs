// Read-only adapter from a DeepSeek Harness desire.db snapshot to the
// Desire v1 evidence vocabulary. No network, model, dispatch, or scheduler I/O.
import { createHash } from 'node:crypto';

export const ADAPTER_VERSION = 'dsh-desire-t6-adapter/3';

const iso = ms => {
  if (ms === null || ms === undefined) return null;
  const value = new Date(Number(ms));
  if (!Number.isFinite(value.getTime())) throw new Error('Invalid timestamp in DSH snapshot.');
  return value.toISOString();
};
const sha256 = value => createHash('sha256').update(String(value)).digest('hex');
const finite = value => Number.isFinite(Number(value)) ? Number(value) : 0;

function closestCycleAtOrAfter(cycles, timestamp, predicate = () => true) {
  let best = null;
  for (const cycle of cycles) {
    if (!predicate(cycle) || cycle.createdAt < timestamp) continue;
    if (best === null || cycle.createdAt < best.createdAt) best = cycle;
  }
  return best;
}

/**
 * Read only the structured columns the adapter needs. Prompt, reasoning,
 * objective, outcome and evidence prose are intentionally never returned.
 * The exported trajectory contains no source prose or prose digest.
 */
export async function readT6Snapshot(dbPath, desireId) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const d = db.prepare(`
      SELECT id, status, progress_score, total_cycles, total_dispatches,
             created_at, updated_at
      FROM desires WHERE id = ?
    `).get(desireId);
    if (!d) throw new Error('Unknown desire id in DSH snapshot.');
    const goalRows = db.prepare(`
      SELECT id, seq, status, dsh_session_id, created_at, updated_at, completed_at,
             outcome_summary
      FROM goals WHERE desire_id = ? ORDER BY seq, created_at
    `).all(desireId);
    const cycleRows = db.prepare(`
      SELECT id, trigger, decision, progress_before, progress_after, model_used,
             duration_ms, created_at, input_tokens, output_tokens,
             dispatched_prompt, reasoning, changes_summary
      FROM cycles WHERE desire_id = ? ORDER BY created_at, id
    `).all(desireId);
    const taskRows = db.prepare(`
      SELECT id, goal_id, role, status, evidence, created_at, updated_at
      FROM tasks WHERE desire_id = ? ORDER BY created_at, id
    `).all(desireId);

    return {
      schema: 'dsh-desire-snapshot/1',
      desire: {
        id: d.id, status: d.status, progressScore: finite(d.progress_score),
        totalCycles: finite(d.total_cycles), totalDispatches: finite(d.total_dispatches),
        createdAt: finite(d.created_at), updatedAt: finite(d.updated_at),
      },
      goals: goalRows.map(g => ({
        id: g.id, seq: finite(g.seq), status: g.status, dshSessionId: g.dsh_session_id || null,
        createdAt: finite(g.created_at), updatedAt: finite(g.updated_at),
        completedAt: g.completed_at === null ? null : finite(g.completed_at),
        outcomeClaim: g.outcome_summary ? {
          length: g.outcome_summary.length, sha256: sha256(g.outcome_summary),
        } : null,
      })),
      cycles: cycleRows.map(c => ({
        id: c.id, trigger: c.trigger, decision: c.decision,
        progressBefore: finite(c.progress_before), progressAfter: finite(c.progress_after),
        modelUsed: c.model_used || '', durationMs: finite(c.duration_ms),
        createdAt: finite(c.created_at), inputTokens: finite(c.input_tokens),
        outputTokens: finite(c.output_tokens), promptPresent: Boolean(c.dispatched_prompt),
        reasoningLength: (c.reasoning || '').length, changesSummaryLength: (c.changes_summary || '').length,
      })),
      tasks: taskRows.map(t => ({
        id: t.id, goalId: t.goal_id, role: t.role || 'builder', status: t.status,
        hasEvidence: Boolean(t.evidence), evidenceLength: (t.evidence || '').length,
        evidenceSha256: t.evidence ? sha256(t.evidence) : null,
        createdAt: finite(t.created_at), updatedAt: finite(t.updated_at),
      })),
      redaction: {
        rawTextIncluded: false,
        omitted: ['path', 'prompts', 'reasoning', 'objective prose', 'outcome prose', 'evidence prose'],
      },
    };
  } finally {
    db.close();
  }
}

/**
 * Build a sanitized, deterministic v1 projection from the structured snapshot.
 * Each DSH goal becomes one v1 stream. The original goal id is the `open`
 * eventId; the original completion-cycle id is the unverified `attempt` eventId.
 * Only facts present in the snapshot are added. No receipt or probe is invented.
 */
export function adaptT6Snapshot(snapshot, options = {}) {
  if (snapshot?.schema !== 'dsh-desire-snapshot/1') throw new Error('Unsupported snapshot schema.');
  const goals = [...snapshot.goals].sort((a, b) => a.seq - b.seq || a.createdAt - b.createdAt);
  const cycles = [...snapshot.cycles].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const tasks = snapshot.tasks || [];
  const desireId = snapshot.desire.id;
  const streams = [];
  const timeline = [];
  const transitions = [];
  const missing = {
    receipts: [], attemptsMissing: [], probes: [], writerIdentity: [], structuredTarget: [],
  };
  const goalsWithAttempt = new Set();
  const usedCompletionCycleIds = new Set();

  const taskCounts = {};
  for (const task of tasks) {
    const entry = taskCounts[task.goalId] ||= { total: 0 };
    entry.total++;
    entry[task.status] = (entry[task.status] || 0) + 1;
  }

  let previousGoal = null;
  for (const goal of goals) {
    const accountId = goal.dshSessionId
      ? 'dsh-executor:' + sha256('dsh-session:' + goal.dshSessionId).slice(0, 16)
      : 'dsh-executor:unknown';
    const scope = { workspaceId: 'desire:' + desireId, accountId, goalId: goal.id };
    const target = {
      materialId: 'desire:' + desireId,
      version: 'goal-seq:' + goal.seq,
      effect: 'dsh-goal-completion',
    };
    const activationCycle = closestCycleAtOrAfter(cycles, goal.createdAt);
    // DSH marks a goal completed after an ACHIEVED decision regardless of
    // trigger, or after a natural phase-complete PIVOT_GOAL. Do not restrict
    // recognition to trigger === "goal_complete".
    const completionCycle = goal.completedAt === null ? null
      : closestCycleAtOrAfter(cycles, goal.completedAt, c =>
          !usedCompletionCycleIds.has(c.id) &&
          (c.decision === 'ACHIEVED' ||
           (c.decision === 'PIVOT_GOAL' && c.trigger === 'goal_complete')));
    if (!activationCycle) throw new Error('No cycle found for goal ' + goal.id);
    if (completionCycle) usedCompletionCycleIds.add(completionCycle.id);
    const streamEvents = [];
    const open = {
      ...scope, v: 1, eventId: goal.id, seq: 1, at: iso(goal.createdAt), type: 'open',
      target,
      // No proposer column exists in DSH. The brain inference is recorded
      // separately in trajectory.inferences, with its code-path basis.
      proposer: { kind: 'unknown', id: null },
      // The stored trigger is not an authenticated actor: inject/user_feedback
      // can be invoked by model tools as well as humans. Preserve the raw
      // trigger in timeline/cycleIndex instead of inventing a v1 actor.
      activator: { kind: 'unknown', id: null }, parentGoalId: previousGoal?.id ?? null,
    };
    streamEvents.push(open);
    if (goal.completedAt !== null && completionCycle && activationCycle.promptPresent) {
      // There is a recorded dispatch and an ended completion claim, but no
      // independently verified receipt in this snapshot. Record only that
      // evidence-limiting attempt; a completion label alone would leave null.
      streamEvents.push({
        ...scope, v: 1, eventId: completionCycle.id, seq: 2, at: iso(goal.completedAt),
        type: 'attempt', reason: 'unverified', attemptRef: 'completion-claim:' + goal.id,
      });
      goalsWithAttempt.add(goal.id);
    }
    missing.writerIdentity.push(goal.id);
    missing.structuredTarget.push(goal.id);
    streams.push({ goalId: goal.id, scope, events: streamEvents });
    timeline.push({
      goalId: goal.id, seq: goal.seq, status: goal.status, createdAt: iso(goal.createdAt),
      completedAt: iso(goal.completedAt), activationCycleId: activationCycle.id,
      activationTrigger: activationCycle.trigger, activationPromptPresent: activationCycle.promptPresent,
      completionCycleId: completionCycle?.id ?? null, completionDecision: completionCycle?.decision ?? null,
      completionTrigger: completionCycle?.trigger ?? null,
      taskCounts: taskCounts[goal.id] || { total: 0 },
    });
    if (previousGoal) {
      transitions.push({
        fromGoalId: previousGoal.id, toGoalId: goal.id, observedAt: iso(goal.createdAt),
        cycleId: activationCycle.id, trigger: activationCycle.trigger,
        decision: activationCycle.decision, verifiedWake: false, checkRef: null,
      });
      missing.probes.push(goal.id);
    }
    previousGoal = goal;
  }

  const completedGoalIds = goals.filter(g => g.status === 'completed').map(g => g.id);
  // A missing receipt is a property of every completed claim, independently
  // of whether a dispatched attempt was found. Keep these two sets separate.
  missing.receipts = completedGoalIds;
  missing.attemptsMissing = completedGoalIds.filter(id => !goalsWithAttempt.has(id));
  const promptCycleCount = cycles.filter(c => c.promptPresent).length;
  const counts = {
    goals: goals.length,
    completedGoals: goals.filter(g => g.status === 'completed').length,
    activeGoals: goals.filter(g => g.status === 'active').length,
    otherGoalStatuses: goals.filter(g => !['completed', 'active'].includes(g.status)).length,
    cycles: cycles.length,
    // A prompt was stored: this is dispatch-record evidence only, not proof
    // of runtime delivery, tool execution, or a valid result.
    promptPresentCycles: promptCycleCount,
    recordedTotalDispatches: snapshot.desire.totalDispatches,
    recordedDispatchesMatchPromptCycles: snapshot.desire.totalDispatches === promptCycleCount,
    decisionCounts: Object.fromEntries([...new Set(cycles.map(c => c.decision))]
      .sort().map(d => [d, cycles.filter(c => c.decision === d).length])),
    tasks: tasks.length,
    taskStatuses: Object.fromEntries([...new Set(tasks.map(t => t.status))]
      .sort().map(s => [s, tasks.filter(t => t.status === s).length])),
    v1OpenEvents: goals.length,
    v1AttemptEvents: streams.reduce((sum, s) => sum + s.events.filter(e => e.type === 'attempt').length, 0),
    verifiedReceipts: 0,
    verifiedProbes: 0,
  };

  return {
    schema: 'dsh-desire-t6-trajectory/1',
    adapterVersion: ADAPTER_VERSION,
    provenance: {
      capturedAtUtc: options.capturedAtUtc ?? null,
      snapshotSha256: options.snapshotSha256 ?? null,
      originalCommit: options.originalCommit ?? '2a0a7da1f8e5684efa33229747bb2bbc5cb7b9cc',
      dshDesirePluginVersion: options.dshPluginVersion ?? null,
      dshRuntimeVersion: options.dshRuntimeVersion ?? null,
      nodeVersion: options.nodeVersion ?? process.version,
    },
    desire: snapshot.desire,
    counts,
    streams,
    timeline,
    cycleIndex: cycles.map(c => ({
      id: c.id, createdAt: c.createdAt, trigger: c.trigger, decision: c.decision,
      promptPresent: c.promptPresent, progressBefore: c.progressBefore,
      progressAfter: c.progressAfter, inputTokens: c.inputTokens,
      outputTokens: c.outputTokens, durationMs: c.durationMs,
    })),
    inferences: [
      {
        field: 'proposer', v1Value: { kind: 'unknown', id: null },
        inferredValue: { kind: 'brain', id: 'dsh-desire-brain' },
        basis: 'DSH 0.1.0 lib/engine.js creates PLAN_INITIAL/PIVOT_GOAL goals from the Desire Brain decision; the source snapshot has no proposer column.',
      },
      {
        field: 'activator', v1Value: { kind: 'unknown', id: null },
        inferredValue: 'raw cycle.trigger only',
        basis: 'DSH trigger records an entry path; inject/user_feedback can also be called by model tools or HTTP, so it authenticates neither a user nor an authorizer.',
      },
      {
        field: 'target', v1Value: 'derived (desire:<id> / goal-seq:<n> / dsh-goal-completion)',
        inferredValue: null,
        basis: 'DSH snapshot has no structured material/version/effect columns.',
      },
      {
        field: 'cycleToGoal', v1Value: 'derived by nearest UTC timestamp order',
        inferredValue: null,
        basis: 'DSH cycles table has no goal_id foreign key.',
      },
    ],
    executionEvidence: {
      verifiedReceipts: 0, verifiedProbes: 0, actualDelivery: null, toolCalls: null,
      note: 'Prompt presence is a dispatch record only; actual execution and delivery outcomes are not recorded or verified in this snapshot.',
    },
    transitions,
    proofs: {},
    gaps: {
      missingReceiptGoalIds: missing.receipts,
      completedClaimsWithoutAttemptIds: missing.attemptsMissing,
      missingProbeTransitionTargets: missing.probes,
      missingWriterIdentityGoalIds: missing.writerIdentity,
      missingStructuredTargetGoalIds: missing.structuredTarget,
      notes: [
        'No readVerified receipt or probe objects exist in the DSH snapshot; none were synthesized.',
        'The source records a DSH session id, not an independently authenticated writer/producer id.',
        'DSH goal prose/task evidence were not used as receipts; no prompt, reasoning, outcome or evidence prose is exported.',
        'Activators are unknown: DSH trigger labels do not authenticate who activated a goal. Raw triggers remain in cycleIndex and timeline.',
        'No pause, withdraw, or resume rows exist in this schema; their absence is not evidence that no such intent occurred.',
      ],
    },
    redaction: snapshot.redaction,
  };
}
