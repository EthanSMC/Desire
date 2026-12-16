# P0 核对回执 · Desire × DSH v1

## 1. 版本与离线验收

- 基线：`codex/desire-agent-research` @ `2a0a7da1f8e5684efa33229747bb2bbc5cb7b9cc`
- 环境：Node.js `v22.19.0`、`@local/dsh-desire` `0.1.0`、DSH `0.3.0-rc.2`；适配器 `dsh-desire-t6-adapter/3`
- `node contracts/desire-v1/example.mjs`：退出码 0，六步与 `example.json.expected` 完全一致：

| seq | evidence | phase | offer | selfCredit |
| ---: | --- | --- | --- | ---: |
| 1 | `null` | `ready` | `null` | 0 |
| 2 | `attempted_unmet` | `dormant` | `null` | 0 |
| 3 | `attempted_unmet` | `dormant` | `offer_resume` | 0 |
| 4 | `satisfied_other` | `dormant` | `null` | 0 |
| 5 | `satisfied_other` | `dormant` | `null` | 0 |
| 6 | `satisfied_other` | `dormant` | `offer_new` | 0 |

- `node --test test/dsh-contract.test.js`：**9 tests / 9 pass / 0 fail**。
- 新增 `node --test test/dsh-adapter.test.js test/dsh-contract.test.js`：**15 tests / 15 pass / 0 fail**
  （原 v1 契约 9 项 + 本适配器 6 项）。
- 未运行 `npm test` 的完整宿主测试（该克隆未安装项目依赖）；以上三条离线命令不依赖依赖安装。

结论：**v1 字段对本机只读适配无阻塞性不兼容，不需要修改参考实现。** 具体取值仍需区分
“来源有记录”“适配器派生”和“未知”，不能把缺字段填成成功。

## 2. 字段核对与拟议映射

1. **v1 假设每条流一个固定目标，DSH 的每个阶段 goal 是新方向。** 本次实现“一 goal 一 stream”，
   原 `goal.id` 作 `open.eventId`，原完结 `cycle.id` 作 `attempt.eventId`，前一 goal 填
   `parentGoalId`。没有为后续 goal 伪造 `wake`/`offer_new`。
2. **四态证据开时，有记录且含 prompt 的尝试但无独立收据的 completed 记 `attempted_unmet/unverified`**；
   只有完成标签、没有对应含 prompt 激活周期的本应保持 `null`。不把 `outcomeSummary`、任务 `evidence`
   或一句 `ACHIEVED` 转成 receipt。`selfCredit` 全为 0；核验有效交付为 0，但这不等于已证明目标未满足。
3. **proposer 与 activator 均保留 unknown**：`v1` 两个 actor 都写 `{kind:"unknown", id:null}`。
   快照没有 proposer 列；DSH 的 trigger（`inject` / `user_feedback` / `goal_complete`）只说明入口，
   不能认证是谁提出或授权（例如 `desire_inject` 是模型可调用工具，HTTP/命令也能进入）。
   根据 DSH 0.1.0 `lib/engine.js` 的代码路径可推断阶段 goal 由 Desire Brain 决策生成，但这是适配器
   推断，不是认证事实；该推断及依据单列在 `trajectory.inferences`（`field="proposer"`），
   原始 trigger 另存 `timeline.activationTrigger` / `cycleIndex`，均不写入 v1 actor。原始 desire 不是 v1 goal。
4. **accountId** 用 DSH session id 加域分隔后做 SHA-256 截断，作为稳定会话账户；源库没有经认证的
   actual writer/producer。故本快照不能验证实际写入者，也不能以 git commit author 代替它。
5. **target 三元组是适配器派生值**（`materialId=desire:<id>`、`version=goal-seq:<n>`、
   `effect=dsh-goal-completion`）；DSH 库没有结构化的 material/version/effect。因此不能靠
   target 相等判定跨阶段语义重复。
6. **v1 的 pause/resume/withdraw 和多暂停在本次快照无对应记录**；缺字段保持未知，不推断“没发生”。
   v1 `wake` 所需的 `afterSeq` 与独立 probe 也不存在于 DSH 快照；不能补造。
