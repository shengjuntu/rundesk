# 轨迹阅读、耗时分析与问答

从会话的“轨迹”进入共同调试工作台，先按轮次阅读，再按需核对步骤、模型通信和原始证据。所有视图共享固定会话、轮次与宿主事件上界；读取历史不会控制原任务。下文依次说明定位方法、耗时和独立问答，以及阅读器的分页与内容边界。

<a id="trace-diagnosis"></a>

## 智能诊断

打开“轨迹 → 智能诊断”。只有一个可选轮次时自动选择，多轮会话先选轮次。页面使用当前宿主事件编号作为上界，包含该事件。跟随、暂停和切换历史快照时，报告与其他面板使用相同范围。记录不足时可先等候新事件或回到实时。

### 从失败信号查到证据

1. 先看“失败信号”，再核对需要关注的记录和证据缺口。每条给出判断依据、下一步建议和复验方法。点击事件编号回看来源，命令可直接打开对应终端，模型通信可查看关联请求。
2. 例如命令以非零码退出且输出提示缺少环境变量时，核对运行身份、配置路径和变量名。避免在追问中粘贴密钥。稍后同目录、同命令重新执行并以 0 退出时，会显示后续事件。仍需核对产物，早先的失败不会被抹去。
3. 单条告警、审批等待或子线程尚未回报不等同于任务失败。多个记录可能描述同一故障，计数表示触发的信号数量。时间先后和关键词只提供排查线索。

诊断使用已保留的步骤与状态。失败输出的关键词匹配仅检查命令输出中可读的部分。模型通信按轮次标签关联，最多检查前 2,000 条，更多记录会标记截断。报告按严重程度和事件顺序展示前 24 条并给出省略数。没有命中规则时仍应验收实际产物。

### 看懂耗时

完整轮次按同一时钟的有效区间拆分为单步骤覆盖、重叠和未覆盖时间。三者合计等于轮次时长。多个步骤并行时，重叠区间只算一次。未覆盖时间可能是排队、启动或尚未采集的工作。模型通信不会再次叠加到步骤耗时。

最长的五个可计时步骤可跳到时间轴查看。单独覆盖指该步骤运行且没有其他已测步骤同时运行的时间，不能直接当作优化后能节省的时间。跨时钟、越界或配对不明的记录不参与轮次覆盖计算。轮次还未结束时只列已知耗时。

### 追问与复验

报告由宿主规则生成，打开页面不会调用模型、重试命令或审批请求。点“准备追问”会暂停跟随，在“摘要与问答”填写问题和证据编号。切换轮次或快照时清空该草稿。确认发送才创建独立诊断会话。Kun 的提议仍需审核，原任务不会因此恢复执行。

离线复验可在源码目录运行 `node scripts/trace-diagnosis-demo.cjs > diagnosis.html`，需要 Go 和 Node.js。打开 HTML 后点击“查看修正前”，对比事件 #6 和完整快照。模拟数据中，7.4 秒的轮次包括 3.5 秒单步骤覆盖、2.2 秒重叠和 1.7 秒未覆盖时间。

<a id="trace-live"></a>

## 实时跟随与历史快照

在会话中打开“轨迹”。顶部显示当前查看的宿主事件编号和可用的事件时间，时间按浏览器时区显示。

| 想做的事 | 操作与结果 |
| --- | --- |
| 看新进展 | 启动中、运行中、等待中或停止中的会话默认实时跟随。已结束的会话默认暂停，可点“恢复跟随”。带历史上界、步骤或证据的链接优先保留检查位置。 |
| 研究一条记录 | 点“暂停跟随”。打开证据、操作明细、翻页或进入 Kun 高级调试也会暂停跟随。任务继续运行。 |
| 只更新一次 | 在暂停或历史状态点“读取最新记录”。界面停在本次最新位置，之后仍需点“恢复跟随”才会自动更新。 |
| 回到失败前 | 点“历史快照”冻结当前画面。按事件时间、编号与方法选一行，或输入属于本会话的事件 ID。每页 20 条。“从头查看”固定在 #0，即第一条记录前。 |
| 追上最新进展 | 在历史状态点“回到实时”。查询保留所选轮次。若该轮尚未开始，可切到“全部轮次”。活动流每页 40 条，命令终端每页 25 条，跟随时展示最后一页，可向前翻页。 |

“会话新增”统计当前上界之后本会话实际保留的宿主事件，包含流式增量和其他轮次。多个会话共享编号，因此不能直接相减。一个命令可能贡献开始、输出、结束等多个事件。折叠操作只改变展示。

浏览器合并约 400 毫秒内的事件通知，并在实时状态约每 2 秒核对一次日志头。暂停和回看时约每 5 秒核对一次新增数量，收到通知也会提前核对。没有新事件时无需重建活动流。隐藏标签页暂停检查，恢复可见后立刻核对。请求失败时保留上一次可读活动页并逐步延长重试间隔，最长 30 秒。会话切换或关闭工作台会取消跟随。

