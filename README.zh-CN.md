RunDesk v0.92.0

# RunDesk

[English](README.md) · [文档导航](docs/README.md)

**面向 Agent Harness 的调试工作台、应用连接器与研究实验场。**

RunDesk 让 Agent 的执行过程可观测，也让应用更容易使用 Agent。日常会话和应用任务均可选 Codex 或 Kun。另有专用 Kun 实例负责内部维护与轨迹问答。Web 工作台和 API 管理任务、进度、审批、执行轨迹与制品。

**Agent Harness** 指围绕模型运行的执行系统，负责上下文、执行循环、工具调用和运行状态。RunDesk 将应用与开发者连接到这个运行系统。Skills、插件、MCP 服务和执行环境可以按需组合，不要求套入固定工作流。

RunDesk 可为应用托管长期研究 Bot，保存使命、判断和复查议程。[使用与接入](docs/BOTS.md)

在 **轨迹 → 制品追踪** 中查看[产物的版本和来源](docs/TRACE.md#trace-artifacts)。即使没有补丁也能查看保留的清单。同一轮中有唯一一条写入与路径、内容摘要都相符时，可以在制品和生成步骤之间跳转。在 `--demo` 模式发送“制品追踪”能看两种例子。

在 **轨迹 → 会话轨迹** 筛选[活动流](docs/TRACE.md#activity-stream)。展开连续成功调用，可逐次查看结果。从任一命令打开 **命令终端**，核对输出、退出码和来源事件。终端只读。在 `--demo` 模式发送“活动流”可试用完整示例。

在会话中打开 **轨迹 → 时间轴**，按轮次查找最慢调用、最长记录间隔和缺失的结束事件。点选区间可查看步骤与来源事件，Kun 会话还可直接打开对应快照。见[时间轴使用说明](docs/TRACE.md#trace-timeline)。

在 **协作 → 协作轨迹 → 执行拓扑** 中点选任务，查看它要等谁、执行了多久、排队了多久。切到 **耗时分布**，按排队或执行时间排序。详见[关键路径与并行效率](docs/COLLABORATION.md#execution-topology)。会话内的[线程拓扑](docs/TRACE.md#thread-topology)支持从等待记录跳回原调用。

在 **轨迹 → 协作轨迹** 中点 **动态回放**，按事件顺序复盘委派、等待和回报。选择一列后可从该事件单步前进或回退。跨会话任务可在 **协作** 页展开委派树并跳到本地任务的会话轨迹。详见[多 Agent 协作](docs/TRACE.md#trace-agents)。

在 **轨迹 → 文件变更** 中按路径回看每次修改，对照补丁并定位时间轴、步骤与来源事件。详见[文件变更](docs/TRACE.md#trace-files)。

## 三个使命

### 1. 为企业 Agent 落地提供调试界面

这是 RunDesk 的出发点。将 Agent 落地到企业应用的开发者，需要看清 Agent 实际做了什么、任务卡在哪里，以及为什么失败。

RunDesk 把用户请求、模型交互、工具调用、审批、异常和制品汇集到同一个调试工作台，帮助开发者观测 Agent 的行为与执行轨迹，依据记录定位问题。Codex 与 Kun 都支持轨迹检查；Kun 还提供内部状态、单步、断点、检查点和运行时分叉。每个后端实际支持的能力分别说明。

入口：[轨迹调试](docs/TRACE.md#debug-overview)、[轨迹阅读器](docs/TRACE.md#trace-reader)、[后端能力](docs/BACKENDS.md)。

### 2. 成为应用与 Agent Harness 之间的连接器

应用开发者应当能够专注自己的窄领域：新闻研究、媒体制作、人物搜索，或其他具体业务。RunDesk 负责降低接入与使用 Agent 运行系统的门槛。

应用侧的基本流程是：**提交任务 → 跟踪进度 → 获取制品**。RunDesk 提供应用凭据、会话、持久队列、事件、审批、取消和制品访问；应用负责业务数据、领域服务、用户体验及结果验收。

**运行预设（Runtime Presets）**用于提供预先准备、可重复使用的运行配置，目标是把所需 Skills、插件、MCP 服务和工具提前组合好，让应用直接使用。本版的命名预设绑定管理员批准的 Codex Docker 实例与工作区，通过构建配方和配置准备工具、Skills 与 MCP 接入。原生插件目前支持检查和已观察到的组件来源展示，稳定的原生安装/卸载尚未实现。仅登记一个预设，不代表已经构建镜像、安装插件或完成模型账号认证。

入口：[应用 API](docs/API-V1.md)、[运行预设](docs/APPLICATION-RUNTIME-PRESETS.md)、[构建配方](recipes/README.md)、[构建中心](docs/BUILD-CENTER.md#build-workbench)。

### 3. 成为 Harness 开发者与研究者的实验场

Harness 开发者和研究者需要试验执行策略，观察改动带来的影响，并用记录下来的证据比较结果。

RunDesk 通过 Kun 集成提供模块状态检查和执行循环策略选择。研究 API 保留离线记录实验、Hybrid/Live 分叉、固定任务集和对照评测；经过验证的轨迹可以进一步形成参数化工具流程候选。这些能力主要面向 Kun 研究，业务效果仍需任务验证；尚未开放任意 Harness 模块的动态加载 SDK。

入口：[Harness 控制](docs/KUN-HARNESS.md)。[运行时分叉](docs/KUN-FORKS.md#runtime-forks)与[重复采样对照](docs/KUN-EVALUATION.md#repeated-benchmarks)介绍保留的研究 API 和历史操作流程，不再对应当前主界面的导航入口。

## 会话与制作环境

打开工作区，点击「新会话」，在标题旁选择 Codex 或 Kun。首次使用可点「＋ 新建 Kun 实例」，填写模型地址和名称。应用通过获准的制作预设提交任务，构建中心负责准备配方、镜像与制作环境。模型、Skills、MCP 和插件设置作用于对话框标注的环境和工作区。

后台继续使用稳定的实例 ID 来核对授权、配置和执行记录。日常用户从工作区直接进入会话。见[存储契约](docs/STORAGE.md)与[界面说明](docs/WEBUI.md)。

## 当前源码版本

**RunDesk 0.92.0 · 随包 Kun 0.19.0 · worker 协议 16**

在 Kun 实例中选择执行策略。管理员可以在「任务 → 引擎评测」使用同一份案例对比 Kun 与 Codex。详见[任务规划、纠错与对比评测](docs/ENGINE-COMPARISON.md)。

本版改进 Kun 的历史管理与重复读取保护。在网页新建 Kun 实例时，单次请求默认限制为 256 KiB，连续 4 次相同读取会停止。现有实例沿用原策略。[查看对照实测与配置说明](docs/KUN-ENGINE-REVIEW.md)。

[Kun 引擎源码](kun/README.md)已纳入当前仓库。宿主管理队列、权限和事件历史。每个加载的 Kun 会话使用独立进程和执行日志。两个程序共用[一份 SDK](kun/sdk)。详见[运行架构](docs/ARCHITECTURE.md#kun-runtime)。

0.86.0 新增[智能诊断](docs/TRACE.md#trace-diagnosis)。打开“轨迹 → 智能诊断”，选择轮次，核对失败证据、重叠耗时和复验建议。查看报告不调用模型。“准备追问”只填写草稿，确认后才发送。可在安装 Go 和 Node.js 的环境中用 `node scripts/trace-diagnosis-demo.cjs > diagnosis.html` 生成离线演示。

0.85.0 新增[实时跟随与历史快照](docs/TRACE.md#trace-live)。任务运行中打开“轨迹”即可跟踪进展。暂停后可核对证据、查看本会话新增条数，按事件编号回看，再回到实时。用 `node scripts/trace-files-demo.cjs --live > demo.html` 生成离线演示。

0.75.1 修复 Docker 公共基础层把裸镜像 ID 传给 `FROM` 的问题：构建参数使用已核验的本地专用标签，冻结记录与缓存仍以实际镜像 ID 为准。升级宿主后可重新发起失败构建，见[升级说明](docs/UPGRADING.md)。

0.75.0 补齐本地获取：ZIP、文件夹与已安装 Skill 都能先生成独立快照，再检查或测试。环境诊断需明确点击，分别显示工具缺失、版本不兼容、协议失败和模型认证未验证，详见[技能中心](docs/SKILL-CENTER.md)。

0.74.0 接入[Skill-Up 效果测试](docs/SKILL-CHECKS.md)：在选定 Docker 环境中显式校验／运行用例，查看逐用例结果、导入外部报告及比较不同 Skill 版本。报告来源、用例身份与配置缺失不能自动当作回归通过，Docker 不可用时不会退回宿主执行。

0.73.0 新增原生[技能中心](docs/SKILL-CENTER.md)：搜索 ClawHub、SkillsMP、skills.sh 与 GitHub，获取固定目录、预览源码、进行内置检查或可选 SkillSpector 扫描，再安装到工作区／运行环境。风险项及检查不完整需显式确认与理由。

0.73.1 已用真实 NVIDIA SkillSpector 2.13.4 验证静态扫描与安装门禁，补充严格覆盖核对、持久报告切换和刷新恢复任务。未验证模型辅助扫描与 Windows 实机运行。

0.72.0 在每轮准入时保存配置声明版本与执行身份，并把可核实的制品来源关联到产生它的 Run。选择一轮轨迹后可以查看当时有证据的配置。升级继续使用原工作区、会话、引擎历史和应用预设，旧数据的查询方式见[升级说明](docs/UPGRADING.md)。

0.67.1 的 video-build 临时空间修复继续保留：检查使用 2 GiB `/tmp`，上游 doctor 检查条件不变。用户对同一镜像的隔离验证与本版实际检查分别记录在[验证说明](docs/VALIDATION.md#video-build-tmpfs-investigation-2026-11-08)；只有实际检查通过才登记就绪状态。

0.67.0 将同主题文档和测试整理为完整流程，并通过 `sharedFiles` 显式复用配方公共内容。导出目录全部是普通文件，可独立构建；配方内同名文件可覆盖共享目标。可再生检查结果继续进入 `build/qa/`，早期原始证据保留在此前的 0.65.0 源码包。

`recipes/` 是唯一可编辑配方来源。公共工具、Skills 和已审阅的本地依赖保存在 `recipes/common/`，各配方显式声明引用；缺失来源明确失败，generic 模板保持自含。生产读取器、应用客户端和部署文件分别位于 `internal/`、`clients/python/`、`deploy/systemd/`。构建快照生成各自的锁文件。news2douyin、people-search 1.1.2 保留已审阅的 Agent-Reach 本地源码及 wheel 打包修复；其他依赖仍需相应下载通道。操作见[配方与 CLI](recipes/README.md)及[启动部署](docs/SETUP.md)。

新安装采用**寻找和配置 LLM → 配置和安装 Codex → 准备 Docker 环境**三步向导。Docker 可跳过，以后从“环境设置”重开。下载现成镜像、本机构建、检查本机镜像分别选择；每个准备任务集中展示失败、Kun 修复、候选构建与验证，修复任务结束不等于镜像已验证。

专用 Kun 维护助手负责安装与配方修复、只读轨迹问答。Skill 提取及 MCP 自动优化仍待实现。工作区组织会话，普通新会话默认沿用原实例，可在发送前选择引擎。应用可绑定多个批准的环境，并按项目建立独立工作区。详见[WebUI](docs/WEBUI.md)、[内部维护](docs/MAINTENANCE.md)及[运行预设](docs/APPLICATION-RUNTIME-PRESETS.md)。

构建中心连接**配方 → 镜像 → 制作环境**。Dockerfile 与源列表是可编辑文件，源分国际／中国镜像两组，覆盖 pip、conda、npm、Docker、APT、YUM/DNF、Hugging Face 和 GitHub；实际生效取决于配方声明的参数。构建冻结输入，可复用精确匹配的受管 Codex 运行时。Codex 模型配置与 Kun 模型发现分别保存，作用于明确的 Agent／工作区环境。详见[构建中心](docs/BUILD-CENTER.md#build-workbench)、[下载源](docs/BUILD-SOURCES.md)及[模型服务](docs/CODEX-PROVIDERS.md)。

发布者可在匹配的 offline、smoke 检查通过后分发固定 Digest 镜像。**随包公开目录暂为空，须先发布真实镜像再登记地址**；不预填官方镜像空间，也不据此宣称匿名公网下载已验收。见[镜像分发](docs/IMAGE-DISTRIBUTION.md)。

两个 API 入口共享同一任务核心：

| 入口 | 用途 |
| --- | --- |
| **RDCA v1** — `/api/v1` | 应用与管理 API；机器契约位于 `/api/v1/openapi.json` |
| **UHP** — `/v1` | 面向协议 `2026-10-19` 的附加接口，具备[明确限制](docs/UHP.md)，不声明完整兼容 |

RunDesk 独立运行，不依赖 HarnessRouter。UHP 不支持的步数及输出 Token 硬预算继续明确披露。当前能力、执行边界及各配方组件版本分别见[当前状态](docs/STATUS.md)、[系统架构](docs/ARCHITECTURE.md)和[配方文档](recipes/README.md)。

## 快速开始

Linux 和 Windows 完整包包含 RunDesk、Kun、`recipes/`、`config/` 和平台启动文件。启动程序无需 Go、Python、Node.js 或 npm。

Linux 解压后执行：

```bash
chmod +x ./start-rundesk.sh ./rundesk ./kun
./start-rundesk.sh
```

Windows 解压后双击 `start-rundesk.cmd`。打开 <http://127.0.0.1:3210>，新安装先进入三步向导。已完成初始化后，可点击左侧导航栏底部的齿轮“环境检查”重新打开。可以连接已有本机模型服务，也可以填写远程服务地址；需要拉取、构建、检查或运行镜像时再准备 Docker Engine。

### 从源码构建

使用 **Go 1.25.12** 或兼容的更新版本。WebUI 已嵌入，无需前端构建。

```bash
make build
./bin/rundesk --check-kun
./bin/rundesk --data ./data
```

使用 `make package PACKAGE_DIR=../rundesk-portable` 生成双程序部署目录。`make package-windows` 可交叉构建并打包 Windows amd64 版本。只打包宿主可用 `make package-host`。请保持 `recipes/` 和 `config/` 与 RunDesk 同目录。

打开 <http://127.0.0.1:3210> 开始初始化。扫描对象是运行 RunDesk 的机器，也可能是远程服务器；可手工填写模型服务地址，暂不需要的 Codex 或 Docker 可以跳过。仅体验界面、不调用真实模型：

```bash
./bin/rundesk --data ./demo-data --demo
```

默认使用 RunDesk 同目录的 Kun。已保存的路径优先，启动参数 `--kun` 优先级最高。可手动指定外部 worker。

```bash
./bin/rundesk --data ./data --kun /absolute/path/to/kun/bin/kun
```

`--check-kun` 验证随包程序或指定的 `--kun`，不会打开 RunDesk 数据库。初始化页的“检查当前 worker”还会考虑已保存的路径。协议握手通过后，仍需单独配置模型并通过推理和工具调用测试。

Kun 连接支持工具调用的 Chat Completions 服务；Codex 使用原生模型与认证配置。在「应用设置」添加独立 Kun 预设后，到「任务 → 新建任务」选择应用和预设。应用 API 需使用获准访问此预设的凭据。参阅[双引擎使用指南](docs/AGENT-ENGINES.md)。Windows、Docker 和可选 Codex 安装见[启动与部署](docs/SETUP.md)。

## 按角色阅读

| 面向用户 | 文档入口 |
| --- | --- |
| 企业 Agent 落地开发者 | [调试](docs/TRACE.md#debug-overview) · [观测与采集](docs/UNIFIED_DEBUGGING.md) · [只读调试 API/MCP](docs/DEBUG-SERVICE.md) |
| 应用开发者 | [应用注册](docs/APPLICATION-CONNECT.md) · [API](docs/API-V1.md) · [运行预设](docs/APPLICATION-RUNTIME-PRESETS.md) · [Python 示例](clients/python/application_quickstart.py) |
| Harness 开发者与研究者 | [Kun 接入](docs/KUN.md) · [Harness 控制](docs/KUN-HARNESS.md) · [研究 API 与历史资料](docs/README.md#3-harness-开发与研究--harness-research) |
| 维护者与部署者 | [架构](docs/ARCHITECTURE.md) · [构建中心](docs/BUILD-CENTER.md#build-workbench) · [下载源](docs/BUILD-SOURCES.md) · [升级](docs/UPGRADING.md) · [安全](SECURITY.md) |

`make test-kun` 测试引擎、SDK、进程握手及关键联调。`make test` 执行完整宿主测试。`make check` 增加竞态检测和 `go vet`。详见[验证说明](docs/VALIDATION.md)。

## 执行边界

- Codex HTTP 观测默认关闭，按会话开启。`--observe-http=true` 只改变新建 Codex 会话的默认值，不覆盖已保存设置。采集仅覆盖经过已配置代理的流量，不完整证据会明确标注。
- 托管 Docker 当前支持 Codex。Kun Bash 是显式启用的宿主执行，文件工具的路径限制不构成操作系统沙箱；Kun 容器托管仍待实现。
- 任务完成、工具调用成功与业务结果验收是不同事实。未知副作用不会被静默重放，记录也不会揭示模型未公开的内部推理。
- 三个使命不代表原生插件安装、任意后端模块或完整 UHP 兼容已经完成。已实现能力与后续工作见[当前状态](docs/STATUS.md)。

## 致谢与许可

感谢 [MichaelKinsy/PiG](https://github.com/MichaelKinsy/PiG)、Michael Kinsy 及其贡献者、Mario Zechner / Pi，以及 [HarnessRouter](https://github.com/HarnessRouter/harnessrouter)。仓库内的 Kun 模块保留选取的 PiG SSE 代码与原文 MIT 许可；HarnessRouter/UHP 为应用与后端边界提供设计参考。[上游来源](docs/UPSTREAM.md)区分实际引入的代码与设计参考。

[许可协议](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md) · [许可证原文](LICENSES)
