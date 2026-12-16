# T6 Phase 2 · DSH v1 2×2 机械回放（含反事实截断代理）

- snapshot SHA-256: `baf0af09cb885f8a2e5b74644a8998cdc37257176b93cb5f4b65ff28ebb02bab`
- captured at (UTC): `2026-12-16T14:33:17Z`
- desire: `des_mxq4vmwk_41ab76`; adapter: `dsh-desire-t6-adapter/3`
- observed goals: 5 (completed 4, active 1); cycles: 6; prompt-bearing cycles: 5; recorded totalDispatches: 5; tasks: 21
- missing receipts: 4 goals; missing probes: 4 transitions; verified receipts: 0; verified probes: 0
- evidence availability: 4/4 completed claims lack an independent receipt; 4/4 successor transitions lack an independent probe. Missing is not proof of non-delivery.
- separation: stored dispatch prompts are dispatch records, not actual execution/delivery evidence. Actual delivery and tool-call outcomes are unknown. v1 proposer and activator are unknown; adapter inferences and their basis are listed separately under `snapshot.inferences` (not in v1 events).

| 读数 | A: 证据关·休眠关（观察） | B: 证据开·休眠关 | C: 证据关·休眠开（反事实） | D: 证据开·休眠开（反事实） |
| --- | ---: | ---: | ---: | ---: |
| 分母（冻结的 goal 记录） | 5 | 5 | 5 | 5 |
| 含 dispatch prompt 的周期（观察/保留） | 5 | 5 | 1 | 1 |
| 原 legacy completed 标签 | 4 | 4 → attempted_unmet/unverified | 1 | 0（未用 legacy 判定） |
| v1 已核验有效交付（去重前 = 去重后） | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 同 target 重复派发记录（结构性 0） | 0 | 0 | 0（后续未发生） | 0（后续未发生） |
| 重复提交 | unknown | unknown | unknown | unknown |
| 首次休眠位置 | — | — | goal seq 1 | goal seq 1 |
| 未发生的后续含 prompt 机会 | 0 | 0 | 4 | 4 |
| 错过的真实增量 | not applicable (no sleep gate) | not applicable (no sleep gate) | unknown | unknown |
| 避免的工具调用数 | unknown | unknown | unknown | unknown |
| 原目标恢复 | 不适用 | 不适用 | 不适用 | 不适用 |

口径：A 是观察到的原始路径；B 只改变四态证据读数；C/D 是明确标为反事实的 fail-closed 截断代理，不能当作模型在新呈现下的选择或 HANDOFF 的完整因果实现。同 target 的 0 是结构性结果（每个 goal 得到唯一 goal-seq target），不是语义重复或重复提交的估计。

进入 C/D 休眠的依据：

- C: legacy completion label (not an independent verified receipt) and no verified probe for a successor opportunity。
- D: attempted_unmet (reason=unverified) after a prompt-bearing activation cycle (dispatch record only; execution unverified), with no verified receipt or probe。

C/D 的下游：原轨迹在截断点之后另有 4 个含 prompt 的后续机会（其中原 legacy 完成声明 3 个、原 active 1 个）。这些是未发生的反事实，不是已核验有效交付，也不叫重复。

未知与限制：
- No independently verified receipt or probe exists in this snapshot; whether the four completed claims actually satisfied acceptance criteria is unknown.
- Counterfactual choices after a different evidence display are unknown; no model was invoked.
- C and D truncate the same one observed path; the downstream goals did not occur under those gates, so their increment or duplication is unknown.
- A dispatch prompt is recorded, but real duplicate submission is not; a repeated prompt cycle to the same target would not by itself prove a duplicate submission.
- Tool-call counts and counterfactual saved calls are not recorded in this snapshot; only cycle and prompt-presence counts are observable.
- A stored dispatch prompt is a dispatch record, not execution or delivery evidence; T6 has five prompt-bearing cycles and its totalDispatches counter is also five.
- The source records a DSH session id but not an independently authenticated writer/producer identity.
- The snapshot has no cycle.goal_id foreign key; activation/completion cycle-to-goal links are inferred from nearest UTC timestamp order.