历史范围包含编号小于或等于 `through` 的宿主记录。它不恢复文件系统、模型或 worker 状态。制品的“当前目录”、Kun 当前控制状态及 HTTP 采集设置反映当前环境，独立于历史查询。Kun 内部快照使用独立 `sequence`。从 Kun 高级调试恢复自动跟随会返回会话轨迹。

生成离线演示可执行 `node scripts/trace-files-demo.cjs --live > demo.html`。演示用两轮模拟记录。“停止模拟”控制事件来源，“暂停跟随”只冻结视图。第 18 号事件处命令仍在运行，第 19 号事件才记录失败。

<a id="debug-overview"></a>

## 从任务定位到证据

RunDesk 将执行过程作为可检查证据保存。使用共同的调试工作台检查 Kun 与 Codex；轨迹、HTTP、摘要问答和 Kun 高级面板共享会话与历史范围。Codex HTTP 采集默认关闭，需要在目标会话开启后于下一轮提交应用。内部状态、单步和运行分叉由 Kun 扩展提供。记录反映实际输入输出和控制动作，不推测模型隐藏推理。

<a id="debug-1"></a>

1. 点击会话的“轨迹”进入调试工作台，在轨迹阅读器按 Run 查看输入、回复、工具步骤、审批和异常；按需打开原始证据。
2. 定位失败或空返回步骤，核对工具参数、实际结果与原始事件；缺少结束事件保持未知，不能等同失败或成功。
3. 使用只读调试检查固定宿主事件游标，查看轮次、步骤、异常和统计。分块读取完整事件，避免把预览当作全部证据。
4. 需要模型解释时创建独立诊断会话，固定来源范围；审核建议后再明确发送控制操作，不让分析自动修改原任务。

