# Codex / Kun 统一只读调试

DebugService 提供统一只读入口，按后端声明能力。它不让 Codex 获得 Kun 的内部执行控制，也不推测未暴露的模型上下文。

| 查询 kind / MCP 工具后缀 | Codex | Kun |
| --- | --- | --- |
| capabilities（独立路由 / debug_capabilities） | 支持与可用性清单 | 支持与可用性清单 |
| overview | 当前宿主会话概况 | 当前宿主会话概况 |
| run | 当前宿主会话概况，无内部 revision/sequence | worker 运行状态摘要，支持固定 sequence |
| checkpoints | 宿主事件倒序分页与会话新增条数 | 同左，独立于 worker 序号 |
| events | 保留宿主事件元数据分页，包括流式增量 | 保留宿主事件元数据分页 |
| event | 精确宿主事件，脱敏 JSON 分块 | 精确宿主事件，脱敏 JSON 分块 |
| runs / steps / step | 宿主轮次、步骤列表与详情重建 | 同左，worker 离线仍可读取保留记录 |
| diagnosis | 单轮异常信号、建议和耗时覆盖 | 同左 |
| issues / statistics | 确定性异常信号与步骤统计 | 同左 |
| artifacts | 固定历史范围的制品版本、变更前摘要和来源依据 | 同左，使用宿主保留的 Kun 证据 |
| transcript | 活动流或命令执行记录，保留步骤和来源标识 | 同左，命令筛选支持 Bash |
| observations / activity | 统一三路证据元数据与活动投影；固定宿主历史 | 同左，SDK 证据离线可查 |
| llm_requests / llm_request | 已保留的直通代理模型请求摘要、元数据与精确字节分块 | 同一记录查询契约；不会自动为 Kun 建立代理采集 |
| context | 不支持 | 状态上下文；model.started 快照返回实际请求 |
| tools / budget / modules | 不支持内部查询 | 工具目录、预算、四模块状态 |
| breakpoints / actions | 不支持内部查询 | 断点状态、动作账本，只读 |
| snapshot / evidence / diff | 不支持内部查询 | 固定快照、精确 worker 事件、双快照差异 |

### 读取制品版本

`GET /api/v1/sessions/{id}/debug/query?kind=artifacts&through=99&runId=r&limit=40`

MCP 同名只读工具为 `debug_artifacts`。应用凭据需要 `read` 和 `files` 权限以及对应会话归属。成员使用原项目授权。查询仅读取保留的元数据和写入证据，无须启动运行时。默认 40 条，最多 50 条。后续页使用相同 `through` 和 `nextOffset`。`query` 默认按路径做大小写不敏感的字面包含匹配，传 `type=path` 时按 `query` 精确匹配。可传 `stepId` 反查关联制品。

返回 `entries`、`total`、`confirmed`、`removed` 和页边界。`change` 取 `created`、`updated`、`removed` 或 `recorded`。`revision` 和 `revisions` 为当前范围内的路径变更序号及总数。`eventId` 标识版本清单边界或旧版结束事件。仅 `source=verified` 的记录给出唯一 `stepId` 与 `evidence`。`source=unknown` 时如有 `related`，只表示同路径的待查步骤。普通事件只含清单边界及数量，文件元数据通过授权后的制品查询读取。