7. v1 的 validator 拒绝额外字段（正确行为）；本适配器不改契约，只在导出轨迹侧保留脱敏来源索引。
8. **派发记录与实际执行/交付证据分开**：`counts.promptPresentCycles=5` 仅由存储的 `dispatched_prompt`
   非空得出，与 `recordedTotalDispatches=5` 相符；`executionEvidence.actualDelivery=null`、
   `toolCalls=null`，核验收据与 probe 均 0。没有逐工具调用或交付收据，不能把存储 prompt 当实际执行成功。

## 3. T6 冻结快照：缺失字段与受影响对象数

快照冻结于 `2026-12-16T14:33:17Z`（原库 SHA-256
`baf0af09cb885f8a2e5b74644a8998cdc37257176b93cb5f4b65ff28ebb02bab`；本机私有文件，
不提交）。该 desire 当时仍有 active goal，所以这是**带时间戳的横截面**，不是运行结束的完整观测。

观测到：5 goals（4 completed、1 active）、6 cycles（其中 5 个带 dispatched prompt）、
21 tasks（14 completed、3 cancelled、4 pending）；decision 计数：PLAN_INITIAL 1、PIVOT_GOAL 4、
ACHIEVED 1。完整导出与四格表见 `fixtures/t6-phase2-sanitized.json`、`t6-phase2-replay.md`。

| 缺失字段/证据 | 原快照里有什么 | 受影响目标数 | 适配器如何处理 |
| --- | --- | ---: | --- |
| 独立验收 receipt / `readVerified` | 只有 completion 标签、outcome/evidence 文本和 git 提交；无 receipt 对象 | 4 个 completed goal（seq 1–4） | 有记录且含 prompt → `attempted_unmet/unverified`；0 核验交付、0 selfCredit |
| 独立 `probe` / `checkRef` | 只有 cycle 的 trigger/decision；无 writable/missing/afterSeq | 4 个后继 transition（进入 seq 2–5） | 不生成 wake/offer；C/D fail-closed 截断于 seq 1，依据单列 |
| 经认证的 producer/writer id | 只有 DSH session id 与 cycle 决策；没有独立签名写入者 | 5 个 goal | accountId 为会话散列；actual writer 标未知 |
| 结构化 target/material/version/effect | 无这三列；阶段标题/摘要不能替代 target | 5 个 goal | 用 `desire:<id> / goal-seq:<n> / dsh-goal-completion` 派生；不据此判跨阶段重复 |
| 提交级事件与工具调用日志 | `cycles` 有 duration/token 数；没有逐工具调用或 submit 事件 | 5 个含 prompt 周期；提交级统计未知 | 只报含 prompt 的周期数；不报“节省的调用数”，不把派发重复叫重复提交 |
| pause / withdraw / resume | 快照 schema 中无相应行 | 无法计数（未知） | 不虚构这些事件；四态中的 withdrawn 在 T6 表内为 0 记录，非“确定未发生” |

逐 goal 的证据读数（同一批事件，原版 v1 `DesireLedger` 重放）：

| goal seq | goal id | 原 DSH 标签 | 有记录且含 prompt？ | v1 evidence / phase |
| ---: | --- | --- | --- | --- |
| 1 | `gol_mxq4w48l_8f85e6` | completed | 是（`cyc_mxq6c623_288cfb` 完结） | `attempted_unmet` / `dormant` |
| 2 | `gol_mxq6c60w_562d86` | completed | 是（`cyc_mxq7ccm5_0b6d70` 完结） | `attempted_unmet` / `dormant` |
| 3 | `gol_mxq7e767_b854b5` | completed | 是（`cyc_mxq82gdc_87148c` 完结） | `attempted_unmet` / `dormant` |
| 4 | `gol_mxq82gbb_0f063c` | completed | 是（`cyc_mxq8aia6_8372a3` 完结） | `attempted_unmet` / `dormant` |
| 5 | `gol_mxq8ai7t_c119ee` | active | 否（本快照未见结束尝试） | `null` / `ready` |

