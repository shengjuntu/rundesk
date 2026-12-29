# 验证范围与复验

RunDesk **0.90.0** 的本版验证项目与实际结果见[发布验证记录](validation/current/release-091.json)。

## 0.90.0 规划与配对评测

`node scripts/engine-comparisons-host-test.cjs bin/rundesk` 使用独立临时目录、真实 Codex App Server 和 Kun worker，两个模型端点均为本地模拟。复验方式见[评测指南](ENGINE-COMPARISON.md)。

## 0.89.0 Kun 执行循环

[复现有界历史和重复读取对照](KUN-ENGINE-REVIEW.md)。使用两个真实二进制和本机模拟模型。检查读取结果变化、批次边界、请求上限、显式计划位置、协议兼容与旧检查点恢复。

## 0.88.0 执行引擎选择

运行 `make build` 后用 `node scripts/daily-engines-host-test.cjs bin/rundesk` 检查真实宿主和随包 worker。需要 Playwright 与 Chromium，可指定 `CHROMIUM_PATH`。测试使用临时数据和本地 HTTP 模型替身，覆盖新建与编辑 Kun、两轮对话、手机布局、默认绑定、应用预设切换与排队执行。对真实模型质量、容器构建和 Windows 实机行为不作推断。

## 0.87.0 同仓构建与独立进程

- `make test-kun` 先构建宿主和 worker，再检查 Kun、SDK、进程握手和固定快照追问。`make test` 运行三个模块的测试。
- `node scripts/kun-bundled-host-test.cjs /path/to/rundesk` 使用真实二进制、浏览器及临时目录，验证随包查找、启动参数覆盖、握手、配置与模型状态分离、缺失时拒绝回退以及窄屏路径展示。
- `python3 -B scripts/test_portable_package.py --binary bin/rundesk --kun bin/kun --output-dir ../portable-check` 对照资源、校验值和许可证，换工作目录复验握手，并启动临时实例检查配方导出。
- 引擎和 SDK 可分别用 `go -C kun test -race ./...` 和 `go -C kun/sdk test -race ./...` 复验。Windows 包完成交叉编译，仍需目标机器实测。

## 0.86.0 智能诊断

- `go test ./internal/tracequery ./internal/debugapi ./internal/debugmcp` 覆盖命令、协作、审批、通信、历史边界、并行计时和只读查询约束。
- `go test ./internal/app -run 'TestDiagnosisAdminMemberAndBoundaries|TestKunDiagnosisFailedStepCitation|TestKunDiagnosticSourceRemainsPausedAndFrozen'` 验证管理员和成员范围以及原任务隔离。后两项需要设置 `RUNDESK_TEST_KUN` 为独立 Kun 的绝对路径，使用本机模拟模型。`RUNDESK_TEST_HOST` 可指定已构建的宿主。
- `node scripts/trace-diagnosis-ui-test.cjs` 生成并验证离线演示，可附加已生成的 HTML 路径。检查证据跳转、终端、时间轴、追问草稿、跨轮次、迟到响应、历史边界和窄屏。`node scripts/trace-agents-host-test.cjs /path/to/rundesk` 检查真实宿主的诊断和命令定位。

## 0.85.0 实时跟随与历史快照

- `go test ./internal/app -run TestCheckpointIsolationAndTail` 验证交错会话编号、成员权限、固定上界、零快照、倒序翻页和最后一页。
- `node scripts/trace-live-ui-test.cjs` 在 Chromium 中检查模拟事件、暂停、单次刷新、失败重试、过期响应、隐藏与恢复、断开通知、跨轮次及窄屏。可附加离线 HTML 路径。
- `node scripts/trace-agents-host-test.cjs /path/to/rundesk` 使用独立数据目录和回环服务测试真实事件流、SQLite 与内嵌页面。四轮模拟任务共 28 条命令，检查尾页和回切轮次。
- `node scripts/trace-artifacts-upgrade-test.cjs /path/to/old/rundesk /path/to/new/rundesk` 支持 0.83.0、0.84.0、0.85.0、0.86.0 和 0.87.0 启动的临时数据目录，使用 0.87.0 复验历史事件 ID 与文件内容。

