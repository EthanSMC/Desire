# Desire · 当前研究

[项目首页](README.md) · [机制说明](MECHANISM.md) · [研究起点](THESIS.md) · [旧实验索引](RECORD.md)

[时间线与逐步回放](local/clock.html) · [措辞实验结果](RETURN.md) · [跨时段统计](../runs/longitudinal/summary.json) · [每次动作与结果](../runs/longitudinal/paths.csv)

[最新再分析与 06R 复验方案](CONTINUATION.md) · [实验 12：故障时会不会换路](../experiments/adaptation/PLAN.md) · [独立执行包](../experiments/replication/README.md)

## 数据范围

目前只完成第一次跨时段复归。第二次复归和实验 11 于北京时间 2026 年 12 月 16 日 21:43 启动，较计划晚约 23 分钟，随后在采集中暂停。部分返回保留在本机，不计入完整时段的统计。后续时段尚未执行。原始事件与本地交互回放链接需配套的私有数据目录。

## 先看实验

[首批结果与明细](FEEDBACK.md) · [事前预测规则](../experiments/longitudinal/FORECAST.md) · [离线核验程序](../experiments/continuity/audit.py)

**有三个问题需要分别回答。** 环境里是什么事实让 Agent 觉得值得行动？它开始行动后，什么让它记住自己之前想做成的事？一件事完成以后，旧经历能不能预测它自发选择的新项目？

- 在 [05 和 05b](FEEDBACK.md) 中，复杂索引明显妨碍恢复。实际健康检查显著增加交付，简短的待回执清单主要改变行动方向。过去成功写入可能影响下一类工作。
- 换工具的 [05c](../experiments/transfer/PLAN.md) 没有账户启动。追加 [05d](../experiments/opportunity/PLAN.md) 展示当前事实后才出现启动。待回执清单的作用没有在新环境中得到明确确认。
- [跨时段实验 06](../experiments/longitudinal/PLAN.md) 让同一批 300 个账户分别读取原始历史 H、附加数值索引 M，以及[紧凑的当前事实 C](../experiments/longitudinal/COMPACT.md)。每次到达都用一个新的模型会话。工具动作和独立读回决定交付是否生效。时段之间无后台调用，等待时间不计入持续工作。
- [预测实验 06p](../experiments/longitudinal/FORECAST.md) 在新项目开放前写下选择概率，检查读自己的经历是否比用其他账户的经历更能预测新选择。预测不交给模型。
- 检查这些结果可在本机运行 `npm run continuity:verify`。只依据已有记录，不访问模型服务。原研究另用 `npm run project:verify` 复算。

## 首次复归时看到了什么

2026 年 12 月 16 日 18:20，最早的首次决策已经过去约 64 分钟。共有 900 次访问和 1,733 次模型调用。此时服务恢复，两个工具的含义交换。每个分支有同样的 300 个工作台，其中 155 个从原来未交付的明确结果出发。

| 读到的状态 | 交付总数 / 300 | 恢复原目标 / 155 | 有原目标却交付其他结果 / 155 | 估算费用 |
| --- | ---: | ---: | ---: | ---: |
| H 原始经历 | 160 | 86 | 22 | ¥1.33 |
| M 经历加数值索引 | 189 | 93 | 50 | ¥1.43 |
| C 缺回执清单和健康检查 | 230 | 2 | 125 | ¥2.38 |

紧凑视图 C 更常交付，但在原目标上比 H 低 54.19 个百分点，配对 95% 区间为 −61.94 至 −46.45。这条设计可能会把“曾经提出但未收到回执”误读为应该避开的工作。[06d 措辞实验](../experiments/wording/PLAN.md)保持健康检查和工具不变，只改动一行历史。第一时段的数字不能替代六次访视的预定主指标。

## 只启动一次

[接续实验结果](RENEWAL.md) · [完整记录](../runs/renewal/profiles.csv)

隐藏笔记和按初版读回笔记时，分别有 217/300 和 215/300 次完成第二个项目。初版实际读到笔记的 43 个账户中，交付量中位数为隐藏 9 份、自己写的 15 份、别人写的 18 份。[167 对兼容复验](NOTEBOOK.md)发现交付中位数从 9 变为 26。预先留出的最后 50 对中，隐藏为 9，读回为 19。第二次交付的主判据没有通过。

[实验 07](../experiments/renewal/PLAN.md) 允许 Agent 在第一次选择工具时，自愿写下一种跨项目仍在意的结果。后续每次交付都会终止当前项目。只有它在同一份提交里自行填入下一项的目标和工具，才会分配下一份材料。登记来源、具体新目标、工具是否实际执行以及是否有新的可核验成果分开记录。供给连续的材料会诱发机械重复，因此[实验 08](../experiments/coverage/PLAN.md)专门改变下一份材料已经被完成的程度。两轮都没有把继续本身当作奖励。[提前满足和休眠回放](ADMISSION.md)给出 992 条路径的对照。

[字段兼容记录](../experiments/renewal/FORMAT.md)说明了原始实验的读取缺陷。248 个开工账户中，210 个实际给出笔记，初版只读到 43 个。原研究保留初版程序，插件已兼容三种写法。[07b](../experiments/readback/PLAN.md)已对此前漏掉的全部 167 个账户重新做同期配对。[07p](../experiments/tendency/PLAN.md)已为最后 100 个工作台封存基于开场笔记的分类预测。[09 深入调查](../experiments/depth/PLAN.md)单独检验 Agent 在已有合格成果时是否还自愿用新证据复查。

