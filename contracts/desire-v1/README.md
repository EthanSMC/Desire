# Desire 与 DSH 交接接口 v1

[类型定义](contract.d.mts) · [离线参考实现](contract.mjs) · [六步输入与预期输出](example.json) · [契约测试](../../test/dsh-contract.test.js) · [研究交接清单](HANDOFF.md)

**这份接口只回答当前证据允许提供什么选择。** 模型决定是否采纳，宿主负责权限、预算和实际派发。参考实现不访问网络、模型、文件或 DSH 任务板。它与已封存的实验执行器分开，接收方可以先从日志做只读适配。

## 直接运行

在仓库根目录用 Node.js 运行以下两条命令，均不需要密钥或安装依赖。

```sh
node contracts/desire-v1/example.mjs
node --test test/dsh-contract.test.js
```

例子里，工作台 A 在服务离线时尝试建立索引。服务恢复后它有一次重试机会。工作台 B 随后交付了同一结果，此时即使再次收到恢复事件，也不应再做一遍。真正的新版本到来时，可以选择是否另立项目。

| 顺序 | 事件 | 证据 | 返回的选择 |
| ---: | --- | --- | --- |
| 1 | 建立目标 | 尚无证据 | 无 |
| 2 | 离线，未写入 | attempted_unmet | 无 |
| 3 | 实测服务可用，仍缺原结果 | attempted_unmet | offer_resume |
| 4 | 已读回 B 的有效收据 | satisfied_other | 无，不给 A 计功 |
| 5 | 原版本再次发出恢复信号 | satisfied_other | 无 |
| 6 | 新版本确有空缺 | satisfied_other | offer_new，旧目标保持关闭 |

## 一条事件流对应一个目标

每条事件都是平铺的 JSON，公共字段为 `v: 1`、`workspaceId`、`accountId`、`goalId`、`eventId`、`seq`、`at`、`type`。示例把前三个 ID 和版本放在公共 `scope` 下，读取时先将它合并进每条事件。所有 ID 和引用都使用非空字符串，使用稳定的脱敏标识，不放邀请、访问密钥、原始提示或模型推理正文。

- 流的主键为 `(workspaceId, accountId, goalId)`。accountId 是要统计贡献的执行账户。宿主从已认证记录提取身份和控制事件，参考实现只校验其结构。每条流从 seq 1 开始连续递增。at 是 UTC 毫秒时间，如 `2026-12-16T01:20:00.000Z`。按 seq 回放，时间只用于审计。
- 结果键为 `target = {materialId, version, effect}`，三个值都用字符串。例子里是资料 index 的版本 1 具有 readable 能力。按钮名、工具名或任务标题不能作为结果键。换工具仍可能追求同一目标。
- 每条事件须有不可变 eventId。同一条原文重投时，返回当前快照、`applied=false`、零计功、无新选择。相同 ID 不同内容、错流、跳号、非法身份字段、无法验证的凭证会被拒绝，状态不前移。缺少权威信息的原始日志保留在适配层的待核对队列。

| type | 附加字段 | 语义 |
| --- | --- | --- |
| open | target, proposer, activator, parentGoalId | 记录已成立的目标。根目标的 parentGoalId 为 null。 |
| attempt | reason, attemptRef | 一次已结束但没有产生有效交付的尝试。reason 为 offline、preview、parked、failed 或 unverified。 |
| receipt | receiptRef | 读取独立验收的凭据，按贡献账户判定谁交付。 |
| withdraw | withdrawalRef | 主动撤回，保留撤回依据。后续唤醒不能恢复这个 goalId。 |
| pause | reason | user 或 budget。暂停事件自身的 eventId 就是暂停编号，同一目标可同时有多项暂停。 |
| resume | pauseEventId, approvalRef | 由宿主核验授权，只解除指定的那一项暂停，不产生派发。 |
| wake | trigger, by, target, checkRef | 由真实事件引入可验证的机会。保留此次事件来源，不覆盖最初启动者。 |

## 四态证据和归属

| snapshot.evidence | 依据 | 对执行侧的含义 |
| --- | --- | --- |
| attempted_unmet | 有尝试证据，尚无有效收据 | 保留原结果，等当前环境发生变化再检查 |
| delivered_self | 读回同一结果，producerId 等于执行账户 | 本流首次结算返回 selfCredit=1，重复为 0 |
| satisfied_other | 读回同一结果，由别的账户交付 | 关闭旧目标，selfCredit=0 |
| withdrawn | 真实撤回记录 | 关闭意图，即使服务恢复也不会复活 |

