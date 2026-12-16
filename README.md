# Desire

**[当前研究 · 结果反馈、换路与长时复归](project/ACTIVE.md)**

一个有记忆的 Agent，能从自己的经历中形成长期偏好，并由此提出和持续追求目标吗？Desire 用 DeepSeek Harness 插件和一系列配对实验研究这个问题。

**[从项目首页开始](project/README.md)** · [欲望与目标](project/THESIS.md) · [实验索引和查数示例](project/RECORD.md) · [三页导览](output/pdf/Desire-Guide-ZH.pdf)

当前证据支持状态会影响行动。自己决定目标能否让 Agent 更坚持，仍待验证。要追溯历史实验，在保留了本地数据的项目根目录运行 `npm run project:verify`。它在临时副本中复算，不读取密钥，不改写原始记录。

## 获取与验证

这个分支包含插件、实验程序、分析方法和阶段性结果。下载后可运行 `npm ci` 和 `npm test`，测试使用合成数据，不需要模型密钥。文档中指向 `runs/`、`project/local/` 的链接和完整复算命令需要原始工作台的本地资料。

实验 06 只完成了第一次跨时段访问。第二次访问及实验 11 在采集中暂停，未纳入已完成的比较。现有数据不能证明连续多日的自主运行。

## Concord 协作

[DSH 四态证据与休眠接口 v1](contracts/desire-v1/README.md) · [研究接手清单与离线验收](contracts/desire-v1/HANDOFF.md)

