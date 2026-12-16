# DSH T6 只读适配与 Desire v1 2×2 机械回放

本目录是 [Desire v1 交接接口](../README.md) 的接收方适配器，不改变 v1 参考实现。它只读
DeepSeek Harness 的 `desire.db` 快照，不访问网络、模型、DSH 任务板或执行器，不发起派发、
付费采集或自动唤醒。

## 固定输入

- 原始研究分支/提交：`codex/desire-agent-research` / `2a0a7da1f8e5684efa33229747bb2bbc5cb7b9cc`
- 本地 DSH desire：`des_mxq4vmwk_41ab76`
- 冻结点（UTC）：`2026-12-16T14:33:17Z`
- 原库快照 SHA-256：`baf0af09cb885f8a2e5b74644a8998cdc37257176b93cb5f4b65ff28ebb02bab`
- 记录环境：`@local/dsh-desire` 0.1.0、DSH `0.3.0-rc.2`、Node.js `v22.19.0`（只用于离线运行）
- 适配器版本：`dsh-desire-t6-adapter/3`

原始 SQLite 快照留在本机私有目录，不进入 Git。仓库里的
[`fixtures/t6-phase2-sanitized.json`](fixtures/t6-phase2-sanitized.json) 只含不透明 ID、状态、
计数、时间、哈希和适配器派生字段，不含工作区路径、提示、推理、目标正文或验收摘要正文。

## 复现

```sh
# 不依赖原库或第三方包：用脱敏轨迹复现四格表
node contracts/desire-v1/dsh/replay.mjs \
  --trajectory contracts/desire-v1/dsh/fixtures/t6-phase2-sanitized.json \
  --format markdown

# 从本地冻结快照重算四格报告（数据库留给本机，不要提交）
node contracts/desire-v1/dsh/replay.mjs \
  --db <private-snapshot.db> --desire des_mxq4vmwk_41ab76 \
  --captured-at 2026-12-16T14:33:17Z \
  --dsh-plugin-version 0.1.0 --dsh-runtime-version 0.3.0-rc.2 \
  --format json

# 适配器与原有 v1 契约测试
node --test test/dsh-adapter.test.js test/dsh-contract.test.js
```

这次生成的读数与四格表在 [`t6-phase2-replay.md`](t6-phase2-replay.md) 和
[`t6-phase2-replay.json`](t6-phase2-replay.json)。

## DSH → v1 映射

| DSH 记录 | v1 投影 |
| --- | --- |
| `desires.id` | 每个 goal 流的 `workspaceId = desire:<id>`；`materialId` 也由它派生 |
| `goals.id`, `goals.seq` | 原样作为流 `goalId` 和 `version = goal-seq:<seq>`；`effect = dsh-goal-completion`，这是适配器派生值 |
| `goals.created_at` / `goals.completed_at` | `open.at` / 完结 `attempt.at`（UTC、毫秒精度） |
| 创建该 goal 的最近 cycle | `open.eventId = goals.id`；原始 trigger 保留在 `timeline.activationTrigger` 与 `cycleIndex` |
| `cycles.id`（`completed_at` 后的闭合周期） | 已结束尝试的 `eventId`，`seq=2`；`attempt.reason = unverified` |
| `goals.dsh_session_id` | `accountId = dsh-executor:<sha256("dsh-session:" + id) 前 16 位>`；这是会话账户散列，不是经认证的写入者 |
| `goals` 前一 seq | `parentGoalId`；仅表示阶段顺序，不证明存在已核验的 wake |

v1 的 `proposer` 和 `activator` 一律保留 `{kind:"unknown", id:null}`：快照没有 proposer 字段，
trigger 也只说明入口，不能认证提出者或授权者（模型工具、HTTP 也能触发）。根据 DSH 0.1.0
`lib/engine.js`，阶段 goal 由 Desire Brain 决策生成，这是适配器根据代码路径的推断，不是认证事实：
推断及依据单列在 `trajectory.inferences`（`field="proposer"`），原始 trigger 保留在
`timeline.activationTrigger` / `cycleIndex`，不写入 v1 actor。原始 desire 不是 v1 goal。

完结周期按 `cycles.decision = ACHIEVED`（不限定 trigger）或 `decision = PIVOT_GOAL` 且
`trigger = goal_complete` 识别，取 goal 完成时间之后最早且未被使用的周期。只有
“激活周期带存储的 dispatch prompt + goal 有 completed_at + 找到完结周期”时才写 `attempt`，所以这是
“有尝试但未验收”→ `attempted_unmet` / `unverified`。若只有完成标签而没有可对应的含 prompt 激活周期，
不补 attempt，证据保持 `null`，但该 goal 仍在缺独立 receipt 清单中；两类情况另列
`completedClaimsWithoutAttemptIds`。快照没有任何 `readVerified` 收据或 probe，适配器不补造：
`proofs = {}`、核验交付 0、核验 probe 0、offer 0。v1 会严格校验字段，所以原始 ID 也保留在
eventId / attemptRef 和脱敏轨迹中，没有给 v1 event 塞入额外字段。