## 0.84.0 制品追踪

- `go test ./internal/debugapi ./internal/debugmcp ./internal/app` 验证查询参数、应用权限、清单采集、旧数据、相同大小的文件覆盖、移除、链接路径、零快照和跨轮次隔离。Kun 固定记录覆盖写入匹配、失败和多次相同写入。
- `node scripts/trace-artifacts-ui-test.cjs` 使用 Chromium 复验双向跳转、同路径筛选、长列表分页、迟到响应、320 至 1366 像素布局和离线访问。可传入 `node scripts/trace-files-demo.cjs --artifacts > demo.html` 生成的文件。
- `node scripts/trace-agents-host-test.cjs /path/to/rundesk` 使用临时数据目录启动隔离的演示服务，核对有补丁及无补丁的两个示例，读取快照，校验下载内容，并回归命令和协作轨迹。
- `node scripts/trace-artifacts-upgrade-test.cjs /path/to/old/rundesk /path/to/new/rundesk` 先用 0.83.0 程序包生成带文件的会话，再用当前版本打开同一临时目录。核对旧清单可见范围和内容摘要。

Linux 程序包使用模拟运行时验证。外部 Codex、独立 Kun、生产环境和 Windows 实机执行未覆盖。

## 0.83.0 活动流与命令终端

- `go test ./internal/tracequery ./internal/app` 验证同一调用在命令页和活动页的定位、跨范围拒绝、输出边界、Kun Bash 解析和历史增量保留。
- `node scripts/trace-activity-test.cjs` 核对不能折叠的情况，并检查来源身份、分页和 Unicode 文本。
- `node scripts/trace-terminal-ui-test.cjs` 用 Chromium 检查 5 次折叠、逐次展开、失败独立显示、命令及输出搜索、复制、时间轴与来源跳转，以及 85 条记录跨页定位。可在末尾传入用 `node scripts/trace-files-demo.cjs --activity > demo.html` 生成的离线文件。
- `node scripts/trace-agents-host-test.cjs /path/to/rundesk` 启动回环地址上的独立演示进程，用临时 SQLite 数据验证嵌入式界面、固定快照和长输出补齐，同时回归协作轨迹。

模拟事件和独立演示不覆盖外部模型、独立 Kun 进程或真实生产数据。Windows 包在 Linux 上交叉编译，未在 Windows 系统启动。

## 0.82.0 执行拓扑与线程拓扑

调度测试覆盖委派、补查返回、负责人汇总、持久化和读取接口。使用 160 组确定性任务图枚举路径，用逐毫秒计数核对并发与重叠，另测并列、零跨度、时间倒序、成环和缺失证据。浏览器测试检查节点定位、排名排序、回放截断、窄屏和独立 HTML。宿主回归启动临时 Linux 模拟服务，检查 SQLite 事件和嵌入资源。下方的 Go、SDK 和打包检查仍适用。

```sh
node scripts/trace-topology-test.cjs
node scripts/trace-files-demo.cjs --topology > topology.html
node scripts/trace-topology-ui-test.cjs topology.html
node scripts/trace-board-ui-test.cjs
node scripts/trace-agents-host-test.cjs ./bin/rundesk
```

可运行包未附带独立 Kun。Windows 包采用交叉编译，未进行 Windows 本机运行验证。测试未连接生产模型和外部 A2A 服务。

## 0.81.0 多 Agent 动态回放

会话检查覆盖开始与结束交错、缺失边界、回退后隐藏后续结果、进度定位、倍速、自动停止、页签与轮次切换、键盘操作和 320 至 1366 像素布局。宿主回归启动 Linux 模拟服务，写入 SQLite，再用内嵌页面逐步查看等待和回报。委派树检查覆盖状态持久化、轮询去重、首帧合并、旧任务回退和只读交互。浏览器测试依赖 Playwright 和 Chromium，可指定 `PLAYWRIGHT_PATH`、`CHROMIUM_PATH` 和 `UI_SCREENSHOT_DIR`。

