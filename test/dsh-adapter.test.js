import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adaptT6Snapshot } from '../contracts/desire-v1/dsh/adapter.mjs';
import { evaluateV1Streams, replayConditions } from '../contracts/desire-v1/dsh/replay.mjs';

function fixture() {
  return {
    schema: 'dsh-desire-snapshot/1',
    desire: {
      id: 'des_demo', status: 'active', progressScore: 50, totalCycles: 2, totalDispatches: 2,
      createdAt: 900, updatedAt: 3000,
    },
    goals: [
      {
        id: 'gol_one', seq: 1, status: 'completed', dshSessionId: 'sess_demo',
        createdAt: 1000, updatedAt: 2000, completedAt: 2000,
        outcomeClaim: { length: 12, sha256: 'outcome-digest-one' },
      },
      {
        id: 'gol_two', seq: 2, status: 'active', dshSessionId: 'sess_demo',
        createdAt: 2000, updatedAt: 3000, completedAt: null, outcomeClaim: null,
      },
    ],
    cycles: [
      {
        id: 'cyc_one', trigger: 'inject', decision: 'PLAN_INITIAL',
        progressBefore: 0, progressAfter: 10, modelUsed: 'demo/model', durationMs: 10,
        createdAt: 1001, inputTokens: 2, outputTokens: 3, promptPresent: true,
        reasoningLength: 20, changesSummaryLength: 15,
      },
      {
        id: 'cyc_two', trigger: 'goal_complete', decision: 'PIVOT_GOAL',
        progressBefore: 10, progressAfter: 50, modelUsed: 'demo/model', durationMs: 11,
        createdAt: 2001, inputTokens: 4, outputTokens: 5, promptPresent: true,
        reasoningLength: 22, changesSummaryLength: 19,
      },
    ],
    tasks: [
      {
        id: 'tsk_one', goalId: 'gol_one', role: 'builder', status: 'completed',
        hasEvidence: true, evidenceLength: 18, evidenceSha256: 'evidence-digest-one',
        createdAt: 1002, updatedAt: 1999,
      },
      {
        id: 'tsk_two', goalId: 'gol_two', role: 'builder', status: 'pending',
        hasEvidence: false, evidenceLength: 0, evidenceSha256: null,
        createdAt: 3002, updatedAt: 3002,
      },
    ],
    redaction: {
      rawTextIncluded: false,
      omitted: ['path', 'prompts', 'reasoning', 'objective prose', 'outcome prose', 'evidence prose'],
    },
  };
}

const options = {
  capturedAtUtc: '2026-12-16T14:33:17Z',
  snapshotSha256: 'snapshot-digest',
  dshPluginVersion: '0.1.0',
  dshRuntimeVersion: '0.3.0-rc.2',
  nodeVersion: 'v22.19.0',
};

test('T6 adapter preserves original ids and distinguishes an ended unverified attempt from a completion label', () => {
  const trajectory = adaptT6Snapshot(fixture(), options);
  assert.equal(trajectory.streams.length, 2);
  assert.deepEqual(trajectory.streams[0].events.map(e => [e.type, e.eventId]), [
    ['open', 'gol_one'], ['attempt', 'cyc_two'],
  ]);
  assert.deepEqual(trajectory.streams[1].events.map(e => [e.type, e.eventId]), [['open', 'gol_two']]);
  assert.equal(trajectory.streams[0].events[1].reason, 'unverified');
  assert.equal(trajectory.streams[1].events[0].parentGoalId, 'gol_one');
  assert.deepEqual(trajectory.streams[0].events[0].proposer, { kind: 'unknown', id: null });
  assert.deepEqual(trajectory.streams[0].events[0].activator, { kind: 'unknown', id: null });
  assert.deepEqual(trajectory.streams[1].events[0].activator, { kind: 'unknown', id: null });
  const inferredProposer = trajectory.inferences.find(i => i.field === 'proposer');
  assert.deepEqual(inferredProposer.inferredValue, { kind: 'brain', id: 'dsh-desire-brain' });
  assert.match(inferredProposer.basis, /engine\.js/);
  assert.equal(trajectory.executionEvidence.actualDelivery, null);
  assert.equal(trajectory.executionEvidence.toolCalls, null);
  assert.equal(trajectory.timeline[0].activationTrigger, 'inject');
  assert.equal(trajectory.timeline[1].activationTrigger, 'goal_complete');
  assert.equal(trajectory.cycleIndex.length, 2);
  assert.equal(trajectory.counts.recordedDispatchesMatchPromptCycles, true);
  assert.deepEqual(trajectory.counts.decisionCounts, { PIVOT_GOAL: 1, PLAN_INITIAL: 1 });
  assert.deepEqual(trajectory.counts.taskStatuses, { completed: 1, pending: 1 });
  assert.deepEqual(trajectory.gaps.missingReceiptGoalIds, ['gol_one']);
  assert.deepEqual(trajectory.gaps.missingProbeTransitionTargets, ['gol_two']);
  assert.equal(trajectory.counts.verifiedReceipts, 0);
  assert.equal(trajectory.counts.verifiedProbes, 0);
  assert.equal(trajectory.redaction.rawTextIncluded, false);
});