[直通观测与统一工作台](UNIFIED_DEBUGGING.md) · [共同只读接口与 MCP](DEBUG-SERVICE.md) · [诊断与建议审核](KUN-DIAGNOSIS.md) · [轨迹界面](TRACE.md#trace-overview) · [轨迹阅读器](TRACE.md#trace-reader)

<a id="trace-overview"></a>

## 选择轮次与步骤

点击会话的“轨迹”进入共同调试工作台，检查会话轨迹、时间轴、文件变更、步骤与耗时、LLM 请求/响应、摘要与问答，以及 Kun 高级调试。各视图共享会话、所选轮次和宿主事件上界 `through`；不会通过切换页签悄悄推进历史。Codex HTTP 采集默认关闭，按会话开启后在下一轮提交生效；已有记录保持可查。

轨迹入口首先提供[对话式阅读](TRACE.md#trace-reader)，可按需打开步骤、模型通信和原始证据。

<a id="trace-1"></a>

1. 点击已有会话的“轨迹”，打开“运行轨迹”调试工作台。首次读取固定该会话当前的宿主事件上界；上方可选择轮次。
2. 在“步骤与耗时”按类型、需关注项或脱敏预览搜索筛选。每页显示 20 个步骤，分页由后端结构化查询提供。
3. 选择步骤，查看状态、关联依据、起止来源和预览。缺少开始/结束、轮次身份或唯一配对时明确显示未知和异常信号，不补造成功状态或耗时。
4. 点击“读取完整结构（所有来源事件）”，逐块读取开始、结束及其他来源事件。原始 JSON 文本保留大整数精度；超过页面 32M 字符范围时停止显示并提示，可继续使用来源事件分页。
5. 在“LLM 请求 / 响应”查看通过直通代理实际保留的 HTTP 交互；正文分块、采集上限和完整性判断见 [统一调试与采集](UNIFIED_DEBUGGING.md)。
6. 实时跟随会自动推进历史范围，暂停后可单次读取最新记录。“返回对话”关闭工作台，继续原任务的操作沿用对话入口。

页面搜索只匹配有界预览，不代表全文检索。没有匹配不能证明完整正文不存在该文本。耗时仅在完整、有效的事件边界间提供；并行步骤的耗时合计不等于运行墙钟时间。工具返回成功、模型回复完成和业务目标达成分别判断。

Kun 高级页嵌入原 DevTools 面板，历史事件也受共同 `through/runId` 限制。当前 worker 控制状态独立更新；选定历史快照不改变控制目标，控制仍检查当前 run/revision。宿主事件 ID 与 Kun worker sequence 不能互换。

<a id="trace-artifacts"></a>

## 制品追踪

从会话打开“轨迹 → 制品追踪”。“版本记录”按采集记录从新到旧排列，左侧列出路径、变化类型、记录时间和已知大小。右侧显示完整路径、轮次、摘要、来源及可执行的核对操作。每页 40 条，搜索在服务端分页前执行。

### 查同名版本

1. 选择“全部轮次”，按文件名或路径搜索。不同目录下的同名文件分别记录。
2. 点“查看同路径记录”只看这一条工作区相对路径。序号按当前轮次范围内的变更记录计数，包含移除记录。覆盖时显示前后两个 SHA-256。移除时只保留变更前摘要。新一轮未改变内容的文件不会新增版本。
3. 点“核对当前文件”。相同路径的新文件即使长度相同，也需内容与所选摘要相符才提供下载。下载时重新核验，将本次读取的内容暂存后发送，完成即清理。若文件已被替换、已移除或无权限，不会退回普通路径下载。
4. 单独点“当前目录”可按原有文件权限读取会话目录中现在存在的文件。此视图独立于快照和轮次，最多 1,000 项。点“查找版本记录”回到已选历史范围。没有记录时可选“全部轮次”再查。

### 核对是哪一步生成的

- **已核对步骤** 表示同一轮中有唯一一次成功的写入，调用边界完整、身份可配对、完整路径及内容摘要均匹配。可查看活动流、步骤详情、文件变更、时间轴及原始事件。反向可以从活动流、步骤或文件变更点“查看关联制品”。
- **来源未确认** 表示缺少可核对的步骤。清单仍可证明这一轮发生了内容变化。只有路径相同、缺少完整内容或多次写入都匹配时，相关步骤只供排查。命令文字、回复链接、文件名及时间接近都不足以认定来源。
- **已移除** 表示轮次开始时有该路径，结束时已不在普通文件清单中。它不能证明是谁删除了文件。
- **旧版记录** 仅采用已保存的完成清单和匹配的宿主运行结束或 Kun 完成事件。旧版没有独立采集时间，可能缺少大小或变更前摘要。恢复扫描、未完成采集和当前目录不会补写为过去的产物。

制品范围为 `outputs/<sessionId>/`。开始和结束时比较内容摘要。两个边界之间生成后又删除的文件、同一轮内多次覆盖的中间内容、初始与最终内容相同的写入都不会产生新的版本记录。保留的是元数据，原文件仍由工作区管理。单次清单最多 1,000 个普通文件，单文件最大 512 MiB。应用的自动采集还有 512 MiB 总量限制。超过范围可能缺少该轮清单。文件操作与运行事件仍可从原轨迹查询。

Codex 的 `fileChange` 可用完整新增文件内容或已记录的 SHA-256 校验。Kun 的 `write_file` 可用完整写入内容，`edit_file` 可用返回的 SHA-256。仅有局部补丁无法重建完整文件时，仍可检查同路径操作。当前未针对任意 Shell 命令解析生成物。

### 快速验收

在 `--demo` 实例新会话中发送“制品追踪”。结束后，`summary.csv` 能跳回对应写入和补丁，`demo-report.md` 没有文件补丁，仍会列出并标为“来源未确认”。离线示例还包含覆盖、移除和 Kun 记录。示例用模拟核对结果，实际下载仅在运行程序中提供。

<a id="activity-stream"></a>

## 活动流与只读命令终端

打开“轨迹 → 会话轨迹”。选择轮次后，“全部活动”“命令”“其他工具”和“需关注”各自显示当前匹配的原始记录数。执行失败、审批等待、记录缺口和预览截断都可在“需关注”中排查。默认每页 40 条，“追加下一页”可以连续检查最多 200 条。翻页会替换当前列表。筛选、搜索与折叠只作用于已加载记录。

### 怎样判断两次调用能否折叠

同一轮次中，连续成功且输入一致的命令或受支持的工具调用可以折叠。命令比较命令行、工作目录等输入。Kun 工具、MCP 和动态工具比较名称和记录的参数。身份还包含来源、原生线程和轮次标识。失败、取消、审批、缺少边界、存在歧义和预览不完整的记录单列。隐藏一条消息或通信记录也不会让它前后的调用变成连续调用。

组头列出次数、累计耗时和显示结果有无变化。累计耗时是每次已记录时长之和，调用重叠时会超过实际经过的时间。点组头可逐次核对输出和证据。组头的“在终端查看”打开最后一次，组内按钮打开指定的一次。关闭“折叠重复操作”可恢复逐条查看，输入搜索词也会直接显示匹配的原始调用。源事件和统计均保持原样。

### 从失败命令查到来源

1. 打开“命令终端”。每页 25 条，按当前页的命令或目录筛选，点“需关注”检查失败或有缺口的命令。命令查询先筛选再分页，活动流的页面位置不会限制可查的命令。
2. 查看工作目录、状态、退出码、耗时和输出。退出码缺失时显示横线，空输出与未记录输出分别标注。Codex 通常保留合并输出。Kun Bash 若有 stdout 和 stderr 则分区显示，两个区之间的先后顺序不代表写入顺序。
3. “查找输出”在已显示的文本中按字面匹配，用 Enter 或 Shift+Enter 跳转，最多标记 2,000 处。可切换换行，复制当前命令或已加载输出。界面移除 ANSI 颜色并将控制字符转为可见文本。复制前请留意自由文本中可能含有敏感信息。
4. 点“检查步骤”“定位时间轴”或来源事件编号核对证据。Kun 有 worker 序号时可进入对应快照。“返回活动流”按步骤 ID 找到原始记录，必要时翻页并展开折叠组。切换轮次或读取最新记录会重置旧命令列表。
5. 预览每条输出最多 12,000 个 Unicode 字符。需要长输出时点“从来源补齐”，按块读取同一历史上界内可验证的结束事件。此操作限 524,288 个字符的来源 JSON 和每个输出流 10,000 行。超过限制请通过事件编号分块核对。执行端已截断的内容无法恢复。若只找到增量片段，会保留部分输出提示。

命令终端仅查询已记录的执行证据，没有命令输入、重新执行或写操作。暂停期间可单次读取最新记录或恢复跟随。在 `--demo` 实例中发送“活动流”，可以看到五次成功查询、一次缺少 MODEL_ENDPOINT 的失败检查和一条长输出。这些命令均为模拟记录。

<a id="trace-timeline"></a>

## 用时间轴定位一次停顿

1. 打开“轨迹 → 时间轴”，选择一轮执行。只有一轮时自动选中。多轮会话也可以先在“会话轨迹”里选好轮次，再切到时间轴。
2. 查看总耗时和当前时钟。Kun 执行、宿主日志和模型通信分别显示，每条时间轴从本时钟最早可见时间开始。总耗时使用后端同一时钟的运行边界，缺少有效边界时显示未知。切换时钟后，三个快捷入口和下方清单都随之变化。
3. “最慢完整区间”按完整区间的耗时排序。“需关注”筛出失败、拒绝、缺少边界或证据不全等活动。“最长记录间隔”列出同轮、同一时钟下相邻保留事件之间最长的五段正间隔，斜线标记可能与模型或工具执行重叠。两条记录相隔两分钟只说明期间没有新的同钟记录。缺少模型结束记录时，界面保留“未知”，也不推断超时原因。
4. 点击色条、点状标记或清单行。用“放大此处”聚焦，拖动滑块平移，用“全程”复位。短活动在同一像素重叠时，可以从清单逐项选择。并行活动按泳道分行，超过六层的部分共享最后一行。
5. “参数与结果”按需读取步骤预览。“检查步骤”进入已有检查器。来源事件的 `#` 编号打开宿主记录，`Kun #` 编号打开 worker 快照，通信编号打开对应的 HTTP 或 WebSocket 证据。只有已采集并关联到本轮的通信可见。
6. 时间轴读取现有 `activity`、`observations` 和 `statistics` 查询。每次每类明细最多读取四页，每页最多 200 条。“仅显示已加载部分”表示排名和计数仍可能改变，点击“继续加载”可补齐。切换轮次或历史范围会取消以前的请求。

### Kun 高级调试

只有 Kun 会话显示该页签。Network 查看模型、工具和 MCP 调用。Elements 查看上下文与快照，Performance 查看用量，Application 查看 MCP，Layers 查看模块，Console 支持结构化查询，Sources 展示当前状态和控制。

固定到其他历史轮次时，当前运行的控制不可用。在“全部轮次”中查看另一轮的快照时，先点击“检查当前控制状态”再查看可用动作。控制请求携带运行 ID 和当前状态版本。worker 离线时仍可阅读宿主保留的调用记录，快照和控制取决于 worker 可用性。

<a id="trace-agents"></a>

## 多 Agent 协作轨迹

<a id="thread-topology"></a>

### 检查线程关系与最长等待

在“轨迹 → 协作轨迹”点击“线程拓扑”。每个节点是一个观察到的线程。箭头取自委派调用，实线表示明确的发送者，虚线表示由事件上下文推定的发起方。发送消息、恢复线程和等待回报只列在关联调用中。委派深度按已知委派链的边数计算。最多绘制前 128 个线程，调用统计以本次加载的调用为准。

点选线程检查最新回报，点击等待排名或耗时条跳回对应调用。若在动态回放中打开，播放器会暂停，拓扑只使用播放位置及之前已出现的记录。点击关联调用会定位至该调用的首个可见事件。

“最长等待”和“调用并发峰值”只计算可配对且有开始与结束时间的调用。一次等待可能同时等多个线程。要分析任务执行关键路径、排队和并行效率，请看协作页的[执行拓扑](COLLABORATION.md#execution-topology)。

用 `node scripts/trace-files-demo.cjs --topology > topology.html` 生成离线示例。在浏览器打开后先检查七项模拟任务，关闭弹窗即可进入四线程会话示例。示例不访问网络，也不读取本地会话。

<a id="trace-playback"></a>

### 逐步回看一次执行

在“协作轨迹”中点击“动态回放”，从已加载的首个协作事件开始。回放使用本轮已加载的全部调用，暂时放下线程和状态筛选。点击“退出回放”恢复原来的筛选与选中项。已知要查看的事件时，先选中它，再点“从此处回放”，画面会暂停在该事件。

| 操作 | 效果 |
|---|---|
| 播放、暂停 | 从当前位置继续。到最后一帧自动停止，再次点击可从头播放。 |
| 上一步、下一步 | 按宿主事件号移动一次。点击已显示的事件列或左侧列表也会暂停并回到该事件。 |
| 进度条 | 拖动定位。进度条获得焦点时，左右键单步，Home 与 End 到达首尾，空格切换播放状态。 |
| 倍速 | 可选 0.5×、1×、2×、4×。1× 每 1.4 秒切换一次，真实时间戳按记录显示。 |
| 打开来源 | 切回完整快照中的原始事件。回放暂停，返回同轮协作页保留位置。 |
| 切换轮次或刷新快照 | 清理旧图和计时器，按新范围重新读取。切换调试页签或隐藏浏览器标签页会自动暂停。 |

**示例。** 离线演示中第 11 步（#26）显示两条线程同时报告运行中。前进一步到 #27，只有研究线程返回结果。再退一步，结果、结束事件和最终耗时都应消失。图上保留最近 12 个事件，可用进度条在全部已载入记录中定位。

回放使用宿主日志中的每次协作开始和结束记录，覆盖总览省略的空返回。多个调用可能交错，按单条事件编号排序。开始时还没有接收线程标识的委派先显示发起方，后面收到标识再画出接收方。没有结束证据时只提示尚未观察到结束。旧版合并预览只在最后一条来源事件处显示一次。超过首批 100 次调用时，可先在总览中继续加载。

这里的播放只改变浏览器中显示的历史片段，不会调用模型、重试工具、恢复任务或建立实验分支。

### 查清谁在等谁

打开会话的“轨迹 → 协作轨迹”，选一轮有 Codex 协作事件的执行。横向按宿主事件号排列，纵向每行一个线程。委派、发送、等待、恢复和关闭指向接收方。状态与结果按有明确关联的回报方向显示。没有明确接收方的状态只保留标记和详情。左侧的最近回报取自本轮已加载记录，可能晚于当前选中的事件。

1. 点线程名或用“全部线程”聚焦一条分支。主 Agent 后的星号表示按已加载的委派关系推定。只有唯一的委派发起根线程才显示星号。缺少显式发送方而使用上下文线程时，连线为虚线。
2. 点选等待事件。详情同时保留开始和结束两组证据。若等待 A、B，结束时只收到 A 的状态，B 会标为“本次等待未见回报”。后续 B 的结果请查看下一次回报。调用完成只描述本次工具调用。
3. “并行回报”要求同一条事件中至少两个不同线程明确报告 `running`。图中等距排列的列不能用于估算执行时间。调用耗时取自原步骤的两个已观测边界。需要比较已记录调用区间时，点击“定位时间轴”。
4. 点“需关注”找出失败、记录不全或部分回报。点来源事件号打开原始记录，点“检查步骤”查看步骤参数和状态。回到协作轨迹可继续浏览。暂停期间的快照保持固定。

### 记录范围

视图在打开时读取 `kind=steps&type=collabAgentToolCall`，固定会话、轮次和 `through`。每次最多读取 4 页，每页 25 个调用，更多记录通过“继续加载”获取。关系图每屏最多 12 列，跨页选择保留目标。切换轮次会取消原查询并清空旧记录。

步骤可携带 `collaboration` 数组。每个元素按 `eventId` 和 `phase` 保存发起线程、上下文线程、显式接收线程、指令预览和线程回报。单次事件最多保留 32 个接收方和 32 个线程状态，标识符超过 256 字节时舍弃，指令最多 1024 个字符，回报消息合计最多 2048 个字符、每条最多 768 个字符。预览截断时请核对来源事件。旧服务仅提供合并预览时会显示提示。未记录协作事件的 Kun 工具调用不会生成委派关系。

跨会话的协作请在[协作页](COLLABORATION.md)按任务 ID 检查。该页面的动态回放读取独立的调度状态历史。

### 本地体验

使用 `./bin/rundesk --demo --data ./demo-data` 启动独立模拟服务。在模拟会话中只输入“协作轨迹”，完成后打开同名视图。该场景包含两名接收方、一次嵌套委派、部分回报、复核失败及恢复。也可用 `node scripts/trace-files-demo.cjs --agents > agents.html` 生成离线示例。打开示例后可在“动态回放”和右上角的“委派树回放”之间切换。两者使用合成数据，均无需真实模型。

<a id="trace-files"></a>

## 文件变更

从“轨迹 → 文件变更”选择一轮。也可以从会话记录或时间轴的文件修改步骤点击“查看文件变更”。Kun 的时间轴先点“参数与结果”确认工具，再进入文件页。切换页签保持同一宿主事件上界。暂停跟随后可固定检查位置。

1. 搜索完整路径或其中一部分。左侧清单按记录里的原路径精确归组。不同目录下的同名文件、相对路径和绝对路径分别保留。移动记录显示目标路径。路径缺失时单独列出。
2. 默认查看该文件最后一条已载入记录。使用“变更历史”选择具体操作，核对状态和步骤 ID。“需关注”包含失败、记录不全或存在异常信号的文件组。“有差异”包括补丁和替换参数。
3. “合并”与“并排”切换显示方式。“仅看变化”隐藏未变的代码行。补丁的行号来自统一差异格式中的 `@@` 标头，片段缺少标头时保留空行号。增删数只统计当前未截断的记录补丁，重复修改同一行可能出现多次。状态为失败的补丁只能用来核对尝试内容。
4. “定位时间轴”和“检查步骤”使用同一个步骤 ID。宿主事件编号打开证据抽屉，Kun 序号打开相应快照。步骤尚未加载时可点击“继续加载”。
5. 预览被截断时，点击“从来源补齐”按顺序读取本步骤保留的开始和结束事件。界面检查所属会话、运行标识（如有）、事件号、调用或条目标识及分页游标。来源引用被截断时可逐条查看证据。

| 记录来源 | 可见内容 | 解释边界 |
| --- | --- | --- |
| Codex `fileChange` | 原始变更路径、操作类型、移动目标、`diff` 或 `patch` | 只有路径时不补造差异。拒绝、失败和缺失结果单独标明 |
| Kun `write_file` | 请求路径和写入参数 | 不推断旧文件内容或是否新建 |
| Kun `edit_file` | `edits[].oldText` 与 `newText` | 显示请求中的替换片段，不推断全文件行号 |
| 其他操作 | 在会话、时间轴或步骤页查看命令、工具和回放 | 回放和复用结果不计入新写入。Shell 命令、外部工具和未保留事件可能有其他文件影响 |

### 数据与显示限制

文件页使用 `kind=steps` 按类型和轮次分页。每批最多四页，每页最多 50 个候选步骤。Kun 按工具步骤翻页，再筛出明确的文件调用。搜索和计数覆盖已加载部分，长轮次需要继续加载。固定快照和切换轮次时保留宿主原有的查询权限，浏览过程仅发起读取。

补齐使用 `kind=event`，按 Unicode 码点每块最多 16,000 个字符，每步合计上限为 2,097,152 个字符。最多补齐 4,096 项路径变更或替换。超过 50,000 个换行符的内容改用来源事件分块查看。代码视图每页最多 240 行。结构化脱敏沿用后端规则，自由文本可能包含敏感内容，分享前需检查。

本页没有读取当前工作区或 Git 历史的操作。路径数指已记录的操作目标，不能据此推知最终工作区差异。

<a id="trace-reader"></a>

## 对话式阅读与证据抽屉

The trace entry point now opens a reading view over the unified observation
model. The existing step inspector, HTTP/WebSocket inspector, analysis panel and
capability-gated Kun controls remain in the same dialog and share its history
cursor. No agent source, task execution or observation storage changes are
required for this view.

<a id="reader-1"></a>

- The round outline selects a run from its original user request. On narrow
  screens it starts collapsed. The existing project/session navigation is reused.
- User input and assistant messages are readable in chronological order. Tool
  start/end records form one action using the existing lifecycle projector.
  Tool arguments/results and recorded reasoning start folded. Failures, pending
  approvals and incomplete lifecycle records are expanded and marked.
- Text blocks over 4,000 characters show an 800-character excerpt with an
  explicit expansion control. Expansion uses already-loaded text, does not query
  the model, and is distinct from a source-content truncation warning.
- Markdown headings, lists, tables and code are rendered with DOM nodes; HTML is
  literal. Only HTTP(S) text links are active. Images and files are source paths,
  not auto-fetched copies. Native diffs show added/removed lines.
- Evidence opens on demand. The drawer shows source identity, clocks,
  associations, completeness, and references to original journal records.
  Each event is read in 4,000-character pages. Exact JSON integers are retained.
  HTTP references open the existing byte-preserving transport inspector.
- Network records can be shown in the reading view but remain independent of
  runtime actions. Sharing a run or timestamp does not prove a model-call match.
- Inspection is read-only. To approve, resume, step or otherwise control a task,
  use the existing supported controls; browsing cannot issue those operations.

<a id="trace-2"></a>

## 耗时分析

耗时分析沿用选定会话、轮次和固定事件上界。有效的开始与结束记录才能给出完整区间；缺少记录、无效时钟或无法配对时显示未知，不把它们当作零时长。

“本轮总耗时”使用宿主 `run/input` 到已记录终态的完整区间，包含提交后、原生执行开始前的等待。只有原生 `turn/started` 边界时，界面标为“原生执行区间”；只有 Kun worker 起止记录时标为“Kun 执行区间”。后两者不包含宿主启动前的等待，不能当作完整用户等待时间。`clock`、`startMethod` 和 `endMethod` 声明区间依据。

已知步骤耗时回答“记录中的各类步骤用了多少区间时间”。步骤可能并行、嵌套或重叠，因此步骤耗时合计不是整轮总耗时，也不是 CPU 时间。模型运行步骤与 HTTP／WebSocket 观测是不同证据来源，不把两者相加冒充执行时间。

步骤列表可选择记录顺序、耗时从长到短或从短到长。排序先覆盖完整筛选结果，再分页；没有完整耗时的步骤排在已知区间之后。统计返回最多十个最慢运行步骤及按类型的工作量。相同轮次与 `through` 下的查询结果可复查。恢复跟随或读取最新记录会纳入后续事件。

`kind=statistics` 响应的 `data.timing.runs` 中，`durationMs` 只表示依据已声明来源的完整、有效同钟区间；进行中轮次可返回 `observedElapsedMs`，它是同一时钟中已保留事件的跨度，不是“当前时间减开始时间”。`byType` 和 `knownWorkDurationMs` 汇总已知运行步骤工作量，`withoutCompleteDuration` 计入未知区间，`pointSteps` 单独计数。HTTP／WebSocket 观测不计入该运行步骤汇总。

整轮区间按所选轮次和固定 `through` 展示，不受步骤类型或预览搜索过滤影响；按类型工作量和最慢步骤则属于当前步骤筛选范围。

调试查询新增 `sort=recorded|duration_desc|duration_asc`，仅用于 `steps` 和 `issues`。默认仍是记录顺序，不改变已有客户端的分页语义。

<a id="trace-3"></a>

## 创建独立诊断

在“摘要与问答”先选择轮次，再输入问题并点击“创建诊断并发送问题”。统计摘要来自相同后端步骤查询；模型问答会创建独立 RunDesk 会话，固定原会话、所选轮次和事件上界，然后通过只读工具按需读取证据。模型用量计入诊断会话，不将分析问题追加到原业务线程。

正常模式的 Codex 轨迹问答使用环境设置中的专用 Kun 维护助手，并保存原实例、工作区、轮次和游标的 `traceOrigin`；不把问题追加到原应用任务。诊断使用独立目录与只读 trace 工具，禁用写文件和 Bash，不续跑原业务任务。缺少 Kun 配置时仍可直接查看原始轨迹。Demo 和保留研究调用的边界见[内部维护](MAINTENANCE.md)。

| trace 工具 | 用途 |
| --- | --- |
| `trace_list_runs` | 来源快照内的轮次和状态 |
| `trace_find_steps` | 筛选步骤预览 |
| `trace_get_step` | 步骤详情与原始事件引用 |
| `trace_read_event` | 脱敏事件 JSON 的 Unicode 分块 |
| `trace_find_issues` | 确定性异常信号 |
| `trace_statistics` | 步骤计数与已知耗时统计 |
| `trace_propose` | 有证据引用的建议，不执行控制 |
| `trace_list_llm_requests` | 已保留模型请求的结构化列表 |
| `trace_read_llm_request` | 模型请求元数据及精确字节分块 |

工具只接受固定查询参数，不开放任意 SQL、shell 或数据库写入。日志、工具输出和模型正文属于不可信证据，不能当成诊断指令。回答应引用会话及宿主事件 ID，区分记录事实、推断和缺失数据。

原会话新增记录不改变已创建的诊断依据。需要更新依据时，从原会话工作台显式读取最新记录，再创建诊断。给原任务发送补充指令、停止或批准工具属于独立执行操作，不由只读查询触发。

<a id="trace-4"></a>

## 容量与来源

生命周期重建最多读取 20000 条记录、64 MiB，单条非模型观测事件最多 8 MiB。超限报错，不返回部分统计冒充完整结果。诊断快照导出另有限制：最多 100000 条事件、128 MiB 总载荷；`llm/exchange` 可以超过通用单事件 8 MiB 上限，使用专用字节分块查询。

普通会话事件订阅对大型 `llm/exchange` 返回 `payloadOmitted: true` 和 `readWith: llm_request` 的清单，避免把完整模型正文反复推到对话；原始数据库记录保留。历史未采集的数据、被删除的来源和未经过代理的调用不能通过摘要补回。真实模型分析质量及业务效果需要实际任务验证。

<a id="reader-2"></a>

## 阅读投影接口

`GET /api/v1/sessions/{id}/debug/query?kind=transcript&through=99&runId=...&offset=0&limit=40`

The response uses the same DebugService authorization and fixed snapshot as
`activity`. Its entries carry the canonical `observation.Activity` plus a role,
display title and bounded blocks. Storage remains the event journal. This is a
reading projection, not another source of truth or a full model transcript.

The API defaults to 20 entries, caps requests at 50, caps content at 12,000 Unicode
characters and 32 blocks per entry, and caps source reads at 16 MiB per page. The
browser reads 40 activities at a time, optionally appending up to 200 entries.
The terminal reads 25 commands per page. Missing, bounded and partial content
are disclosed separately through `contentUnavailable`, `contentTruncated` and
`contentPartial`. Original saved evidence remains accessible through its existing
read APIs and their limits.

Open Codex message/reasoning deltas are scoped by exact native identifiers and
the same history cutoff. Completed items use their retained native content.
Host input/native input echoes are deduplicated only where retained content is
known to match. Kun plan/act calls retain their distinct purpose and native IDs.

<a id="reader-3"></a>

## 阅读器的内容边界

- Live following advances the host cursor. Pause or inspect evidence to freeze it.
  Use **Read latest records** for one update, or resume automatic following.
- Search covers loaded content on the current page. It is not global full-text
  search. Pagination remains available when the display filters hide a page.
- Content is structurally redacted under the existing policy; arbitrary natural
  language is not a universal credential detector.
- Child-agent trees are not inferred from message order or timestamps. No new
  hierarchy is asserted without explicit native relationships.
- Images/files remain references. This version does not render external image
  URLs, execute Mermaid/HTML, or fetch linked artifacts automatically.
- Transcript display does not add token counters from different observation
  channels or calculate billing.

<a id="reader-4"></a>

## 阅读器验证入口

- `scripts/trace-reader-ui-test.cjs`: DOM-only safety, folding, pages, fixed
  cursors, lazy evidence, stale responses and teardown with JSDOM.
- `scripts/unified-debug-ui-test.cjs`: actual Chromium with explicit service
  fixtures; trace and narrow layout plus legacy step, HTTP/WebSocket byte paging,
  historical Kun control protection, one dialog and read-only inspection.
- `internal/tracequery/transcript_test.go`: retained Codex/Kun fixtures, native
  pairing, snapshot boundaries, content limits/redaction and exact identifiers.
- API/service tests cover selector validation, capability exposure and ownership.

The browser fixture is not a live provider run. Screenshots used for development
are not shipped as session evidence.
## Kun 调试与研究复用

<a id="debug-2"></a>

### Kun 内部调试

工作台中的 Kun 高级面板保留原 DevTools 的 Network 调用证据、Elements 上下文与快照差异、Sources 暂停/单步/补充指令、Performance 用量、Application MCP、Layers 模块及 Console 结构化查询。进入此面板会暂停宿主跟随。可单次读取最新记录，或切换历史快照。“检查当前控制状态”用于当前 worker 状态，不能把它当成历史快照。控制需要当前运行和状态 revision；单步/继续不绕过审批、预算或检查点守卫。

[断点与 Console](KUN-DEBUG.md#kun-controls) · [调用证据与快照](KUN-DEBUG.md#kun-inspection) · [控制与模块面板](KUN-DEBUG.md#kun-panels) · [安全检查点](KUN-CHECKPOINTS.md)

<a id="debug-3"></a>

### 回放与验证改动

- 离线实验保存不可变来源和记录层编辑，不改原始执行证据。
- Hybrid 从安全检查点建立独立分支，重新调用模型，工具仅严格回放；录制未命中即停止。
- Live 从固定预览明确启动真实工具执行；不保证可撤销外部副作用。
- 单条工具结果假设另存替换和实际使用证据，原录制保持不变。
- 同基线对照分列继承与新增用量、真实与回放工具；缺失不按零。固定文本规则或产物规则生成不可变评分报告，评分高不自动等于业务有效。

[分叉](KUN-FORKS.md#runtime-forks) · [工具结果假设](KUN-FORKS.md#tool-hypotheses) · [对照](KUN-FORKS.md#branch-comparison) · [规则评分](KUN-EVALUATION.md#branch-scoring)

<a id="debug-4"></a>

### 将调试成果复用到业务

K4 从成功案例参数化工具轨迹，记录适用范围与失败条件。候选使用独立任务集验证，通过门槛后才可启用到指定应用；快速路径沿用审批、预算和动作账本，偏离守卫后回退动态执行。已完成的相同副作用在同一回退运行中复用，结果未知时不自动重做。

固定配对重复采样、产物规则及文件初始化为质量和效率比较提供证据。独立文件目录不等于进程/网络隔离，且当前禁用 Bash/MCP，隔离候选不直接晋升共享应用。业务收益需在实际任务集确认。

[K4 使用](KUN-K4.md) · [任务集](KUN-EVALUATION.md#task-sets) · [重复对照](KUN-EVALUATION.md#repeated-benchmarks) · [产物规则](KUN-EVALUATION.md#artifact-rules) · [独立目录](KUN-EVALUATION.md#evaluation-fixtures)