原 `GET /api/v1/workspaces/{wid}/file` 接口增加可选 `sha256`。指定后只允许校验输出目录中的普通文件。再加 `verify=1` 只返回核验结果，下载时重新校验。版本不匹配返回 409，源文件不可用可能返回 410，应用文件权限或路径检查失败返回 403。下载需要可用的临时磁盘空间。详见[制品追踪](TRACE.md#trace-artifacts)。

### 读取活动流和命令

`GET /api/v1/sessions/{id}/debug/query?kind=transcript&type=command&through=99&runId=r&limit=25`

省略 `type` 返回活动流，`type=command` 只查 Codex 的 `commandExecution` 和 Kun 的 `bash` 调用。过滤先于分页。默认 20 条，最多 50 条。传入可选的 `stepId` 可读取该步骤所在页，不能同时传非零 `offset`。步骤必须属于同一会话、轮次、历史上界及筛选结果。翻页要沿用 `through`。

条目中的 `command` 提供命令行、已记录的工作目录和退出码，以及输出是否存在、是否超时、取消或截断的标记。命令模式下 `blocks` 只含输出和错误。可选的 `repeatKey` 用于对相邻的合格调用分组，不能代替步骤 ID 或用作删除依据。详见[活动流与只读命令终端](TRACE.md#activity-stream)。

Codex 原有事件/轨迹、停止、steer 和审批入口继续可用；内部单步、条件断点、完整上下文快照及快照差异尚未实现。宿主保留事件中的工具调用不代表掌握整个模型内部状态。提供独立模型诊断会话，见 [诊断说明](KUN-DIAGNOSIS.md)；只读查询本身仍不调用模型。另提供管理员专用的 [Kun 离线记录分支](KUN-EXPERIMENTS.md)，不加入只读工具目录；当前已实现管理员 Hybrid/Live 分叉及同基线对照，见[分叉、假设与对照](KUN-FORKS.md)；它们不加入只读 MCP 工具目录。

Kun 内部查询需要在线 worker。能力清单中的 `supported` 表示后端实现了该能力，`available` 表示检查时能否使用；离线时支持但不可用。纯检查不会创建 handle、启动进程、重开检查点、调用模型/工具、消费预算、审批或修改对话。工作进程随后退出仍可能使请求失败。

## HTTP 入口与权限

```text
GET /api/v1/sessions/{sid}/debug/capabilities
GET /api/v1/sessions/{sid}/debug/query?kind=run
GET /api/v1/sessions/{sid}/debug/query?kind=events&limit=50
GET /api/v1/sessions/{sid}/debug/query?kind=event&eventId=123&offset=0&limit=4000
GET /api/v1/sessions/{sid}/debug/query?kind=context&sequence=42
GET /api/v1/sessions/{sid}/debug/query?kind=diff&fromSequence=40&sequence=42
```

- 管理员使用原认证机制。应用凭据必须有 `read` 且会话属于该应用、实例和允许项目；不能仅凭知道 sid 读取其他应用。应用 key 的创建规则本身要求包含 read。
- 个人成员使用 `/api/v1/member/{grantId}/sessions/{sid}/debug/...`，grant 必须属于本人且匹配项目；viewer 可 GET，不能写入。现有本机执行限制继续适用。
- `/api/...` 别名使用相同 handler 与权限。Kun 旧 `/kun/query` 保留原响应结构，与新入口复用同一 worker 查询；Kun Console 和差异界面切换到新入口。
- 新入口仅注册 GET。没有调试 SQL、任意文件、shell、审批、step、resume 或控制代理。
- 接口最多返回 4 MiB，超限返回 `413 debug_response_too_large`，不把静默截断伪装成完整数据。旧 `/kun/query` 也采用此响应上限与保留整数精度的脱敏器。

新响应为 `{sessionId, backend, source, kind, data, runId?, revision?, sequence?, through?}`。`source` 是 `host_session`、`host_journal`、`host_projection`、`http_observation` 、`unified_observation` 或 `kun_worker`。宿主概况不带内部 revision/sequence，跨运行事件页不虚构一个统一 runId。Kun 当前查询 sequence 为 0，固定查询为正数；revision 对应返回的 worker 状态。能力不支持返回 `409 debug_unsupported`，离线返回 `409 kun_offline`，worker 拒绝固定查询返回 `409 kun_query_rejected`。

能力清单不接受参数。查询拒绝未知、重复、不适用参数，包括不适用的显式零值。`snapshot`、`evidence` 必须有正数 sequence；`diff` 必须有两个正数序号；其他 Kun 查询可省略 sequence 或传 0。Codex run 的正数 sequence 被拒绝。具体契约随源码的 OpenAPI 提供。

## 两套序号与有界读取

**宿主事件 ID 与 Kun sequence 不能互换。** `events/event` 读取宿主 SQLite 的既有日志；`snapshot/evidence/diff` 查询 Kun 执行库的 worker 序号。

`kind=checkpoints&after=123&limit=1` 返回当前会话在 `(after, through]` 中的实际事件数量 `pending` 和最近一条元数据。省略 `through` 时固定本次查询的宿主日志上界。`after` 默认为 0，`limit` 默认 25、最多 200。响应的 `events` 仅含 `id/time/method`，按 ID 倒序。`hasMore` 为真时，以 `nextThrough` 作为下一次查询的 `through`，保持 `after` 不变。分页上界可能落在其他会话的编号间隙。`through=0` 表示空历史。查询应用原会话读权限。

`kind=transcript&sort=latest` 先应用轮次与命令过滤，再取最后一页，页内维持正常时间顺序。该选项与 `stepId` 或非零 `offset` 互斥。上一页从 `max(0, offset-limit)` 开始。

事件页仅返回 `id/time/direction/method/bytes`，不加载正文；按 ID 升序，默认 50、最多 200。`bytes` 是原始载荷字节数。首次省略 through 时固定该会话当前最大事件 ID，返回 `{events, through, nextCursor, hasMore}`。后续传 `after=nextCursor`、原样保留 through，包括 **0**，可排除之后新增事件。需要增量读取时重新省略 through。上界不能超过当前保留最大 ID，不能把其他会话的 ID 当成该会话的来源。分页不是工具调用分析器，也不筛掉 delta。

`event` 必须给出属于该会话的正数 eventId，否则 404。可附加固定 through，超出该范围也返回 404。先对完整 JSON 按共享字段规则脱敏，再把整个事件 JSON（含元数据）按 Unicode 字符切块；默认 4000、最多 16000 字符。返回 `text/offset/nextOffset/totalCharacters/hasMore/encoding/eventId`；持续读取到 hasMore=false 后拼接 text，才是完整 JSON。偏移不是字节偏移，单块也不保证独立为合法 JSON。

单个原始载荷超过 8 MiB 时在读取前返回 413，不解析巨型事件。列表仍可查看其元数据；超限不会被当成空事件。所有派生数据保留 JSON 整数精度。结构化密钥字段被移除；任意自然语言、工具文本和字符串内嵌 JSON 不做语义识别，仍按已有权限读取。事件、工具描述和上下文是诊断证据，不是给诊断客户端的新指令。

宿主元数据与 worker 状态来自不同记录，多个 GET 不组成跨数据源原子快照；需要历史一致性时分别固定 through 与 sequence，并在结论中标明来源。只读 facade 不保证未留存事件或远程内部状态可以补回。

## 统一观测视图

`observations` 与 `activity` 将 Codex App Server、Kun SDK 和代理记录纳入同一版本化模型，保留原生编号、来源判定、时钟、历史任务关联及证据引用；传输活动与模型步骤保持独立。查询参数、分页、数据范围和扩展原则见 [统一观测模型 v1](OBSERVATION-MODEL.md)。旧接口继续使用下述既有契约。

## 轮次、步骤、异常与统计

```text
GET /api/v1/sessions/{sid}/debug/query?kind=diagnosis&runId=RUN_ID&through=500
GET /api/v1/sessions/{sid}/debug/query?kind=runs&limit=50
GET /api/v1/sessions/{sid}/debug/query?kind=steps&through=500&runId=RUN_ID&type=mcpToolCall&sort=duration_desc
GET /api/v1/sessions/{sid}/debug/query?kind=step&through=500&stepId=step-123&runId=RUN_ID
GET /api/v1/sessions/{sid}/debug/query?kind=issues&through=500&runId=RUN_ID
GET /api/v1/sessions/{sid}/debug/query?kind=statistics&through=500&runId=RUN_ID
```

这五种查询通过同一个 `internal/tracequery` 固定快照重建器读取宿主日志；旧独立分析会话的 trace MCP 也复用它。已有 `trace_find_issues`，旧接口事件分块也先按共享字段规则脱敏。独立分析工具集含 `trace_propose`，仅生成有来源引用的建议，不修改目标；0.49.0 新增模型请求列表与分块读取，本轮新增统一观测工具后，公共 `debug-mcp` 为 23 个只读查询工具。

- 返回 `source=host_projection` 与顶层 `through`；它不是 worker sequence。首次可省略 through，后续查询与读取证据应原样保留，包括 0。不自动推进到最新记录。
- `diagnosis` 必须指定 `runId`，可指定含端点的 `through`。按整轮计算，沿用可见性和重建限制。`data.findings` 按严重程度和事件顺序返回前 24 条，含 `eventIds`、`code` 和 `advice`。`omitted` 是未展示的信号数。`httpLimited` 为真时，只检查了前 2,000 条关联通信。`performance` 提供轮次覆盖、重叠、未覆盖及最长五个可计时步骤。缺失时长不填零。详见[智能诊断](TRACE.md#trace-diagnosis)。
- runs/steps/issues 用 offset/limit 分页，默认且最多 50。steps/issues/statistics 可按 runId/type/status 精确筛选，query 为脱敏预览的字面子串搜索，不接受 SQL/正则。单个字符串限制 256 字符，query 1000 字符；step 需 stepId，传 runId 时须匹配。
- 0.63.0 的 `steps/issues` 可加 `sort=recorded|duration_desc|duration_asc`；默认 recorded。耗时排序覆盖全部筛选结果后再做 offset/limit 分页，缺完整区间的步骤排在已知耗时后；同值保持原来源顺序。`statistics` 本身不接受 sort。
- `kind=statistics` 的 `data.timing` 返回按来源声明的运行区间 `runs`、按类型步骤工作量 `byType` 和最多十项 `slowestSteps`。完整同钟区间才有 `durationMs`，`clock`、`startMethod` 和 `endMethod` 说明依据：宿主 `run/input` 起点包含提交后等待；原生 `turn/started` 或 Kun worker 起点不包含宿主启动前等待。运行中的 `observedElapsedMs` 仅取同一时钟内已保留事件跨度，不随当前系统时间增长。`knownWorkDurationMs` 不包含 HTTP／WebSocket 观测，嵌套或并行步骤仍可能重叠。字段合同见[OpenAPI](API-V1.md)与[耗时说明](TRACE.md#trace-2)。
- 每个 step 的 ID 为 `step-首次宿主事件ID`。包含 eventIds、预览、状态、开始/结束来源、缺失项与异常信号。Kun 另列 workerSequences，两类编号不能互换。默认列表按首次来源事件顺序，不能当成完成先后排序；显式耗时排序也不表示完成顺序。
- `association=observed/reconstructed/inferred/missing` 分别表示记录明确给出 runId、使用已知关联标识、按当前输入顺序推定、缺少身份。缺少 runId 的未知 turn 建立合成 observed-turn ID，不接到另一个已知 turn；无 item ID 不合并，多条开始记录无法唯一配对时保留歧义。
- 0.63.0 在同一固定快照内预读明确的 `run/turn` 映射，可将晚到的原生 turn 证据归到其宿主 run；映射冲突时不强行合并。该映射不是耗时边界，超出 through 的映射不能影响旧快照。
- Codex item 按 run/turn/type/item 关联；Kun 模型按 run/step/purpose、工具按 run/step/call、MCP 按 run/server/exchange 关联。晚到的已知 turn 结束事件仍归原轮次。审批同样保留自身边界；旧 `approval/expired` 没有明确受影响 ID 时，只显示过期记录，不伪造某一调用的结束。
- `durationMs` 仅在唯一配对、双端时间有效且不逆序时提供。缺记录为未知，真实零毫秒保留；Kun 的原始 durationMs 另列 reportedDurationMs。原生事件用宿主接收时间、Kun 用保留的 worker 事件时间。统计中的各步骤时长可能重叠，合计不是运行耗时、费用或完成度。
- issues 包括失败、告警、等待审批、缺少开始/结束、缺标识、配对歧义、未知状态或时间错误；它们是可复核信号，不是自动根因判断。运行中的步骤缺少结束记录不直接判为失败；终态仍无结束记录时标为未知。工具完成不证明业务目标达成。
- 预览限制深度、键数、数组项数和字符预算，JSON 大整数不转为浮点；在搜索和预览前脱敏。previewTruncated/evidenceTruncated 明确标记，原始事件仍按权限分块读取。
- 重建前限制 20000 条已支持的生命周期记录、64 MiB 总载荷、单条 8 MiB，并使用 8 秒索引期限和请求取消。超限返回 `413 debug_projection_too_large`，不输出部分统计冒充全量；可选择更早 through 或较小来源会话。未识别的方法及流式 delta 不进入步骤统计，仍保留在 events/event 中。

会话的 **调试工作台** 复用上述服务，轨迹、模型交互、摘要问答与 Kun 高级视图共享历史范围。桌面并列显示列表和详情，窄屏纵向排列；支持轮次、类型、需关注过滤、预览搜索、分页、证据分块和显式读取最新记录。实时状态以同一个 through 刷新各视图，暂停与回看时固定上界。过期响应不会覆盖新筛选。检查查询均为 GET。创建独立诊断、离线实验及 Kun 控制仍为显式写操作，不混入只读查询。当前入口位于管理员主工作台，成员可使用同权限 API，尚未另加成员页面按钮。

Codex HTTP 采集开关通过会话 PATCH 保存，默认关闭、下一轮提交生效；不属于上述只读 DebugService 或只读 MCP 工具。`observeHTTP` 与 `observation.pending/appliedEnabled` 的含义见 [采集设置](UNIFIED_DEBUGGING.md)。只读客户端仍可查询权限范围内的已有记录，不能借查询开启采集。

## stdio MCP 接入

构建后使用 `rundesk debug-mcp`，不需要另开 HTTP MCP 服务。它固定一个服务来源与 sid，经上述 HTTP 路由读取；不能直接访问宿主数据库或 worker。

```bash
# 在 MCP 客户端的进程环境中设置 RUNDESK_DEBUG_TOKEN，值为已有应用 read key。
# 不把凭据放进命令参数或源码文件。
./bin/rundesk debug-mcp \
  --url http://127.0.0.1:3210 \
  --session SESSION_ID \
  --token-env RUNDESK_DEBUG_TOKEN
```

MCP 客户端启动配置示意：

```json
{
  "command": "/absolute/path/rundesk",
  "args": ["debug-mcp", "--url", "http://127.0.0.1:3210", "--session", "SESSION_ID", "--token-env", "RUNDESK_DEBUG_TOKEN"]
}
```

启动环境必须注入所选环境变量。不会自动读取 `RUNDESK_TOKEN`、Codex 登录信息或浏览器 Cookie。优先使用目标应用的 read key；此 CLI 不提供成员 grant 路径参数。服务 URL 仅接受 HTTPS 或回环 HTTP 来源，不接受用户信息、路径、query、fragment；不跟随 HTTP 重定向。每次 GET 最长 15 秒，响应最多 4 MiB。服务器错误仅转达 HTTP 状态与机器错误码，避免把凭据或服务端原始错误正文写入 stderr/协议输出。

共 27 个工具，包含 `debug_capabilities` 和矩阵中 26 个查询 kind 对应的 `debug_<kind>`。先调用 capabilities，再选择受支持的工具；不支持的工具调用仍返回 `isError: true`。每个工具 schema 只接受其 kind 的参数，没有 sid、URL、SQL 或控制字段。所有工具标记 readOnly，但真正权限由 HTTP gate 和工具实现保证。

支持 MCP stdio 的 initialize → notifications/initialized → tools/list / tools/call，及 ping。协议版本可协商 2024-11-05、2025-03-26、2025-06-18、2025-11-25；未知版本返回 2025-11-25，由客户端决定是否兼容。只声明 tools，不声明 resources、prompts、tasks、sampling、HTTP/OAuth。输入每行最多 1 MiB，串行处理，EOF 退出；stdout 仅 JSON-RPC，诊断输出走 stderr。不是全功能 MCP 服务实现。

协议依据：[stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)、[lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)、[tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)。这里只实现所需的只读子集，没有引入新依赖。

模型请求的 `llm_requests/llm_request` 通过独立字节分块查询读取，不受通用 `event` 单事件 8 MiB 解析上限约束；仍受响应、查询时间与元数据大小限制。参数、数据完整性和直通代理配置见 [统一调试与采集](UNIFIED_DEBUGGING.md)。验证范围与未完成事项见 [VALIDATION.md](VALIDATION.md) 和 [STATUS.md](STATUS.md)。