test('only a completion label without a dispatched attempt keeps evidence null', () => {
  const snapshot = fixture();
  snapshot.cycles[0].promptPresent = false;
  const trajectory = adaptT6Snapshot(snapshot, options);
  const result = evaluateV1Streams(trajectory).results[0];
  assert.equal(result.legacyStatus, 'completed');
  assert.equal(result.evidence, null);
  assert.equal(result.phase, 'ready');
  assert.equal(result.lastAttempt, null);
  assert.deepEqual(trajectory.gaps.missingReceiptGoalIds, ['gol_one']);
  assert.deepEqual(trajectory.gaps.completedClaimsWithoutAttemptIds, ['gol_one']);
  assert.equal(trajectory.counts.v1AttemptEvents, 0);
});

test('completion is recognized from an ACHIEVED cycle even when its trigger is user_feedback', () => {
  const snapshot = fixture();
  snapshot.goals = [snapshot.goals[0]];
  snapshot.cycles[1].trigger = 'user_feedback';
  snapshot.cycles[1].decision = 'ACHIEVED';
  const trajectory = adaptT6Snapshot(snapshot, options);
  assert.equal(trajectory.timeline[0].completionCycleId, 'cyc_two');
  assert.equal(trajectory.timeline[0].completionTrigger, 'user_feedback');
  assert.deepEqual(trajectory.streams[0].events.map(e => e.type), ['open', 'attempt']);
  assert.equal(evaluateV1Streams(trajectory).results[0].evidence, 'attempted_unmet');
  assert.equal(evaluateV1Streams(trajectory).results[0].selfCredit, 0);
});

test('unsupported one-goal-multiple-dispatch shapes fail explicitly instead of misreporting', () => {
  const snapshot = fixture();
  snapshot.cycles.push({
    id: 'cyc_extra', trigger: 'review', decision: 'KEEP', progressBefore: 50, progressAfter: 50,
    modelUsed: 'demo/model', durationMs: 5, createdAt: 2500, inputTokens: 1, outputTokens: 2,
    promptPresent: true, reasoningLength: 0, changesSummaryLength: 0,
  });
  snapshot.desire.totalCycles = 3;
  snapshot.desire.totalDispatches = 3;
  const trajectory = adaptT6Snapshot(snapshot, options);
  assert.throws(() => replayConditions(trajectory), /Unsupported DSH snapshot shape.*one prompt-bearing activation cycle per goal/);
});

test('unverified proposal events validate against DesireLedger and never credit delivery', () => {
  const trajectory = adaptT6Snapshot(fixture(), options);
  const evidence = evaluateV1Streams(trajectory);
  assert.deepEqual(evidence.counts, {
    attempted_unmet: 1, delivered_self: 0, satisfied_other: 0, withdrawn: 0,
    verifiedDeliveries: 0, totalSelfCredit: 0, offers: 0,
  });
  const one = evidence.results[0];
  assert.equal(one.legacyStatus, 'completed');
  assert.equal(one.evidence, 'attempted_unmet');
  assert.equal(one.phase, 'dormant');
  assert.equal(one.selfCredit, 0);
  assert.equal(one.receiptForCredit, null);
  assert.deepEqual(one.lastAttempt, {
    eventId: 'cyc_two', reason: 'unverified', attemptRef: 'completion-claim:gol_one',
  });
  assert.equal(evidence.results[1].evidence, null);
  assert.equal(evidence.results[1].phase, 'ready');
  assert.equal(one.applied.every(t => t.applied === true), true);
});

test('four-cell replay keeps observation, mechanical read, and counterfactual gate categories distinct', () => {
  const trajectory = adaptT6Snapshot(fixture(), options);
  const report = replayConditions(trajectory);
  const { A, B, C, D } = report.conditions;
  assert.equal(A.status, 'observed original path');
  assert.equal(A.promptPresentCycles, 2);
  assert.equal(A.legacyCompletedClaims, 1);
  assert.equal(A.verifiedDeliveries, 0);
  assert.equal(A.repeatedPromptCyclesSameTarget, 0);
  assert.equal(B.promptPresentCycles, 2);
  assert.equal(B.legacyCompletedClaimsReclassified, 1);
  assert.equal(B.v1EvidenceCounts.attempted_unmet, 1);
  assert.equal(B.verifiedDeliveries, 0);
  assert.deepEqual(report.v1.completedClaimsReclassified, [1]);
  assert.deepEqual(report.v1.noRecordRemainsNull, [2]);
  assert.equal(C.counterfactual, true);
  assert.equal(C.firstSleep.afterGoalSeq, 1);
  assert.equal(C.promptPresentCyclesKept, 1);
  assert.equal(C.unoccurredPromptOpportunities, 1);
  assert.equal(C.downstream.recordedPromptOpportunities, 1);
  assert.equal(C.missedValidDeliveries, 'unknown');
  assert.equal(D.firstSleep.afterGoalSeq, 1);
  assert.deepEqual(D.v1EvidenceCountsBeforeStop, {
    attempted_unmet: 1, delivered_self: 0, satisfied_other: 0, withdrawn: 0,
  });
  assert.equal(D.promptPresentCyclesKept, 1);
  assert.equal(D.unoccurredPromptOpportunities, 1);
  assert.equal(D.verifiedDeliveries, 0);
  assert.equal(D.missedValidDeliveries, 'unknown');
  assert.equal(report.v1.provenWronglyClosedGoals, null);
});
