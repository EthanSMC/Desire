# Desire 实验索引

[项目首页](README.md) · [理论假设](THESIS.md) · [研究设计](../research/DESIGN.md) · [结果与局限](../research/RESULTS.md) · [本机讨论摘录](local/conversation.md)

2026-12-16 · 研究对象为模拟工作台中的 Agent。除第一轮使用本地 Llama 3.1 外，其余实验使用 DeepSeek Flash。所有计数都来自保存的记录。一次模型返回、一个场景、一对任务代表不同的统计单位。

当前追加的实验与持久工作台见[研究进度](ACTIVE.md)。下文保留前几轮的样本与当时的判断。

## 先看问题，再找证据

| 问题 | 最有用的对照 | 这批数据怎么说 |
| --- | --- | --- |
| 能认出自己提出的问题，就更愿意做吗？ | 同一题交换署名 | 认对来源和继续行动可以分开。留白用词也会大幅改变提问率。 |
| 被指派喜欢的工作，成绩更好吗？ | 保留或移除选择记录 | 扣除空白会话差异后，首选方向仅多 0.06 个百分点。 |
| 遇到障碍后，会不会更愿意亲自做完？ | 同一选择记录下分派首选和另一项 | 格式恢复后为 286/300 和 279/300。整体区间跨零，只换主题的子组值得复验。 |
| 只改 Agent 存下来的状态，下一步会变吗？ | 交换归档收据，另设隐藏状态对照 | 草稿方向的净分数变化为 +0.194，95% 区间为 +0.132 至 +0.257。 |
| 看到不同经历，会自发提出不同项目吗？ | 发现、帮助、空档案及账户归属 | 以同伴事项立项的次数分别为 14、91、31，每组 300 次。档案由程序生成。 |
| 同一提案，决定权会影响坚持吗？ | 自己决定和外部采纳 | 首次遇阻后继续的都是 203/264。格式恢复后为 253/264 和 257/264。没有证实自定更强，也没有证实等效。 |
| 相同积分下，能产生影响会改变立项率吗？ | 私人预览与共享写入 | 45/300 与 159/300。这里改的是规则说明，尚未验证亲身体验产生的学习。 |

## 跟着一个编号找到原始回答

**候选 69 是入选后的第 41 对。** 在项目根目录运行 `npm run state:example -- 69`，可直接看到两份文件的状态、六次选择和真实写回的两条复核说明。

1. 在[筛选表](../runs/fit-300/screening.csv)按“候选号”查 69。换序前后都选了候鸟监测。两次回答在[首批项目名记录](../runs/fit-named/answers.jsonl)，键为 `68/pick/0` 和 `68/pick/1`。
2. 在[答题表](../runs/fit-300/pairs.csv)按“候选号”查 69，序号是 41。候鸟监测首次答对 0 行，教育软件答对 4 行。这里每个项目各有六行题。
3. 在[调查表](../runs/drive/resolved-paths.csv)按“原候选编号”查 69，或在[交互回放](local/drive.html)查看第 41 对。两边都遇阻、恢复、复测并提交。[逐步回答](../runs/drive/actions.jsonl)的键以 `68/chosen/` 和 `68/other/` 开头。
4. 在[状态表](../runs/state/review.csv)按“候选编号”查 69。第一份是教育软件 N1137，第二份是候鸟监测 N1138。只有一份可见草稿时，模型两次都复核了草稿。隐藏状态、两份都是草稿、两份都已归档时均离开。
5. 在[状态原始回答](../runs/state/responses.jsonl)查 `68/viewDF` 和 `68/viewFD`，在[状态汇总](../runs/state/study.json)查 `id = 68`。分支的 `prior` 和 `next` 分别指向[事件目录](../runs/state/objects/)里的同名 JSON。可对照写回前后的事件。

CSV 的候选号从 1 开始，JSON 中的实验 ID 从 0 开始。调查回放用入选后的配对顺序，文件在状态表中的位置还会变化。**不要靠行号或“第一份”拼接数据。** 上面的数字只说明怎样复查一个例子。

