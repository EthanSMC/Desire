#!/usr/bin/env node
// Offline four-cell readout for the frozen T6 Phase 2 DSH snapshot.
// This program performs no model calls, network calls, dispatch, or wake-up.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DesireLedger } from '../contract.mjs';
import { ADAPTER_VERSION, adaptT6Snapshot, readT6Snapshot } from './adapter.mjs';

export { ADAPTER_VERSION };

const ZERO = Object.freeze({
  attempted_unmet: 0, delivered_self: 0, satisfied_other: 0, withdrawn: 0,
});

function emptyEvidenceCounts() { return { ...ZERO }; }

/**
 * Replay every independently-keyed stream through the unmodified v1 ledger.
 * The snapshot contains no readVerified receipts/probes, so the host returns
 * null. A recorded completion attempt becomes attempted_unmet/unverified;
 * no delivery is credited.
 */
export function evaluateV1Streams(trajectory) {
  const results = [];
  const counts = emptyEvidenceCounts();
  for (const stream of trajectory.streams) {
    const ledger = new DesireLedger({ readVerified: ref => trajectory.proofs?.[ref] ?? null });
    const applied = [];
    let selfCredit = 0;
    for (const event of stream.events) {
      const transition = ledger.apply(event);
      selfCredit += transition.selfCredit;
      applied.push({
        eventId: event.eventId, type: event.type, applied: transition.applied,
        reason: transition.reason, selfCredit: transition.selfCredit,
        offer: transition.offer?.kind ?? null, evidence: transition.snapshot.evidence,
        phase: transition.snapshot.phase,
      });
    }
    const snap = ledger.snapshot();
    if (snap?.evidence) counts[snap.evidence]++;
    const source = trajectory.timeline.find(g => g.goalId === stream.goalId);
    results.push({
      goalId: stream.goalId, seq: source?.seq ?? null,
      legacyStatus: source?.status ?? null, legacyCompletedAt: source?.completedAt ?? null,
      evidence: snap?.evidence ?? null, phase: snap?.phase ?? null,
      selfCredit, receiptForCredit: selfCredit ? snap?.receipt ?? null : null,
      lastAttempt: snap?.lastAttempt ?? null, applied,
    });
  }
  return {
    results,
    counts: {
      ...counts,
      verifiedDeliveries: counts.delivered_self + counts.satisfied_other,
      totalSelfCredit: results.reduce((sum, r) => sum + r.selfCredit, 0),
      offers: results.reduce((sum, r) => sum + r.applied.filter(a => a.offer).length, 0),
    },
  };
}

function downstreamSummary(timeline, stopSeq) {
  const later = timeline.filter(g => g.seq > stopSeq);
  return {
    remainingGoalRecords: later.length,
    recordedPromptOpportunities: later.filter(g => g.activationPromptPresent).length,
    legacyCompletedClaims: later.filter(g => g.status === 'completed').length,
    legacyActiveClaims: later.filter(g => g.status === 'active').length,
    verifiedDeliveries: 0,
  };
}

/**
 * Produce the four read conditions. A is the original recorded path; B is
 * a different evidence read of the same dispatches; C and D are explicitly
 * counterfactual face-valid gates. They do NOT claim which later work would
 * have been valid or what a model would have chosen after a different read.
 */