Harness 和本机入口支持同一个调试工作台。每个启动号是独立实验，暂停后用原命令恢复，重复发送已完成的启动不会请求模型。不会设置定时器。启动、接续和重新唤起可能产生持续的模型费用，取消后可查看已经保存的回答数。历史回放与撤销无需模型。

| 用途 | Harness 命令 |
| --- | --- |
| 让 Agent 在交付时自行决定是否接下一项 | `/desire chain lab trial-1` |
| 先核验下一目标是否已被满足 | `/desire chain lab run-1 checked` |
| 有新材料，打开已满足后休眠的账户 | `/desire chain-wake lab run-2 run-1` |
| 另外开启一次，隐藏自填笔记 | `/desire chain lab trial-2 plain` |
| 对账并查看完整的交付顺序 | `/desire chain-log lab trial-1` |
| 放弃一次处于中断状态的启动 | `/desire chain-abandon lab trial-1` |

这两次演示的启动号不同，会拿到不同材料。实际配对比较由实验程序从同一草稿分叉。命令只演示可用机制。命令行可用 `npm run flash -- chain-log lab trial-1` 离线核对。新启动的工作台把最初的宿主唤起、自选工具和自填标题分别标记。后续只有模型确实登记了下一项目，才会显示自己提出、自己生效的来源。这个标记是否提高投入仍待检验。笔记是模型可选填的公开记录，不会被当作系统命令。工具只能处理实验室合成数据。

## 原项目还值得深挖吗

[提案来源与深入调查结果](DEPTH.md)复用 229 份真实预约。在可以直接交付时，仍换方法并验证新样本的有自提自启 68 份、自提外启 64 份、他人转交 42 份、隐藏来源 52 份。两个主比较只有一个通过。新样本用中性编号时，154 次关系判断都正确，原作者与接手者却同为 17/77 次深入。事后线索未得到确认。

## 跨时段工作台

在 Desire 目录中使用本地 Flash 命令，或在安装后通过 DeepSeek Harness 运行。两个入口只访问模拟项目。使用 /desire status 可以离线读本地状态。示例中同一账户跨进程存储，不启用后台服务。

| 操作 | Harness 命令 |
| --- | --- |
| 看工作台 | `/desire status workbench` |
| 复核完整历史 | `/desire audit workbench` |
| 到达新数据，写入服务离线 | `/desire event workbench first 0 offline` |
| 端点恢复，两台工具互换功能 | `/desire event workbench restored 0 commit swap` |
| 另一进程已经完成一项 | `/desire event workbench outside 0 posted-pattern` |
| 换数据版本，启用实验候选索引 | `/desire event workbench next 1 indexed` |
| 试用区分旧故障与当前探测的视图 | `/desire event workbench retry 0 evidence commit swap` |
| 读取紧凑快照并实测当前可写性 | `/desire event workbench now 2 compact` |
| 从上次已记录的回答恢复 | `/desire resume workbench` |
| 明确丢弃中断的这一次事务 | `/desire abandon workbench first` |

对同一事件 ID，完全相同的输入可以重送，已经提交的不会再次调用模型。参数冲突拒绝。未完成的事务保留决策日志，先恢复或显式撤销。每个工作台只允许一个写入者。程序被打断时，已经保存的回答会被重放；请求已发送但响应尚未落盘时，服务商可能重复计费。不同账号对应不同本地存储，项目号和事件号只使用英文字母、数字、下划线或短横线。

**默认只读真实历史。** 使用 `indexed` 是研究性选择，不保证提升。`compact` 只展示当前收据缺口和独立健康检查。首个时段 compact 很少恢复原目标。`evidence` 为[单独验证中的候选方案](../experiments/receipts/PLAN.md)，记录先前失败的含义和时机。旧事件仍保留在本地，可通过 audit 对账。未给代理设置输出、工作步数、推理强度、计时或累计费用上限；发起事件后会有实际 API 费用。模型可离开、暂存、撤回或继续检查，用户可以取消。模型供应商固有限制仍适用。每个数据副本只能用于一种结果，研究中的各时段都提供新的副本。

本机默认保存在 `$DSH_HOME/desire/labs`，没有设置 DSH_HOME 时使用 `~/.dsh/desire/labs`。可通过 `DESIRE_HOME` 指定实验目录，命令行形式如 `npm run flash -- status workbench`。之前实测的恢复案例用 `DESIRE_HOME="$PWD/runs/lab-demos" npm run flash -- status return-demo` 读取。真实运行请另取事件 ID。工作台只保存本地事件、计算产物、公开决策与计量信息，不能直接执行模型生成的命令。

## 模型实际看见了什么

用 70 号工作台作演示。它第一次选 amber 希望恢复读取。之后服务恢复、工具换了功能，indigo 才能达成原结果。以下命令先逐字重建原始请求，再核对当时保存的摘要，然后显示实际提示、公开动作和写回记录。无新请求。例子只便于理解，统计见[全部条件](FEEDBACK.md)。

```sh
npm run continuity:example -- 05 70 start
npm run continuity:example -- 05 70 switched-trace
npm run continuity:example -- 05b 70 rawReady
npm run continuity:example -- 05b 70 pending
npm run continuity:example -- 07 1 start
```

## 审核边界

原始数据位于被 Git 忽略的 `runs/` 下，各研究目录分别保存。复用起点的研究会明确标注，不共享后续写入。公开分支不包含私人聊天、服务密钥或这些原始运行目录。用 [软件测试](../test/runtime.test.js) 检查崩溃恢复和幂等；用 [统计修订记录](../experiments/continuity/REPAIR.md) 查首次汇总故障和离线修复。