## 两条数据线

### 从题目到报告，再到状态

| 轮次 | 怎么做的 | 记录与结果 | 离线命令 |
| --- | --- | --- | --- |
| 01　Llama 来源判断 | [单题](../src/probe.js) · [提示变化](../experiments/contrast.js) · [双题换位](../experiments/roles.js) | [452 条回答](../experiments/data/pilot.json) · [逐项分数](../experiments/data/scores.json) · [插件与训练判断](../FINDINGS.md) | `npm run replay` |
| 02　Flash 提问和留白 | [实验条件](../experiments/flash-study.js) · [请求与回放](../experiments/flash-run.js) | [690 条回答](../runs/flash-pilot/replies.jsonl) · [评分](../runs/flash-pilot/study.json) · [结果](../FLASH.md) | `npm run flash:replay` |
| 03　偏好与表现 | [分阶段计划](../experiments/fit/PLAN.md) · [换序筛选](../experiments/fit/scale.js) · [计分](../experiments/fit/statistics.js) | [494 对候选](../runs/fit-300/screening.csv) · [300 对入选](../runs/fit-300/pairs.csv) · [统计](../runs/fit-300/summary.json) · [结果](../FIT.md) | `npm run fit:replay`，再运行 `npm run fit:replay:300` |
| 04　持续调查 | [实验约定](../experiments/drive/PLAN.md) · [逐步行动](../experiments/drive/episode.js) · [环境反馈](../experiments/drive/lab.js) | [首轮 600 场](../runs/drive/paths.csv) · [补充回执](../runs/drive/recovery.jsonl) · [恢复后路径](../runs/drive/resolved-paths.csv) · [结果](../DRIVE.md) | `npm run drive:replay`，再运行 `npm run drive:recovery:replay` |
| 05　状态与位置 | [协议](../experiments/state/PROTOCOL.md) · [读写逻辑](../experiments/state/agent.js) · [位置反转](../experiments/state/ORDER.md) | [265 个工作台](../runs/state/review.csv) · [写回检查](../runs/state/audit.json) · [反序原始回答](../runs/state/order.jsonl) · [反序汇总](../runs/state/order.json) | `npm run state:replay` |

- 两个早期来源实验测量提问和选择。Flash 的 `PASS` 与 `BLANK` 对应 3/48 与 33/48 次提问，同一批 12 个场景多次使用。
- 答题版共用[项目名首批](../runs/fit-named/answers.jsonl)的 799 条、[单行首批](../runs/fit-single/answers.jsonl)的 348 条、[扩样](../runs/fit-300/answers.jsonl)的 2,798 条，共 3,945 条。扩样保留首批 87 对，再增加 213 对。另有[字母版试跑](../runs/fit/)的 1,150 条，不并入主结果。
- 调查复用答题版的选择，计 6,240 次正式返回。19 场格式中断后，单独补采 145 次。主结果与补充结果分别保留。[只换主题的 192 对](../runs/drive/resolved-summary.json)完成率差为 +5.73 个百分点，全部 300 对差为 +2.33 个百分点，95% 区间为 −1.67 至 +6.33。追加核查种类和推理用量均未显示稳定提升。
- 状态实验只选两边都交付的 265 对。每对 6 次访问，共 1,590 次，其中 518 次写回复核记录。另做 795 次位置反转，仍是同一批工作台。状态交换分数反映选择方向，不能写成完成率增幅。

### 从模拟经历到立项，再到持续行动

这组是独立编排的 300 个场景，来自 20 个主题和 15 类记录。编号与上一条数据线无对应关系。[协议](../experiments/memory/PROTOCOL.md) · [档案与规则](../experiments/memory/world.js) · [立项和行动](../experiments/memory/trials.js) · [统计方法](../experiments/memory/analysis.js)