`counts.promptPresentCycles` 的实际含义是“含存储 `dispatched_prompt` 的周期”。T6 中有 5 个，
与 `desires.total_dispatches = 5` 相符；但 prompt 落盘不等于逐次实际送达，源库没有逐次 delivery 结果。
**派发记录与实际执行证据分开**：`promptPresentCycles` 仅表示源库存有 prompt；
`executionEvidence.actualDelivery` 和 `executionEvidence.toolCalls` 都是 `null`（未知），
`verifiedReceipts` / `verifiedProbes` 都是 0。没有工具调用日志或独立收据，不把存储 prompt 当实际执行成功。

## 四格读数的含义

- **A（四态证据关、休眠关）**：观察到的原始路径。按 DSH 旧完成标签读，4 个 completed、1 个 active，
  5 个含 dispatch prompt 的激活周期。没有独立收据，不能把旧标签称为已核验有效交付。
- **B（证据开、休眠关）**：同一批 5 个周期机械送入原版 `DesireLedger`。4 个已结束且有存储 prompt 的
  completed 主张都变成 `attempted_unmet/unverified`；已核验交付仍为 0。没有独立 probe，不能证明
  目标实际未满足。
- **C（证据关、休眠开）**：反事实的 fail-closed 截断代理。goal1 的 legacy 完成标签之后没有独立 probe
  可核验后继机会，于是截断在 goal1；仅保留 1 个已记录的含 prompt 周期，后 4 个是“未发生的含 prompt 机会”。
  进入休眠的依据不是“已证明目标满足”。
- **D（证据开、休眠开）**：反事实的 fail-closed 截断代理。goal1 的 `attempted_unmet/unverified` 后没有
  收据或 probe，同上截断。进入休眠的依据是“已有未验收尝试 + 缺独立收据/探针”。

C/D 中后 4 个含 prompt 机会没有发生，因此不能计为重复派发，也不能把其后代 claimed 增量当作已核验
有效成果；是否本来会重复、会错过多少真实增量均为未知。A/B 也没有可见的同 target 重复记录
（每个 goal 只映射到一个含 prompt 周期；这是唯一 goal-seq target 造成的结构性 0，不能推广为语义重复为 0）；
这不是“重复提交为 0”的结论，因为此快照没有提交级事件。

## 未验证与限制

- DSH 快照没有独立的 receipt、probe、offer 或工具调用日志；无法用今天的库存替换历史证据。
- DSH 不记录结构化 `target`、经认证的 producer/writer、或提交事件；`target` 三元组由适配器派生，
  因而不能据此判定不同阶段是否语义重复。
- snapshot 没有 `cycle.goal_id` 外键；适配器按最近 UTC 时间顺序把 cycle 关联到 goal（本快照中
  5 个含 prompt 的周期与 5 个 goal 一一对齐），无法排除源库未来引入更复杂的关联。
- **仅支持 T6 这种形状**：一个 goal 恰好对应一个含 dispatch prompt 的激活周期。若轨迹里有同一 goal
  多轮 KEEP/ADJUST 派发等额外 prompt 周期，`replayConditions` 会抛出明确的
  “Unsupported DSH snapshot shape … one prompt-bearing activation cycle per goal”错误，不强行套用计数；
  这种轨迹需后续 cycle-level 适配器，本适配器未实现。`dispatched_prompt` 存在也不等于已证明实际 delivery。
- snapshot 没有 pause/withdraw/resume 记录；这不是它们没有发生的证据，反事实选择也不可从旧日志推断。
- C/D 是机械截断反事实，不是模型在新呈现下的选择结果；没有为此启动任何推理。

原有 `test/dsh-contract.test.js` 的 9 项测试覆盖并已通过：同文重放去重、冷启动回放、仅计一次
self credit、他人交付不计功、撤回终止、未知/越权 resume 被拒、budget 与 user 双重暂停及独立解除。
`test/dsh-adapter.test.js` 另加 6 项测试覆盖本适配器的 ID 保留、`unknown` proposer/activator、推断单列、
`unverified`/`null` 区分、缺 receipt 与缺 attempt 分开、`ACHIEVED` 非 goal_complete trigger 的完成识别、
多派发形状的明确拒绝和四格边界。合计 15 项离线测试通过。
