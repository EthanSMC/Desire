# Desire 下一轮执行说明

**研究端**负责冻结假设、分析历史记录、接收匿名结果并计算结论。**执行端**由 Ethan 指定的 Laptop DSH 负责测试、采样、用量核对和本地验收。仅在确认是该设备并有独立授权时开展正式试验。原机不提供密钥、模型代理或运行服务。没有计费授权就停在离线准备，回报缺口。

- [既有数据再分析](../../project/CONTINUATION.md)提出新问题，并记录 889 份部分返回的范围。
- [12 实验设计](../adaptation/PLAN.md)检验笔记是否改变故障下的自愿检查和有效换路。
- [06](../longitudinal/PLAN.md)、[06p](../longitudinal/FORECAST.md)、[06e](../receipts/PLAN.md)使用独立复验批次 06R。第 1 次旧数据和第 2 次部分数据均不复制。
- [11](../wake/PLAN.md)仍需能够验证真实来源的既有休眠状态。禁止伪造 147 份状态或为了获得它们重采 07、08。[11R](WAKE.md) 从独立的新材料建立真实性可核对的休眠队列，须单列，不能视为原来 147 份的后续。

## 1. 先在 Laptop 上进行离线验收

在干净检出目录，从仓库根目录操作。建议使用 Node 24.22.3 以上的 24.x 与 Python 3.11 以上，存储需要支持硬链接和目录同步。只运行以下两个测试文件不需要 npm 第三方依赖。测试使用合成数据和临时目录，不会发模型请求。

```sh
node --test test/adaptation.test.js test/replication.test.js
```

如果还要验收整个项目，再用 `npm ci --ignore-scripts` 与 `npm test`。分享测试对应的 Git 提交、Node/Python 版本、测试通过数和阻塞点，不发送机器标识、访问令牌、原始文本或未脱敏日志。

## 2. 封存独立批次

每种研究使用不同的批次名，选择将来整分钟的 UTC 起点。下面用变量表示，执行者在独立的 Laptop 会话内先给变量赋值。用量授权应在申请新批次之前明确。未到开场时间不能采集。

```sh
python3 -B experiments/replication/batch.py prepare "$ADAPT_TAG" 12 "$ADAPT_START_UTC"
python3 -B experiments/replication/batch.py status "$ADAPT_TAG"
python3 -B experiments/replication/batch.py prepare "$CLOCK_TAG" 06R "$CLOCK_START_UTC"
python3 -B experiments/replication/batch.py status "$CLOCK_TAG"
```

起点格式为 YYYY-MM-DDTHH:MM:00Z。启动器只复制研究代码白名单到 `runs/replication/<批次名>/`，创建 batch.json 与 seal.json。原仓库不修改。分别记录原始和副本文件哈希，副本中 06R 的日历和配套 Python 核验器同步调整。旧 API 客户端的默认密钥读取函数在副本中被完全替换。请在采样前发回批次名、提交、封存摘要、模型及 T0 和计划时刻。该摘要只能证明自己手里的版本是否一致，不能替代独立时间戳。

## 3. 仅限独立 Laptop 正式执行

正式命令需要执行侧设置 `DESIRE_EXECUTION_SITE=ethan-laptop`，由其自己的安全环境提供专用的 `DESIRE_LAPTOP_API_KEY`，并显式传入 `--authorized-laptop`。这些是防误操作措施，不能验证机器身份或授予费用权限。不得把密钥作为命令行参数、发到房间、从其他设备复制，或回退到仓库 .env.local。没有自己的授权凭据就报告阻塞。当前采集器仅支持 deepseek-flash。改用其他服务需另建协议和独立批次，不能混记为 Flash。

**实验 12** 在其 T0 到来后单独启动。首次打开 300 个工作台，之后每个可读笔记最多对应六个处理条件。无笔记者仅有两个现场条件。每条路径都允许自主追加工作。不要用请求数量代替有效样本量。

```sh
python3 -B experiments/replication/batch.py sample "$ADAPT_TAG" --authorized-laptop
python3 -B experiments/replication/batch.py audit "$ADAPT_TAG"
```

**06R** 在其 T0 启动种子采集。随后只在对应真实时段调用一次 visit，传入 1 到 6 的时段号。启动器不安装定时任务，也不自动开始下一次观察。不可用循环立即运行六次。

```sh
python3 -B experiments/replication/batch.py seed "$CLOCK_TAG" --authorized-laptop
python3 -B experiments/replication/batch.py visit "$CLOCK_TAG" "$VISIT_NUMBER" --authorized-laptop
```

| 时点 | 该命令执行的工作 |
| --- | --- |
| T0 | 全部开场，H/M/C 起点，06p 登记，06e 协议 |
| +1 / +8 / +20 小时 | 第 1 / 3 / 5 次。前两组运行器并行启动，第 3 与 5 次同时做收据对照。结束后封存下一份预测。 |
| +4 / +14 小时 | 第 2 / 4 次。评估事前预测并准备下一次收据对照。 |
| +22 小时 | 第 6 次。汇总并核实最终预测。 |

若一条路径仍在进行，不用人为时限截断它。若错过了前瞻窗口，保留原记录和偏离，不可修改时钟、删除锁就重跑或伪造时间。遇到临时网络中断，在原进程已停止且同一时段仍有效时才能重试原命令。运行器会核对已落盘回复。服务已计费、未及保存的返回仍可能重复计费。中断留下的锁需由执行侧先检查其进程与数据，禁止并发重入。

六个时段完成后运行以下离线核验命令。

```sh
python3 -B experiments/replication/batch.py audit "$CLOCK_TAG"
```

**11R 为独立的替代队列。** 没有获准移交的旧快照时，不得拼接旧批次。只有独立复验已获准时才单独使用下面的入口。seed 完成后执行端回传实际休眠数与最早复归时刻。等待至少 120 分钟，只在新材料实际到达时手动执行 wake，不能用时钟跳转。没有接受到任何真实预约时报告不可估计。

```sh
python3 -B experiments/replication/batch.py prepare "$WAKE_TAG" 11R "$WAKE_START_UTC"
python3 -B experiments/replication/batch.py seed "$WAKE_TAG" --authorized-laptop
python3 -B experiments/replication/batch.py status "$WAKE_TAG"
# 这里有真实的休眠间隔，下面的指令需等新事件到达。
python3 -B experiments/replication/batch.py wake "$WAKE_TAG" --authorized-laptop
python3 -B experiments/replication/batch.py audit "$WAKE_TAG"
```

## 4. 回传边界

只回传脱敏汇总。实验 12 核验后会另存不含标题、笔记和提示的 `runs/adaptation/anonymous.csv`，路径以批次根目录为准。按开场、写笔记与否、任务类别、H/K/Y、ok/fault 给出分母、首次检查、主动验证、基础交付、扩展验收、关闭、无效动作以及模型用量。11R 的核验表为 `runs/restart/anonymous.csv`，sharedWithR 为 1 的行不重复计费。06R 的批次内 `runs/longitudinal/summary.json` 和 `runs/receipts/analysis-5.json` 是汇总入口。按账户配对分析时需脱敏处理列，不发送真实身份和日志。上报实际起止、计费口径和清单摘要，明确已完成与部分样本。

各项实验互不依赖，不接受自己更改主终点、补选成功账户或按中期结果提前宣布通过。研究端将从上下文、证据和结果变化三个层面解释差异。所有资料只涉及 Agent 行为。