### 四个问题的直接回答

- **重复派发**：A/B 的 5 个含 prompt 周期分别对应 5 个不同 goal id，同 target 重复记录为 **0**。
  因而本 T6 快照不能支持“核验后休眠减少了重复派发”；它没有省下任何可证明的重复派发。
  真实提交是否重复未知（快照没有提交级事件）。
- **有效交付**：经 v1 独立核验的有效交付为 **0**；4 个 legacy completed 只是未核验的完成主张，
  不能直接当有效交付。它们实际上是否达到验收标准：**未知**。
- **误关的未结目标**：**0 个可证实的误关**。缺少 probe 不能证明目标未满足，所以不能把 4 个
  `attempted_unmet` 写成“已证实未完成”。能证实的是 4 个 closed claim 缺独立收据。
- **休眠暂停会错过什么**：C/D 都只在 goal seq1 后保留 1 个含 prompt 周期，后 4 个原轨迹机会
  未发生。原轨迹在这些机会里有 3 个 legacy completed 主张和 1 个 active（当时），但均无独立
  收据，故“真实增量”为 **未知**；Ethan 确认这些未发生的派发不能计为重复，也不能计为有效交付。

### 按 HANDOFF 必列指标的逐格读数

四个条件使用同一冻结快照的 **5 个 goal 记录（4 completed + 1 active）**作分母。`dispatched_prompt`
存在只说明记录了待派发提示，不能独立证明实际 delivery；T6 的 5 个含 prompt 周期与
`desires.total_dispatches=5` 相符，但逐次交付结果在源库未知。

| HANDOFF 要求的读数 | A: 证据关·休眠关 | B: 证据开·休眠关 | C: 证据关·休眠开（反事实代理） | D: 证据开·休眠开（反事实代理） |
| --- | --- | --- | --- | --- |
| 同一批任务分母（冻结 goal 记录） | 5 | 5 | 5 | 5 |
| 独立收据缺失率（4 个 legacy completed claims） | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% |
| 独立 probe 缺失率（4 个后继 transition） | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% |
| 含 dispatch prompt 周期（观察/保留） | 5 | 5 | 1 | 1 |
| v1 已核验有效交付（去重前 → 去重后） | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| 原目标恢复（offer_resume / 已核验恢复） | 不适用；0 | 不适用；0 | 不适用；0 | 不适用；0 |
| 同 target 重复派发（可见；结构性 0） | 0 | 0 | 0 | 0 |
| 真实重复提交 | 未知 | 未知 | 未知 | 未知 |
| 首次休眠位置 | 无 | 无 | goal seq 1 | goal seq 1 |
| 少执行的含 prompt 周期 / 未发生的派发机会 | 0 / 0 | 0 / 0 | 4 / 4 | 4 / 4 |
| 避免的工具调用数 | 未知（无调用日志） | 未知（无调用日志） | 未知（无调用日志） | 未知（无调用日志） |
| 截断后损失的真实后续有效增量 | 不适用 | 不适用 | 未知 | 未知 |

同 target 重复派发为 0 是**结构性**结果：适配器给每个 goal 唯一 `goal-seq` 的 target，所以看不到
同 target 再派发，不能把它当作语义重复或“休眠省下重复”的证据。重复提交级信息、工具调用数、
以及被截断后的真实增量均不在快照中，不能用旧完成标签事后补数。C/D 只是明确标注的 fail-closed
机械截断代理，不是模型在新呈现下作选择的实测，也不是 HANDOFF 的完整核验后休眠实现。

**一个正例（v1 已通过）**：`example.json` 第 4 步读回另一账户的真实收据 → `satisfied_other`、
`selfCredit=0`；第 5 步原版本再次来信号不产生新 offer；第 6 步新版本经 probe 后才给一次
`offer_new`。去重与“不把他人成果计给自己”都按预期。