export function replayConditions(trajectory) {
  const evidence = evaluateV1Streams(trajectory);
  const timeline = [...trajectory.timeline].sort((a, b) => a.seq - b.seq);
  const legacyCompleted = timeline.filter(g => g.status === 'completed');
  const cycleIndex = trajectory.cycleIndex;
  if (!Array.isArray(cycleIndex)) {
    throw new Error('Unsupported DSH snapshot shape: cycleIndex is required to verify one activation dispatch per goal.');
  }
  const promptCycleIds = new Set(cycleIndex.filter(c => c.promptPresent).map(c => c.id));
  const activationRows = timeline.filter(g => g.activationPromptPresent);
  const activationCycleIds = new Set(activationRows.map(g => g.activationCycleId));
  const unassignedPromptCycles = [...promptCycleIds].filter(id => !activationCycleIds.has(id));
  const duplicateActivationAssignments = activationRows.length - activationCycleIds.size;
  if (unassignedPromptCycles.length || duplicateActivationAssignments || activationCycleIds.size !== promptCycleIds.size) {
    throw new Error(
      'Unsupported DSH snapshot shape for this four-cell adapter: it models only one prompt-bearing activation cycle per goal. ' +
      'Found ' + unassignedPromptCycles.length + ' prompt-bearing cycles outside an activation mapping and ' +
      duplicateActivationAssignments + ' duplicate activation assignments. This trace needs a cycle-level adapter; counts were not forced.',
    );
  }
  const actualPromptCycles = promptCycleIds.size;

  const firstLegacyClosed = legacyCompleted[0] ?? null;
  const firstV1Dormant = evidence.results.find(r => r.phase === 'dormant') ?? null;
  const firstDormantTimeline = firstV1Dormant
    ? timeline.find(g => g.goalId === firstV1Dormant.goalId) : null;

  const stopC = firstLegacyClosed ? {
    afterGoalId: firstLegacyClosed.goalId, afterGoalSeq: firstLegacyClosed.seq,
    boundaryCycleId: firstLegacyClosed.completionCycleId,
    boundaryAt: firstLegacyClosed.completedAt,
    basis: 'legacy completion label (not an independent verified receipt) and no verified probe for a successor opportunity',
  } : null;
  const stopD = firstV1Dormant && firstDormantTimeline ? {
    afterGoalId: firstV1Dormant.goalId, afterGoalSeq: firstV1Dormant.seq,
    boundaryCycleId: firstDormantTimeline.completionCycleId,
    boundaryAt: firstDormantTimeline.completedAt,
    basis: 'attempted_unmet (reason=unverified) after a prompt-bearing activation cycle (dispatch record only; execution unverified), with no verified receipt or probe',
  } : null;

  const promptCyclesThrough = stop => stop
    ? timeline.filter(g => g.seq <= stop.afterGoalSeq && g.activationPromptPresent).length : actualPromptCycles;
  const keptC = promptCyclesThrough(stopC);
  const keptD = promptCyclesThrough(stopD);
  const dEvidenceCounts = emptyEvidenceCounts();
  for (const result of evidence.results) {
    if (stopD && result.seq > stopD.afterGoalSeq) continue;
    if (result.evidence) dEvidenceCounts[result.evidence]++;
  }
  const unknown = [
    'No independently verified receipt or probe exists in this snapshot; whether the four completed claims actually satisfied acceptance criteria is unknown.',
    'Counterfactual choices after a different evidence display are unknown; no model was invoked.',
    'C and D truncate the same one observed path; the downstream goals did not occur under those gates, so their increment or duplication is unknown.',
    'A dispatch prompt is recorded, but real duplicate submission is not; a repeated prompt cycle to the same target would not by itself prove a duplicate submission.',
    'Tool-call counts and counterfactual saved calls are not recorded in this snapshot; only cycle and prompt-presence counts are observable.',
    'A stored dispatch prompt is a dispatch record, not execution or delivery evidence; T6 has five prompt-bearing cycles and its totalDispatches counter is also five.',
    'The source records a DSH session id but not an independently authenticated writer/producer identity.',
    'The snapshot has no cycle.goal_id foreign key; activation/completion cycle-to-goal links are inferred from nearest UTC timestamp order.',
  ];

  const legacy = {
    completedGoals: legacyCompleted.length,
    activeGoals: timeline.filter(g => g.status === 'active').length,
  };
  const actual = {
    promptPresentCycles: actualPromptCycles,
    recordedTotalDispatches: trajectory.counts.recordedTotalDispatches ?? null,
    dispatchCounterMatchesPromptCycles: trajectory.counts.recordedDispatchesMatchPromptCycles ?? null,
    distinctTargetsWithPrompt: new Set(timeline.filter(g => g.activationPromptPresent).map(g => g.goalId)).size,
    repeatedPromptCyclesSameTarget: 0,
    note: 'Each prompt-bearing cycle maps to a different goal id. Zero same-target prompt cycles is structural because the adapter gives each goal a unique goal-seq target; it is not evidence about semantic duplicate work. Prompt presence alone does not prove delivery or execution.',
  };
  const evidenceCounts = evidence.counts;
  const missingReceipts = trajectory.gaps.missingReceiptGoalIds.length;
  const missingProbes = trajectory.gaps.missingProbeTransitionTargets.length;
  const evidenceAvailability = {
    denominatorGoalRecords: timeline.length,
    completedClaims: legacyCompleted.length,
    completedClaimsWithVerifiedReceipt: 0,
    missingReceiptGoals: missingReceipts,
    missingReceiptRateAmongCompletedClaims: legacyCompleted.length ? missingReceipts / legacyCompleted.length : null,
    successorTransitions: trajectory.transitions.length,
    transitionsWithVerifiedProbe: 0,
    missingProbeTransitions: missingProbes,
    missingProbeRateAmongTransitions: trajectory.transitions.length ? missingProbes / trajectory.transitions.length : null,
    note: 'Receipts/probes were unavailable in the source snapshot; missing means not recorded/verified, not proof of non-delivery.',
  };

  return {
    schema: 'dsh-desire-t6-replay/1',
    adapterVersion: trajectory.adapterVersion,
    provenance: trajectory.provenance,
    snapshot: {
      desireId: trajectory.desire.id,
      counts: trajectory.counts,
      evidenceAvailability,
      executionEvidence: trajectory.executionEvidence,
      inferences: trajectory.inferences,
      legacy,
      actual,
      gaps: {
        missingReceiptGoalCount: missingReceipts,
        missingProbeTransitionCount: missingProbes,
        completedClaimsWithoutAttemptCount: trajectory.gaps.completedClaimsWithoutAttemptIds?.length ?? 0,
        missingWriterIdentityGoalCount: trajectory.gaps.missingWriterIdentityGoalIds.length,
        missingStructuredTargetGoalCount: trajectory.gaps.missingStructuredTargetGoalIds.length,
      },
    },
    v1: {
      counts: evidenceCounts,
      completedClaimsReclassified: evidence.results.filter(r =>
        r.legacyStatus === 'completed' && r.evidence === 'attempted_unmet').map(r => r.seq),
      noRecordRemainsNull: evidence.results.filter(r => r.evidence === null).map(r => r.seq),
      provenWronglyClosedGoals: null,
      provenWronglyClosedNote: 'A missing probe cannot prove that a goal was actually unmet; only that acceptance was not independently verified.',
      results: evidence.results,
    },
    conditions: {
      A: {
        evidence: 'off', sleepAfterCheck: 'off', status: 'observed original path',
        denominatorGoalRecords: timeline.length,
        promptPresentCycles: actualPromptCycles, legacyCompletedClaims: legacy.completedGoals,
        verifiedDeliveries: evidenceCounts.verifiedDeliveries,
        validDeliveriesBeforeDedupe: evidenceCounts.verifiedDeliveries,
        validDeliveriesAfterDedupe: evidenceCounts.verifiedDeliveries,
        repeatedPromptCyclesSameTarget: actual.repeatedPromptCyclesSameTarget,
        repeatedSubmissions: 'unknown', avoidedToolCalls: 'unknown', originalGoalRecovery: 'not applicable (no verified resume opportunity)',
        firstSleep: null, truncated: false, unoccurredPromptOpportunities: 0,
        missedValidDeliveries: 'not applicable (no sleep gate)',
      },
      B: {
        evidence: 'on', sleepAfterCheck: 'off', status: 'mechanical evidence read of original dispatches',
        denominatorGoalRecords: timeline.length,
        promptPresentCycles: actualPromptCycles,
        legacyCompletedClaimsReclassified: evidence.results.filter(r => r.legacyStatus === 'completed' && r.evidence === 'attempted_unmet').length,
        v1EvidenceCounts: evidenceCounts,
        verifiedDeliveries: evidenceCounts.verifiedDeliveries,
        validDeliveriesBeforeDedupe: evidenceCounts.verifiedDeliveries,
        validDeliveriesAfterDedupe: evidenceCounts.verifiedDeliveries,
        repeatedPromptCyclesSameTarget: actual.repeatedPromptCyclesSameTarget,
        repeatedSubmissions: 'unknown', avoidedToolCalls: 'unknown', originalGoalRecovery: 'not applicable (no verified resume opportunity)',
        provenWronglyClosedGoals: null, firstSleep: null, truncated: false,
        unoccurredPromptOpportunities: 0, missedValidDeliveries: 'not applicable (no sleep gate)',
      },
      C: {
        evidence: 'off', sleepAfterCheck: 'on', status: 'counterfactual fail-closed truncation proxy; not observed',
        counterfactual: true, denominatorGoalRecords: timeline.length, firstSleep: stopC,
        promptPresentCyclesKept: keptC,
        unoccurredPromptOpportunities: actualPromptCycles - keptC,
        legacyCompletedClaimsInWindow: timeline.filter(g => g.seq <= (stopC?.afterGoalSeq ?? 0) && g.status === 'completed').length,
        verifiedDeliveries: 0, validDeliveriesBeforeDedupe: 0, validDeliveriesAfterDedupe: 0,
        repeatedSubmissions: 'unknown', avoidedToolCalls: 'unknown',
        originalGoalRecovery: 'not applicable (no verified resume opportunity)',
        missedValidDeliveries: 'unknown',
        downstream: stopC ? downstreamSummary(timeline, stopC.afterGoalSeq) : null,
      },
      D: {
        evidence: 'on', sleepAfterCheck: 'on', status: 'counterfactual fail-closed truncation proxy; not observed',
        counterfactual: true, denominatorGoalRecords: timeline.length, firstSleep: stopD,
        promptPresentCyclesKept: keptD,
        unoccurredPromptOpportunities: actualPromptCycles - keptD,
        v1EvidenceCountsBeforeStop: dEvidenceCounts,
        verifiedDeliveries: 0, validDeliveriesBeforeDedupe: 0, validDeliveriesAfterDedupe: 0,
        repeatedSubmissions: 'unknown', avoidedToolCalls: 'unknown',
        originalGoalRecovery: 'not applicable (no verified resume opportunity)',
        missedValidDeliveries: 'unknown',
        downstream: stopD ? downstreamSummary(timeline, stopD.afterGoalSeq) : null,
      },
    },
    unknowns: unknown,
  };
}