初始值 null 表示没有上述证据。提案、直接离开、工具健康检查和不确定的旧日志都不能冒充一种交付。保留最后的 attemptRef 和原因，收据不会抹掉先前的失败。已有有效收据时迟到的失败或撤回不推翻结算，冲突收据需要单独对账。撤回之后迟到的结果只保留在原始事件流，不能重开本目标。

`proposer` 表示最初提出者，`activator` 表示让本次目标生效者，`wake.by` 表示这次机会的触发者。都使用 `{kind, id}`。提出者可以是 user、brain 或 executor。启动者和唤醒来源还可以是 scheduler 或 event。无法确认时用 `{"kind":"unknown","id":null}`。例如规划器提出、调度器启动、执行器交付，这三个身份分别保留。传输层即便采用 user 消息格式，也不得据此认定为用户提案或用户授权。切换具体目标时另开 goalId，parentGoalId 指回原目标，不追溯改写旧记录。

## 宿主边界与休眠唤醒

`new DesireLedger({readVerified, approveResume})` 每个目标只创建一份。调用 `apply(event)` 返回 `{applied, reason, selfCredit, offer, snapshot}`。无效输入抛错，错误须由适配器单独记录。读取快照用 `snapshot()`。回放时使用对应事件当时的已验证证据，不能用今天的库存替换历史。异步系统可先执行读回，再把结果放入本次事务的只读映射。

1. **独立读回。** `readVerified(receiptRef)` 返回 `{kind:"receipt", workspaceId, target, producerId, receiptId}`。宿主先校验工件内容、材料版本、增量和写入者。模型自报、只有哈希没有可验收对象、仅私有预览均不足以结算。跨目标全局计功以工作区和 receiptId 去重。
2. **核验当前条件。** `readVerified(checkRef)` 返回 `{kind:"probe", workspaceId, accountId, goalId, target, afterSeq, writable, missing}`。afterSeq 必须与本次事件之前的流头一致。检查只读或用隔离副本。只有 writable、missing 都为 true 才有选择机会。如果已有成果，先取得真实收据再发 receipt。探测本身不能发奖。
3. **休眠。** 无证据时为 ready。尝试未成或已经结算时为 dormant，等待新事实。撤回为 closed。用户或预算暂停时为 paused，用 holds 数组保留每个阻断原因。只有可信宿主的 `approveResume(event, hold)` 明确返回 true 才能解除一项；默认拒绝。任何一个暂停仍在时都不得唤醒。暂停中允许读到真实外部收据，原有暂停不被清除。
4. **只给选择。** service_restored 或 evidence_changed 在同一未结目标上返回 offer_resume。new_material 仅在旧目标已结算、材料或版本不同且确有可做事项时返回 offer_new。不同效果不能偷换为原目标的重试。新项目需要另行确认登记。offer 不改变原目标证据，调用者可以选择不做。空轮询、时钟经过、额度恢复本身都不是可执行任务。
5. **幂等。** 同一尝试只给一次恢复机会，同一已结目标对同一新材料结果只给一次新机会。新的真实失败要有新的 attempt。状态与 offerId 一起持久化，宿主用唯一约束和事务写入待派发队列，派发前再次确认流头、有效收据、暂停状态及执行权限。没有通过就撤销过期的待派发项。同一 offerId 重试不能新建第二个任务。原始日志回放只算历史结果，不得把旧 offer 再次送进执行器。

参考实现用内存保存单条流的事件和去重索引，重启后用原事件和原证据重建。它不保证跨进程互斥，也不提供外部操作的恰好一次交付。DSH 的真实授权、任务表和崩溃恢复仍由执行端负责。

## Desire 到 DSH 的映射

| 当前工作台信号 | v1 处理 |
| --- | --- |
| `status=offline/preview/parked` | 写入 attempt 和真实原因，保留先前的目标与工具记录 |
| `status=committed`、`changed=true` | 有独立收据再写 receipt。无法确认写入者时标记待核对 |
| `outside`、`already` 或已有覆盖 | 读取原凭证和真正的 producerId。即使当前重复提交，也不增加计功 |
| `withdrawn` | 写入 withdraw。普通 leave、未启动或 API 中断不能当作撤回 |
| `checked`、`chain-wake` | 核实目标是否已满足；新材料到达时只送一次选择机会 |
| 预算耗尽、用户暂停 | 分别记录 pause。不能记成目标已经达成或模型主动放弃 |

[原始证据](../../src/continuity/receipts.js) · [收据检查](../../src/renewal/demand.js) · [工作流](../../src/renewal/stream.js) · [已有的 SQLite 事务](../../src/continuity/runtime.js)