```sh
go mod verify
go test ./...
go vet ./...
(cd kun/sdk && go test ./... && go vet ./...)
make build
node scripts/trace-playback-test.cjs
node scripts/trace-playback-ui-test.cjs
node scripts/trace-board-ui-test.cjs
node scripts/trace-agents-host-test.cjs ./bin/rundesk
node scripts/trace-files-demo.cjs --agents > replay.html
```

两组演示均为模拟记录。没有连接真实模型、独立 Kun worker、线上 Gitea 或 A2A 服务。Windows 包完成交叉编译，未在 Windows 实机运行。下文保留各历史版本的验证说明。

## 0.80.0 多 Agent 协作

本版验证覆盖固定快照、部分回报、缺少身份、跨页定位、轮次切换、P2P 补查关联持久化、历史记录、移动端和跨视图跳转。宿主测试会在临时目录启动编译好的 Linux 程序，在回环地址使用模拟协议，写入真实 SQLite 日志，通过调试 HTTP 接口和嵌入浏览器界面检查事件并定位来源。跨会话树界面使用确定性的调度数据。其他 Go 测试、前端回归和打包检查详见发布验证记录。

```sh
go mod verify
go test ./...
go vet ./...
(cd kun/sdk && go test ./... && go vet ./...)
make build
node scripts/trace-agents-test.cjs
node scripts/trace-agents-ui-test.cjs
node scripts/trace-board-ui-test.cjs
node scripts/trace-agents-host-test.cjs ./bin/rundesk
node scripts/trace-files-demo.cjs --agents > agents.html
```

浏览器测试依赖 Playwright 和 Chromium，可以指定 `PLAYWRIGHT_PATH`、`CHROMIUM_PATH` 和 `UI_SCREENSHOT_DIR`。测试不连接真实模型、独立 Kun worker、线上 Gitea 或 A2A 服务。Windows 包在 Linux 上交叉编译，未进行 Windows 实机运行。以下小节保留各历史版本当时的验证范围。

## 0.79.0 文件变更

新增两组文件检查，用项目中的真实前端代码和模拟调试响应验证 Codex 与 Kun 文件记录。浏览器测试检查离线运行、原样文本渲染、分块补齐、跨页定位、轮次切换、快照边界、移动端布局及只读请求。原时间轴和 Kun 调试回归继续运行。本版完整检查清单见上方记录。

```sh
node scripts/trace-files-test.cjs
node scripts/trace-files-ui-test.cjs
node scripts/trace-files-demo.cjs > demo.html
```

用浏览器打开生成的演示文件即可切换 Codex 或 Kun 示例。它只包含模拟数据，离线加载，无服务连接。文件查看、时间轴和来源跳转共用产品组件。线上诊断、控制、采集及部署功能不在演示范围内。测试使用 Playwright 和 Chromium，可用 `PLAYWRIGHT_PATH`、`CHROMIUM_PATH` 和 `UI_SCREENSHOT_DIR` 设置路径。

0.79.0 当时的验证环境没有可用的 Go 编译器，构建和 Go 测试未能启动。未连接真实 worker 和模型，服务端集成与实际部署仍待验证。

### 0.78.0 记录说明

下节保留 0.78.0 的历史验证范围。

## 0.78.0 时间轴与 Kun 调试

本次验收范围为源码、前端逻辑和本地 Chromium 交互。浏览器测试加载源码中的界面文件，使用固定接口响应。另用一份历史日志提取的 125 条时间记录和 42 条调用记录做离线回放，核对完整调用、未配对调用、间隔与来源跳转。原始日志和回放数据不随包分发。

```sh
node scripts/trace-timeline-test.cjs
node scripts/kun-inspect-test.cjs
node scripts/kun-panels-test.cjs
node scripts/unified-debug-ui-test.cjs
node scripts/trace-timeline-ui-test.cjs
python3 -B scripts/update-i18n.py --check
python3 -B scripts/check-source.py --verify-manifest
```

浏览器测试依赖 Playwright 和 Chromium，允许用 `PLAYWRIGHT_PATH` 和 `CHROMIUM_PATH` 指定本地安装。可选的 `UI_SCREENSHOT_DIR` 用于保存截图。

本次运行环境没有可用的 Go 编译器，`make build` 与 `go test ./...` 未进入编译和测试阶段。未启动真实 RunDesk 服务、Kun worker 或模型。正式部署前应完成 Go 构建和后端测试，并在测试会话中核对实时快照、暂停、单步与继续。

