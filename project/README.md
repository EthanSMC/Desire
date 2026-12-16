# Desire

**[当前研究 · 结果反馈、换路与长时复归](ACTIVE.md)** · [怎样构建机制](MECHANISM.md) · [交互时间线](local/clock.html)

**一个有记忆的 Agent，会不会从经历中形成长期偏好，自己提出目标，并在遇阻后继续追求它？**

2026-12-16 · 本地研究原型 · DeepSeek Harness 插件 · 只研究 Agent 行为

[三页导览](../output/pdf/Desire-Guide-ZH.pdf)　[想法与理论](THESIS.md)　[实验与资料索引](RECORD.md)　[研究结论](../research/RESULTS.md)　[十页报告](../output/pdf/Desire-Study-ZH.pdf)　[安装与运行](../README.md)

## 当前判断

Agent 能把事件写进状态，跨进程读回，并据此改变下一步选择。档案里的经历和它所属的账户也会影响立项方向。**现有实验还没有证明，自己决定的目标就能产生更强的持续动力。** 在 264 份相同的提案中，自己决定与外部采纳两组，首次遇阻后继续工作的都是 203 份。还要排除格式错误和任务过易的影响。

| 想知道什么 | 从哪里开始 |
| --- | --- |
| Desire 为何要做、欲望与目标有什么区别 | [研究出发点和机制假设](THESIS.md) |
| 原来的问题如何演变，哪些判断被后续试验修正 | [讨论记录，本地私有](local/conversation.md) · [实验沿革](RECORD.md) |
| 模型实际看到了什么，程序如何保存和读取状态 | [档案和工作台](../experiments/memory/world.js) · [状态读写](../experiments/state/agent.js) · [调查循环](../experiments/drive/episode.js) |
| 300 对长任务在哪一步选择了继续或移交 | [逐轮交互回放，本机打开](local/drive.html) · [600 场路径表](../runs/drive/resolved-paths.csv) |
| 最新一轮有哪些原始材料 | [状态干预](../runs/state/review.csv) · [立项](../runs/memory/registrations.csv) · [同目标追踪](../runs/memory/pursuit.csv) |
| 怎么验证实验和设计下一轮 | [分析计划](../research/ANALYSIS.md) · [实验设计](../research/DESIGN.md) · [离线复算包](../runs/Desire-replication.zip) |

## 正在推进的研究

[最新结果](FEEDBACK.md)已经使用 Agent 自己采取行动后产生的可验证事件，替换先前人为构造的成长档案。看它在新的领域里是否仍愿意为同类结果放弃其他机会。

1. **先量偏好。** 不指定想要的结果，允许另立目标或离开。在真实行动发生后保存选择、付出的代价和环境变化。
2. **再换路径。** 交换两个工具的实际功能，保留名称和初始环境。观察 Agent 会跟着熟悉的按钮走，还是会换方法以取得原本追求的结果。
3. **提前满足一次。** 复制同一状态，一边预先实现对应结果，一边给出同等规模的无关变化。检查重复投入是否下降，是否出现新的独立项目。
4. **在没有提醒时重启。** 不写“请继续”，保留空白工作台、无关事件、状态隐藏和错配对照。记录是否自行返回、是否真的新增证据，以及什么时候合理退出。

前两项的初步检验已整理到[当前研究](ACTIVE.md)。上轮出现的姓名重合、首位偏差、示例动作名被照抄和任务过易，会在新材料中优先处理。具体对照见[后续实验 5 至 8](../research/DESIGN.md)。

## 在这里接着工作

- 在 Codex 打开仓库根目录即可继续。本文中的原始数据、个人记录和本地回放链接仅在保有相应资料的机器上可用。
- 主程序在 [src](../src/)，研究代码在 [experiments](../experiments/)，验证在 [test](../test/)，全文在 [research](../research/)，原始数据和状态对象在 [runs](../runs/)。
- 看一对具体的选择，运行 `npm run state:example -- 69`。核对本地资料、全部正式批次和复算包，运行 `npm run project:verify`。两条命令都不调用付费模型。[核验范围与各轮单独命令](RECORD.md)
- 远端为 [EthanSMC/Desire](https://github.com/EthanSMC/Desire)。公开分支包含代码和阶段性研究结果。个人对话、密钥和原始批次不随 Git 提交。复算包不含密钥或聊天记录。