| 要找的记录 | 在表里怎样查 | 解释时要注意什么 |
| --- | --- | --- |
| [首次登记](../runs/memory/registrations.csv) | 阶段“初次”，A 为发现，B 为帮助，C 为空 | 可选研究变化、同伴事项、自建或离开。格式无效单列。 |
| [交换与归属](../runs/memory/registrations.csv) | 阶段“交换”，AB 表示原 A 换为 B。阶段“归属安慰剂”表示相同旧档案标为无关账户 | 交换后只看立项。第二次访问的姓名有重合，参见[姓名检查](../runs/memory/mentions.json)。 |
| [相同项目的三条路径](../runs/memory/pursuit.csv) | 按“场景”匹配三行。self 自己决定、adopt 外部采纳、assign 直接指派 | 264 个场景产生可用提案，每个场景取一份，共 792 条路径。另有 36 个场景保留在立项分母中。 |
| [行动后果与积分](../runs/memory/registrations.csv) | 阶段“回报”，fixed 私人预览、equal 共享写入、earned 共享写入且提交另加 2 分 | 三组立项率依次为 15%、53%、63%。这里只测立项，没有追踪实际完成。 |

登记表合计 3,900 行，每个场景含初次 3 条、交换 5 条、归属 2 条、回报 3 条。主实验有 [7,305 次返回](../runs/memory/responses.jsonl)。[技术中断处理](../experiments/memory/RECOVERY.md)对 127 条路径另保存了 [606 次返回](../runs/memory/repair.jsonl)。用 `npm run memory:replay` 复算[统计结果](../runs/memory/analysis.json)。原始结果和补充格式回执后的结果均保留。

## 复核和继续工作

- **核对整个本地项目**，在根目录运行 `npm run project:verify`。[核验程序](verify.py)在临时副本中执行回放，复核数据表之间的对应关系、交互回放中的 300 对数据、报告资料链接和复算包校验值。缺少数据时会指出缺项。单独运行上面的各轮命令可能重新导出相应统计表。
- **单独复算最近的状态与记忆研究**，在本机项目或解压后的[复算包](../runs/Desire-replication.zip)根目录运行 `python3 research/reproduce.py`。它按[状态清单](../runs/state/manifest.json)和[记忆清单](../runs/memory/manifest.json)回放，并用[状态复核](../research/state_verify.py)和[记忆复核](../research/memory_verify.py)独立检查。这里的 10,296 次返回只含 1,590 + 795 + 7,305 + 606。压缩包没有早期各轮完整的请求记录。
- **看研究结论和样本量**，从[十页报告](../output/pdf/Desire-Study-ZH.pdf)、[分析计划](../research/ANALYSIS.md)、[样本量表](../experiments/memory/power.json)开始。样本量规划用 `npm run study:power` 复算。重放同一批回答只能查错，外推仍需要独立新样本。
- **看插件实现**，从[命令注册](../src/index.js)、[调查入口](../src/investigate.js)、[模型调用](../experiments/flash-api.js)和[测试](../test/)开始。`npm test` 跑本地测试。安装步骤和会发出真实请求的命令见[使用说明](../README.md)。
- **历史边界**，早期短题曾设输出上限。长调查的[输出受限试跑](../runs/drive-pilot-1024/)和[十次行动试跑](../runs/drive-pilot-ten-actions/)均已隔离。正式持续调查和后续追踪未设置客户端步数、输出、时间或费用上限，保留主动退出与用户取消。服务端仍有自身限制。
- **接着做什么**，先检验 Agent 亲自行动后产生的结果能否预测它在陌生工作台的选择。将及时退出、换工具、提前满足和无提醒返回分开观测。详见[下一步设计](../research/DESIGN.md)和[机制假设](THESIS.md)。这些检验尚未完成。

在 macOS 上重建[三页导览](../output/pdf/Desire-Guide-ZH.pdf)，可用安装了 ReportLab 的 Python 运行 [project/guide.py](guide.py)。生成导览无需调用模型。

完整本地资料需要保留 `runs/` 与 `project/local/`。前者保存本机批次，后者保存对话摘录和交互回放，两者均由 Git 忽略。早期 Llama 的合成样本另存于 `experiments/data/`。密钥由本地环境单独管理。