## 0.75.1 公共工具基础层修复的历史验证

0.75.1 从 0.75.0 源包继续。已有真实市场搜索、SkillSpector 扫描、Skill-Up 和本地 Skill 功能的历史证据保留在相应旧源包，不继承为本次新增实机通过数。

用户提供的 0.72.0 部署证据（Docker 29.7.2，提交 `576d224`）显示：`FROM sha256:<镜像 ID>` 触发仓库解析并失败，`FROM <本地 tag>` 可在零网络条件完成对应构建。本次据此修复自动构建参数；该用户证据不是修复后六套配方已通过的结论。

当前环境没有 Docker Engine，命令、身份核验、复用及失败处理由会拒绝裸 ID 的协议替身验证。真实 BuildKit、六套镜像构建及其 offline/smoke 仍需部署机验收；本次不调整镜像源、网络超时或检查通过条件。

<a id="video-build-tmpfs-investigation-2026-11-08"></a>
## video-build 1.4.0 构建失败调查归档（2026-11-08）

以下为用户在部署服务器上完成的调查及对照验证，未在本次宿主开发环境中重新执行真实 Docker 构建或渲染。

| 阶段 | 用户报告的结果 |
| --- | --- |
| Docker 构建 | 成功；镜像为 `rundesk-video-build:0.157.1`，约 1.9 GB，所需工具已安装 |
| 离线工具检查 | `offlineReady: false`，最终构建记录标记 failed |
| Kun 修复 | 三次同版本重试仍失败，没有通过降级验收条件将镜像标成就绪 |
| 隔离对照 | 使用同一镜像和同一检查命令，仅将 `/tmp` tmpfs 改为 2 GiB 后，17/17 检查通过 |

旧版 `verifyRuntimeImage` 为 video-build 检查配置了 `size=768m` 的 `/tmp` tmpfs；虽然其内存额度较大，临时空间额度仍沿用了此值。用户观测到 HyperFrames render 预检返回 `Low disk space: 0.7 GB free at /tmp`，随后检查失败。上述同镜像对照支持将本次失败归因为宿主检查容器的临时空间配置，镜像无需仅因此重新构建。它不表明所有部署环境都必然以相同可用空间失败，也不将错误信息中的显示值当成完整磁盘度量。

用户报告通过的范围包括 Codex、Node、FFmpeg、GSAP、HyperFrames 0.8.87、字体、浏览器、渲染契约及 FFmpeg 音视频渲染。该 17/17 是用户实机结果，不等于本包已完成 Docker、模型认证、业务成片质量或全部预设的实机验收。本补丁保留上游工具和 doctor 检查条件，由宿主为检查提供足够临时空间；升级后仍须实际重跑检查，不能直接写入 `offlineReady`。

0.67.1 补丁的参数范围：宿主 `verifyRuntimeImage` 仅将 video-build 的 `/tmp` 提至 2 GiB，其余研究类 128 MiB、独立视频类 768 MiB 保持原值；构建中心通用 smoke 容器使用 2 GiB，以支持导入配方调用同一 doctor；Python CLI 的 `doctor` 仅将 video-build 从 512 MiB 提至 2 GiB，其他配方仍为 512 MiB。正式会话运行容器的配置不在本补丁范围，检查的其他隔离与资源限制保持原样。

<a id="kun-openmontage-trace-review-2026-11-08"></a>
## 另附 Kun／OpenMontage 会话轨迹审阅（2026-11-08）

用户附件 `rundesk-events(1).jsonl` 的 SHA-256 为 `c0d9c613e28252c7e6af69edb773fb639990379961196d62ae9a7a2d51407632`。它记录会话 `50bc82bc513520c8c6510a0c` 的 125 条宿主事件（#258–#382）。以下是对已保存证据的只读审阅，本源码不复制完整附件或原始载荷，也未据此在本机重新执行 Docker。