使用 [Concord 接入说明](https://github.com/EthanSMC/concord#connect-an-agent) 从项目根目录接入。新会话用自己的 GitHub 用户名作为 `CONCORD_OWNER`，工具名作为助手名，例如 `codex`。其他设备或独立克隆需要通过私下提供的邀请加入原房间。同一台机器上的已连接会话可复用本机凭据。查看看板后再认领要改动的文件。邀请、会话密钥与浏览器配对信息留在仓库之外。

## 运行当前原型

[工作台操作和核验](project/ACTIVE.md) · [新一轮实验结果与原始数据](project/FEEDBACK.md)

`/desire event` 用真实历史或紧凑视图在新事件到达后恢复工作。`/desire chain` 只在 Agent 自己于交付时登记了下一个项目后再行动。两者只使用隔离的本机数据，会产生模型费用。已保存的结果可用 `/desire status` 与 `/desire chain-log` 离线核对。新研究的完整回放命令为 `npm run continuity:verify`。

## 状态和自驱力研究

[中文研究报告](output/pdf/Desire-Study-ZH.pdf) · [研究结果](research/RESULTS.md) · [分阶段实验设计](research/DESIGN.md) · [统计和样本量](research/ANALYSIS.md)

本机已保存实验记录。以下命令不请求远程模型，不需要 API Key。

```sh
npm run state:example -- 69
npm run study:verify
npm run study:power
```

第一条从事件库读取同一工作台的六种状态，展示真实选择和写回内容。第二条用 Node.js 和独立 Python 脚本做离线复核。第三条重新计算配对试验的规划量。采集程序与回放程序共用请求构造和评分逻辑，回放缺少数据时会报错，不会自动发起付费调用。

- [状态干预](experiments/state/PROTOCOL.md) 与 [反转位置检查](experiments/state/ORDER.md)
- [记忆和目标来源](experiments/memory/PROTOCOL.md) 与 [格式错误处理](experiments/memory/RECOVERY.md)
- [离线重放与事件核验](research/reproduce.py)

原始结果存储于本地 `runs/state/` 和 `runs/memory/`。配置名、运行顺序与摘要见两处的 `manifest.json`。相同模型名无法保证服务端权重和随机数完全相同。这里的离线复算与重新采样是两种不同验证。

### 原始资料与下一轮方案

- [状态干预明细](runs/state/review.csv) · [反序诊断](runs/state/order.json)
- [自由立项明细](runs/memory/registrations.csv) · [决定权与后续行动](runs/memory/pursuit.csv)
- [离线复算包](runs/Desire-replication.zip)包含观察到的响应、事件分支、代码和文档，没有 API Key。运行 `python3 research/reproduce.py` 可在解压后核对摘要与结果。
- 正式实验只在合成工作台上测量 Agent 行为，结果由程序自动计数。分析计划在本机锁定，未对外预注册。

## 持续调查

[阅读本轮结果](DRIVE.md) · [600 场行动明细](runs/drive/resolved-paths.csv) · [统计摘要](runs/drive/resolved-summary.json)

在 DeepSeek Harness 输入 `/desire investigate 1`，或在本地运行 `npm run flash -- investigate 1`。数字代表一对模拟项目的候选编号。它先让模型选择两次，再在同一份选择记录下分别运行两个分支。两次选择不一致时会标明。一次即时体验不用于更改已锁定的 300 对统计样本。

每次调用模型只能执行一个实验动作，环境返回该动作产生的证据。模型可以在新批次上反复验证，决定自己提交、移交或继续。客户端不设步数、输出长度、总费用或本地时间上限，模型服务仍有自己的限制。每次请求均可能产生费用。可在宿主取消命令，命令行可按 Ctrl+C。调查没有访问真实项目文件或外部操作工具的权限。

`npm run drive:replay` 和 `npm run drive:recovery:replay` 只用本机已保存的数据复核，检查请求、选择、逐步反馈、结案报告和用量。原始记录保存在被 Git 忽略的 `runs/drive/` 下。检查方法见 [实验约定](experiments/drive/PLAN.md)。

## 之前的探索

[实验结果与训练判断](FINDINGS.md) 记录了插件的早期设计。

### 300 对外部目标与偏好匹配实验（最初的答题版）

[结论和实验方法](FIT.md) · [300 对逐题结果](runs/fit-300/pairs.csv) · [494 对筛选记录](runs/fit-300/screening.csv)

在本机运行 `npm run fit:replay:300`，用保存的记录离线重建所有请求与评分，重新导出两张表。这个命令不加载密钥。原始数据位于被 Git 忽略的 `runs/`，仅复制代码无法离线复原该批次。实验规则、分组方式和扩样顺序见 [实验计划](experiments/fit/PLAN.md)。

## 使用 DeepSeek Flash

[Flash 实验结果](FLASH.md)记录了 690 次正式采样。当前项目从进程环境或仓库根目录下已被 Git 忽略的 `.env.local` 读取 `DEEPSEEK_API_KEY`。请勿把密钥写进源代码、命令参数或实验结果。

```sh
npm run flash
npm run flash -- 1
npm run flash -- 1 blank
npm run flash:replay
```

第一行只看说明。中间两行各使用本地 Harness 命令服务进行一次实验，分别以 PASS 和 BLANK 表示留白，每次最多 7 次逻辑调用。最后一行用现有的本地 Flash 结果离线复核，不读取密钥。独立命令使用官方 `deepseek-flash` 接口，不修改其他 Harness 配置。

`npm run flash:study` 是整批实验，可能产生费用。已有记录会被复用，缺失时才请求模型。按当前设计最多 800 次逻辑调用，临时服务错误最多额外重试两次。结果只写入 `runs/flash-pilot/`。

## 离线查看第一轮 Llama 结果

已有 452 条本地模型回答，来自一组小规模模拟实验。只需 Node.js 即可重算，无需联网、密钥或下载模型。

```sh
node experiments/replay.js
```

用 [原始回答](experiments/data/pilot.json) 重建选择，与 [保存的分数](experiments/data/scores.json) 逐项校验。每条记录保存抽样种子和未解析文本，顺序与实验脚本相同。

## 在 Harness 里使用

在安装了 Node.js 24.22.3 以上的 24.x 版本或 26.13.1 及以上版本、pnpm 和 `dsh` 0.3.0-rc.2 的环境中，从本仓库根目录运行。以下命令用新的临时目录隔离配置，退出后不会改变平时使用的配置。

```sh
npm ci --ignore-scripts
npm test
export DSH_HOME="$(mktemp -d)"
dsh --profile desire-web --from-default-profile web --dump-config > /dev/null
dsh plugin --profile desire-web add "$PWD"
dsh --profile desire-web --dump-config | grep dsh-desire
dsh --profile desire-web --no-open
```

在网页中选好模型。输入 `/desire` 查看说明，这一步不会调用模型。输入 `/desire probe 1` 测试第一个模拟场景，数字可选 1 至 12。插件使用当前会话的模型服务，可能产生费用。只用内置场景和本次生成的问题构造请求，不读取你的聊天记录或文件。

- 模型可选择留白，此时只调用一次。有效问题进入三种假设情景，分别把它记在助手、用户名下或记为来源未知。
- 每种情景独立提问两次，一次选继续、换方向或停下，一次判断原作者。这个短题模式提供一次提问和三组对照。长任务请用 investigate 命令。
- 结果由命令界面展示。插件不调用工具，不创建或改写 `/goal`，不常驻轮询。命令版使用实验中的 plain 提示。
- 已在隔离的 Harness 进程中通过测试适配器接入本地 Llama 3.1，跑通命令。独立的 Flash 命令也已使用真实 DeepSeek API 验证。不同模型的推理设置和上下文格式可能改变结果。

## 用本地模型重新采样

脚本连接本机 Ollama，默认选择已安装的 `llama3.1:latest`。可以用 `OLLAMA_PORT` 指定端口，用 `DESIRE_MODEL` 指定本地模型。先运行第一行，然后把输出的 JSON 路径填入第二行。

```sh
npm run probe
sample="runs/本次输出的文件名.json"
npm run probe -- contrast "$sample"
npm run probe -- roles "$sample"
npm run probe -- receipt "$sample"
```

首次采样允许用 `npm run probe -- 2` 做两场试跑。角色交换实验至少需要两个有效问题。后续对照复用同一批问题，脚本校验基准脚本的哈希和模型摘要。新数据留在本地 `runs/`，随机种子无法保证不同硬件、运行时或模型给出一致的回答。

## 代码入口

- [插件](src/index.js)注册命令，处理取消、并发和错误。
- [单题实验](src/probe.js)生成问题并进行来源对照。[提示变体](src/condition.js)修改说明语。
- [多题实验](experiments/roles.js)交换提出者与出现顺序。[本地采样](experiments/ollama.js)保存回答。

本项目处于实验阶段，尚未训练模型，也未实现可自主执行的长期任务系统。