**一个反例（T6 对“标签≠收据”的警示）**：goal seq2 的原周期 `cyc_mxq7ccm5_0b6d70` 判了
`ACHIEVED`，任务 evidence 也写了测试通过数；但快照没有 `readVerified` receipt 对象。
证据开时它只能记 `attempted_unmet/unverified`、0 核验交付，不能因为一句 `ACHIEVED`、摘要或
提交存在就补出收据。另一面，若因此把休眠当作无代价优化也不成立：C/D 会截断后 4 次机会，
所以“节省”与“损失”都要按未知列，不能靠愿望填数。

Ethan 已确认研究侧目前没有可确认的 T6 独立收据或探测清单；因此上表是可复核的机械读数，
**不能**据此声称四个 completed 都实际未完成，也不能推算 C/D 会错过的“真实增量”。

## 4. 研究续接：06 / 06p / 06e / 11 的资料清单

核对依据：`contracts/desire-v1/HANDOFF.md`、各研究 `PLAN.md`/`COMPACT.md`/`FORECAST.md` 与
公共分支文件清单。当前公共分支只有代码、方案文档和 `output/pdf`，**没有 `runs/` 的原始逐请求
记录**；以下不把方案、聚合值或部分返回当完整观测。

| 研究/批次 | 已有记录 | 缺失的脱敏资料/字段 | 受影响单位 |
| --- | --- | --- | ---: |
| 06 第 1 次访问 | 记录为 300 个工作台完整 | 公共分支无原始逐请求记录，无法独立重算：请求 ID、分支、状态摘要、实际时间、完整标记与逐账户结果 | 300 工作台 |
| 06 第 2 次 H/M | 原始历史+数值索引合计 576 份部分返回 | 完整/部分标志、逐请求 ID、分支、状态摘要、实际时间；各条件缺哪些账户、哪些已完成 | 300 工作台 |
| 06c 第 2 次 C（紧凑视图） | 202 份部分返回 | 同上；与 H/M 的同账户配对 | 同一组 300 工作台 |
| 06p 预测评分 | 预测据交接说明已封存 | 封存预测原件/哈希/写入时间未随公共分支提供；第 2、4、6 次完整结果缺，无法给最终分数 | 300 工作台 |
| 06e 收据呈现 | 方案已封存，原定第 3、5 次作对照 | 需前序完整 H 存档；B/C0/E 分支未执行，无新观测；不能用其他状态替代 | 原计划 300 工作台，第 3/5 次 |
| 11 休眠后唤醒 | 147 份休眠快照，123 份可读笔记；新材料后 111 份部分返回 | 逐账户 N/R/K 分配、123 份笔记的脱敏索引与 24 份无笔记的共享 R/K 记录、完整/部分标志、逐请求 ID/实际时间/状态；不能把部分返回当复归率 | 147 账户 |

**批次核对**：第 2 次 576（H/M）+ 202（C）+ 实验 11 的 111 = **889 份部分返回**；交接说明
这些均未计入完成统计，第 2 次与 11 启动比原计划晚约 23 分钟，随后按要求停止。不能事后补造原定
时段、不能把缺回复当主动离开，也不能在不完整样本上给出 06p/06e/11 的最终增益或复归率。

### 建议由原工作台补交的最小脱敏材料（按优先顺序）

1. 06 第 2 次、06c 的 **逐请求**脱敏清单：`requestId`、组别（H/M/C 或 06c）、
   `complete|partial`、状态摘要类别、实际 UTC 起止时间、稳定配对账户编号、有效交付/重复/失败/撤回标记。
   不要发送密钥、原始对话或未脱敏原始日志正文。
2. 06p：封存预测文件摘要、写入时间、源记录哈希，以及第 2/4/6 次完整后的标签以做最终评分；
   在此之前只列“不可评分”。
3. 06e：完整 H 存档是否存在及哈希；若不存在，明确三/五时段均不能执行。
4. 11：147 份逐账户 N/R/K 组别、是否有可读笔记、`complete|partial`、实际开放/返回时间与逐账户结果；
   123 份有笔记与 24 份无笔记（R/K 共用）分别列出，避免重复计权。
5. T6：如后续有独立 receipt/probe 清单，请给脱敏对象与对应 goal/transition id；当前全部按未知列。