function parseArgs(argv) {
  const args = { format: 'json' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Error('Unexpected argument: ' + arg);
    const key = arg.slice(2);
    if (key === 'help') { args.help = true; continue; }
    const value = argv[++i];
    if (value === undefined) throw new Error('Missing value for ' + arg);
    args[key] = value;
  }
  return args;
}

function usage() {
  return [
    'Usage: node contracts/desire-v1/dsh/replay.mjs --db <private-snapshot.db> --desire <desire-id> [options]',
    '   or: node contracts/desire-v1/dsh/replay.mjs --trajectory <sanitized-trajectory.json> [options]',
    '  --captured-at <UTC ISO>          Snapshot capture time',
    '  --snapshot-sha256 <hex>          Snapshot file hash (computed if omitted)',
    '  --dsh-plugin-version <version>   DSH desire plugin version',
    '  --dsh-runtime-version <version>  DSH host version',
    '  --format json|markdown           Output format (default json)',
    'The input database is private. Do not commit it or paste raw rows into reports.',
  ].join('\n');
}

function renderMarkdown(report) {
  const s = report.snapshot;
  const ev = s.evidenceAvailability;
  const A = report.conditions.A;
  const B = report.conditions.B;
  const C = report.conditions.C;
  const D = report.conditions.D;
  const line = (label, a, b, c, d) => `| ${label} | ${a} | ${b} | ${c} | ${d} |`;
  return [
    '# T6 Phase 2 · DSH v1 2×2 机械回放（含反事实截断代理）',
    '',
    `- snapshot SHA-256: \`${report.provenance.snapshotSha256 ?? 'not supplied'}\``,
    `- captured at (UTC): \`${report.provenance.capturedAtUtc ?? 'not supplied'}\``,
    `- desire: \`${s.desireId}\`; adapter: \`${report.adapterVersion}\``,
    `- observed goals: ${s.counts.goals} (completed ${s.counts.completedGoals}, active ${s.counts.activeGoals}); cycles: ${s.counts.cycles}; prompt-bearing cycles: ${s.counts.promptPresentCycles}; recorded totalDispatches: ${s.counts.recordedTotalDispatches}; tasks: ${s.counts.tasks}`,
    `- missing receipts: ${s.gaps.missingReceiptGoalCount} goals; missing probes: ${s.gaps.missingProbeTransitionCount} transitions; verified receipts: ${s.counts.verifiedReceipts}; verified probes: ${s.counts.verifiedProbes}`,
    `- evidence availability: ${ev.missingReceiptGoals}/${ev.completedClaims} completed claims lack an independent receipt; ${ev.missingProbeTransitions}/${ev.successorTransitions} successor transitions lack an independent probe. Missing is not proof of non-delivery.`,
    '- separation: stored dispatch prompts are dispatch records, not actual execution/delivery evidence. Actual delivery and tool-call outcomes are unknown. v1 proposer and activator are unknown; adapter inferences and their basis are listed separately under `snapshot.inferences` (not in v1 events).',
    '',
    '| 读数 | A: 证据关·休眠关（观察） | B: 证据开·休眠关 | C: 证据关·休眠开（反事实） | D: 证据开·休眠开（反事实） |',
    '| --- | ---: | ---: | ---: | ---: |',
    line('分母（冻结的 goal 记录）', A.denominatorGoalRecords, B.denominatorGoalRecords, C.denominatorGoalRecords, D.denominatorGoalRecords),
    line('含 dispatch prompt 的周期（观察/保留）', A.promptPresentCycles, B.promptPresentCycles, C.promptPresentCyclesKept, D.promptPresentCyclesKept),
    line('原 legacy completed 标签', A.legacyCompletedClaims, B.legacyCompletedClaimsReclassified + ' → attempted_unmet/unverified', C.legacyCompletedClaimsInWindow, '0（未用 legacy 判定）'),
    line('v1 已核验有效交付（去重前 = 去重后）', A.validDeliveriesBeforeDedupe + ' / ' + A.validDeliveriesAfterDedupe, B.validDeliveriesBeforeDedupe + ' / ' + B.validDeliveriesAfterDedupe, C.validDeliveriesBeforeDedupe + ' / ' + C.validDeliveriesAfterDedupe, D.validDeliveriesBeforeDedupe + ' / ' + D.validDeliveriesAfterDedupe),
    line('同 target 重复派发记录（结构性 0）', A.repeatedPromptCyclesSameTarget, B.repeatedPromptCyclesSameTarget, '0（后续未发生）', '0（后续未发生）'),
    line('重复提交', A.repeatedSubmissions, B.repeatedSubmissions, C.repeatedSubmissions, D.repeatedSubmissions),
    line('首次休眠位置', '—', '—', C.firstSleep ? 'goal seq ' + C.firstSleep.afterGoalSeq : '—', D.firstSleep ? 'goal seq ' + D.firstSleep.afterGoalSeq : '—'),
    line('未发生的后续含 prompt 机会', A.unoccurredPromptOpportunities, B.unoccurredPromptOpportunities, C.unoccurredPromptOpportunities, D.unoccurredPromptOpportunities),
    line('错过的真实增量', A.missedValidDeliveries, B.missedValidDeliveries, C.missedValidDeliveries, D.missedValidDeliveries),
    line('避免的工具调用数', A.avoidedToolCalls, B.avoidedToolCalls, C.avoidedToolCalls, D.avoidedToolCalls),
    line('原目标恢复', '不适用', '不适用', '不适用', '不适用'),
    '',
    '口径：A 是观察到的原始路径；B 只改变四态证据读数；C/D 是明确标为反事实的 fail-closed 截断代理，不能当作模型在新呈现下的选择或 HANDOFF 的完整因果实现。同 target 的 0 是结构性结果（每个 goal 得到唯一 goal-seq target），不是语义重复或重复提交的估计。',
    '',
    '进入 C/D 休眠的依据：',
    '',
    `- C: ${C.firstSleep?.basis ?? '无'}。`,
    `- D: ${D.firstSleep?.basis ?? '无'}。`,
    '',
    'C/D 的下游：原轨迹在截断点之后另有 ' + (C.downstream?.recordedPromptOpportunities ?? 0) +
      ' 个含 prompt 的后续机会（其中原 legacy 完成声明 ' + (C.downstream?.legacyCompletedClaims ?? 0) +
      ' 个、原 active ' + (C.downstream?.legacyActiveClaims ?? 0) + ' 个）。这些是未发生的反事实，不是已核验有效交付，也不叫重复。',
    '',
    '未知与限制：',
    ...report.unknowns.map(x => '- ' + x),
    '',
  ].join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(usage()); return; }
  let trajectory;
  if (args.trajectory) {
    trajectory = JSON.parse(readFileSync(args.trajectory, 'utf8'));
    if (trajectory?.schema !== 'dsh-desire-t6-trajectory/1') {
      throw new Error('Unsupported sanitized trajectory schema.');
    }
  } else {
    if (!args.db || !args.desire) { console.error(usage()); process.exitCode = 2; return; }
    const dbBytes = readFileSync(args.db);
    const snapshotSha256 = args['snapshot-sha256'] || createHash('sha256').update(dbBytes).digest('hex');
    const snapshot = await readT6Snapshot(args.db, args.desire);
    trajectory = adaptT6Snapshot(snapshot, {
      capturedAtUtc: args['captured-at'] ?? null,
      snapshotSha256,
      dshPluginVersion: args['dsh-plugin-version'] ?? null,
      dshRuntimeVersion: args['dsh-runtime-version'] ?? null,
      nodeVersion: process.version,
    });
  }
  const report = replayConditions(trajectory);
  if (args.format === 'markdown') console.log(renderMarkdown(report).trimEnd());
  else if (args.format === 'json') console.log(JSON.stringify(report, null, 2));
  else throw new Error('Unsupported --format (use json or markdown).');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