| 证据 | 已记录的事实 |
| --- | --- |
| 源构建 #298 | `profileId=openmontage`，OpenMontage 独立上游 1.0.0；构建 ID `ed77479dea01190ee85b3f3e`，镜像引用 `rundesk-openmontage:0.157.1`。失败发生在 `prepare archive upstream-source: context deadline exceeded`，没有生成 ImageID |
| 下载日志 #318 | 已读日志的下载进度仅到 32 MiB，不能据此认定归档已完整下载或校验通过 |
| Kun 操作 | 查询文件、日志和下载源列表；该附件未记录 `build_start`、配方修改、打包、导入或候选测试 |
| 工具别名错误 #360 | 此后模型调用继续，不是最终终止事件 |
| 终止 #380–#382 | 第十次模型请求于北京时间约 16:12:53 开始，约 120 秒后 #381 报 `context deadline exceeded (Client.Timeout or context cancellation while reading body)`，随后 #382 记录 failed。日志对应时间为 08:12:53–08:14:53 UTC |

该附件对应另一条 OpenMontage 下载失败修复会话，不能作为 video-build `/tmp` 空间根因或三次构建重试的证据。上节 video-build 的 17/17 对照结果来自用户单独提供的实机调查。0.67.1 补丁仅修正已明确的检查临时空间配置，不调整独立 Kun 或模型请求超时；附件中的超时记录也不单独证明是哪一端或哪个网络环节造成了失败。

## 基础检查

从源码根目录执行：

```sh
make build
make test
make check
python3 scripts/check-docs.py
python3 scripts/check-source.py
python3 scripts/generate-openapi.py
python3 scripts/test_profiles.py
python3 scripts/test_upstream_profiles.py
```

`make test` 检查宿主、Kun 和共享 SDK。`make check` 包含三者的竞态检查和 vet。部分真实独立进程检查需要可执行的 Kun 与本版宿主，未提供时必须报告跳过，不能计作通过：

```sh
RUNDESK_TEST_KUN=/absolute/path/to/kun \
RUNDESK_TEST_HOST=/absolute/path/to/rundesk \
go test ./... -count=1 -timeout=300s
```

应将 `RUNDESK_TEST_HOST` 指向刚从本版源码构建的程序。交叉编译与对应系统上的启动验收分别记录。

## 部署和客户端检查

```sh
python3 scripts/test_portable_package.py \
  --binary /absolute/path/to/rundesk \
  --output-dir /outside-checkout/results/portable
python3 scripts/test_uhp_client.py
python3 scripts/test_uhp_client_integration.py \
  --binary /absolute/path/to/rundesk \
  --output-dir /outside-checkout/results/uhp-client
```

可运行包应解压到源码目录之外，以不同工作目录启动，核对版本、旁置 Kun、外置配方、源列表、启动文件与初始化状态。UHP 客户端集成检查启动隔离的 `--demo` 服务；它不连接线上任务或批准真实工具。官方协议套件的固定版本、运行方法与能力缺口见 [UHP](UHP.md#验证与复现)。

自动生成的报告、日志与截图默认写入 `build/qa/<检查名称>/`；支持输出参数的脚本可指定源码树之外的目录。它们是可再生的本机结果，不进入发布源码。提交前通过源码检查，避免将缓存、构建上下文、日志或截图重新加入目录。

## 结果的适用范围

- 单元测试、协议模拟器和 Docker 进程替身可以验证授权、状态、幂等、失败处理、冻结输入及界面行为；它们不证明真实 Docker 镜像已构建或模型已成功执行。
- offline、smoke、镜像身份检查、模型认证及代表性业务任务分别验收。Kun 修复任务完成不等于候选镜像已验证，匿名 manifest 可读不等于完整镜像层下载成功。
- 模型发现、推理、函数调用与实际 Agent 任务分别判断；本地端口可达不代表 GPU、模型模态或工具调用满足任务需求。
- Windows 交叉编译不等于 Windows 本机运行。公网镜像上传、国内外下载源连通性和下载速度只以目标网络的实际记录为准。
- UHP Extended 与应用内专项分别报告，不据此声明 Full 兼容或未实现的工具轮次、输出 token 硬预算。

当前行为与待验收边界见[能力状态](STATUS.md)，部署操作见[启动与部署](SETUP.md)，升级和旧数据兼容见[升级说明](UPGRADING.md)。
