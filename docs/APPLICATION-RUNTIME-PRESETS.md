# 同一应用的多个执行引擎与运行预设

0.60.0 起，应用可在已授权预设下按 `projectId` 创建独立工作区，见 [应用项目环境](APPLICATION-PROJECT-ENVIRONMENTS.md)。本文下方描述的固定实例/工作区绑定继续用于旧客户端、默认环境及预设初始配置。

RunDesk 自 0.50.0 起允许同一应用登记多个管理员批准的运行预设，本源码包继续使用该契约。应用只提交 presetId，RunDesk 解析对应实例和工作区，再复用或启动该环境。不同预设不通过修改同一个全局镜像切换，已有任务和租约保持原归属。

每个预设使用专用 Codex Docker 或本机 Kun 实例和独立工作区。Codex Docker 另有对应环境 HOME。原 Application 的 instanceId/workspaceId 仍是旧默认绑定；不指定 presetId 的旧客户端和旧凭据保持原行为。Kun、RDCA 名称与 /api/v1 入口不变。

## 在 RunDesk 配置

在 **应用接入 → VideoAPP → 设置 → 应用设置**，页面同时列出全部已绑定预设和启用数量。**应用与预设是一对多关系，每个任务选择其中一个预设**；添加新预设不会替换已有绑定，也不改变默认环境。“配置能力”打开该环境的模型、插件、Skills 和 MCP 设置；容器管理收在“容器与技术信息”内，返回后仍是应用设置。“任务记录”只用于查看和筛选任务，不创建绑定。点击“添加预设”后，从已构建镜像或尚未占用的 Codex Docker Agent 中**选择预设名称**；界面自动带出镜像、生成不重复的编号，并创建独立工作区，无需再选一次 Agent 或工作区。页面只保留一个醒目的“添加预设”入口；弹窗将自动生成的编号和镜像路径收在技术详情中，保存与重试按钮固定在底部。默认环境单独收起保留。

Docker 构建及镜像管理统一从左侧 **构建中心** 进入；在应用设置的「添加预设」中可直接新建 Kun 实例，也可绑定未占用的实例。详见[双引擎使用指南](AGENT-ENGINES.md)。新增预设后，如果 VideoAPP 需要使用它，在“接入信息与高级操作”签发包含该预设的新应用凭据。旧凭据不会自动扩大权限。

这里的“应用可用环境”与全局 Agent 清单不同。全局镜像和 Agent 可供管理员准备环境，但直接将其他应用的 Agent、工作区和认证交给 VideoAPP 会混用文件和权限。因此本版在应用首页展示默认绑定和额外绑定，不让应用凭据直接执行全局任意 Agent。

**列表为空时**：`GET /applications/{appId}/runtime-presets` 只返回当前凭据授权的额外预设，默认环境不在列表中。先在此页添加并启用环境；然后在“接入信息与高级操作”中点击“API 凭据”，签发包含该环境的新凭据，把新令牌更新到 VideoAPP 并重新读取列表。新凭据默认勾选当前所有已启用环境，可按需取消；旧凭据不会因新增环境自动扩权。现有 key 只显示授权数量，不能据此判断 VideoAPP 当前究竟使用了哪把 key。空 `presetId` 仍使用原默认环境；应用端应向用户明确说明这个选择。

预设绑定的实例/工作区登记后不可替换；界面保留选定名称，可修改说明和启用状态；API 仍允许管理员按 revision 更名。需要另一种制作体系时建立新预设。停用保留历史记录，阻止新的执行；已接收的运行继续。停止任务仍针对原 session/run，不会切到当前默认环境。

界面从已登记的镜像或可绑定的 Agent 带出预设名称。该名称是管理员可识别的标识，不保证容器中的工具、模型和认证已经可用。构建配方 /setup/runtime-profiles 与这里的应用运行预设是两种资源；例如 video-build 1.4.0 是镜像构建配方。本包已提供 HyperFrames、video-use、OpenMontage 的独立构建配方，见 [独立视频环境](UPSTREAM-VIDEO-ENVIRONMENTS.md)。登记预设不下载模型权重，也不自动转换 App 剪辑工程。

已绑定实例的镜像更新沿用现有显式选择、环境差异与空闲重建机制，不在 App 提交任务时覆盖。需要保留不同版本并行工作时，为新镜像登记另一专用预设。

## 旧目录缺失时添加预设

历史工作区的目录被移走、删除或卸载后，添加其他独立预设不会再因 `lstat … no such file or directory` 中止。校验会解析仍存在的父目录并保留缺失路径用于隔离检查，不创建或删除历史目录。旧预设的路径仍被保留，不能被其他工作区接管；新预设自己的目录必须真实存在，符号链接异常及权限错误仍会阻止操作。

创建中断时，弹窗保留已创建的 Agent 和工作区，点击“重试添加”继续同一次操作；关闭后可通过同一个入口继续。

## RDCA 接口

所有路径均以 /api/v1 为前缀。先检查 /meta 的 application-runtime-presets 能力。

| 操作 | 路径 | 作用 |
| --- | --- | --- |
| 列表 | GET /applications/{appId}/runtime-presets | 管理员可查看；应用凭据只读其授权预设 |
| 登记/启停 | PUT /applications/{appId}/runtime-presets/{presetId} | 仅管理员；不执行模型 |
| 连接 | POST /applications/{appId}/connect | 可选 presetId，返回该预设的绑定，原默认不变 |
| 状态 | GET /applications/{appId}/runtime?presetId=... | 不启动容器，返回选中绑定 |
| 技能资源 | GET /applications/{appId}/runtime/skills?presetId=... | read；只返回已准备连接中的name/path/enabled与绑定，不开放完整配置 |
| 准备 | POST /applications/{appId}/runtime/prepare | body携带presetId和精确instanceId/workspaceId |
| 诊断 | POST /applications/{appId}/runtime/diagnostics | body携带presetId；只检查已选容器 |

presetId 为1..128个字母、数字、点、下划线或连字符，首字符必须为字母或数字。创建示例：

```json
{
  "name": "HyperFrames",
  "description": "新闻动画制作环境",
  "instanceId": "DEDICATED_CODEX_DOCKER_INSTANCE",
  "workspaceId": "DEDICATED_WORKSPACE",
  "enabled": true
}
```

更新增加当前 revision，保持 instanceId/workspaceId 原值。实例必须配置为 Codex Docker 或本机 Kun，不能接管默认助手、其他应用或其他预设的资源，也不能复用有不匹配来源历史的执行身份或重叠工作目录。

runtime响应增加 presetId；connect响应顶层增加 presetId，其中 application 的实例/工作区为本次选中绑定。空或省略 presetId 使用原默认绑定，不表示自动挑选第一个预设。

会话、队列任务与定时任务的 source 增加可选 presetId，必须与实际实例和工作区精确一致：

```json
{
  "instanceId": "DEDICATED_CODEX_DOCKER_INSTANCE",
  "workspaceId": "DEDICATED_WORKSPACE",
  "title": "视频初稿",
  "source": {"kind": "application", "appId": "rundesk-video-app", "presetId": "hyperframes"}
}
```

源任务标签和幂等键分别保留原语义。已接收或结果未确认的请求查询原回执，不换预设或新键重放。排队任务在实际启动时复核授权和预设启用状态。

## 应用凭据

KeyInput增加 presetIds。workspaceIds 继续授权旧默认实例的工作区；presetIds授权指定预设的精确 instanceId/workspaceId tuple。两者可分别为空，但不能同时为空。新增预设不会扩大旧凭据权限；需要访问时重新签发相应凭据。

ApplicationKey返回 presetBindings 快照。授权不得把实例列表和工作区列表交叉组合，也不会因同appId就允许读取未授权预设。预设appKey连接需要read，且只能确认管理员已经初始化的连接，不应用或更改defaults；准备/诊断需read+run。原默认连接与Skills/MCP初配仍由管理员处理。

## Video App 配套

Video App 0.25.0 可通过 --production-profile 或 VIDEO_PRODUCTION_PROFILE 指定新项目默认预设。创建项目的 productionProfile 可覆盖该默认；显式空字符串选择旧默认。创建请求会固化选择，首次连接再保存具体tuple；改变App启动默认不迁移旧项目或旧会话。

日常页面仍是导入、开始制作、查看视频、对话调整、导出。过程调试、镜像、认证和工具配置留在RunDesk。App自有渲染容器、IndexTTS与ComfyUI服务继续独立；选择工具环境不等于更换渲染后端。

## 验证边界

回归测试覆盖旧目录缺失、新增多个预设、默认绑定不变、目录隔离，以及失败后重试复用资源。可运行 `go test ./internal/app ./internal/store`；前端逻辑测试见 `internal/web/tests/runtime-presets.cjs`（需要 jsdom）。

浏览器回归脚本 `internal/web/tests/runtime-presets-browser.cjs` 需要 Playwright Chromium 和 `RUNDESK_BINARY` 指向当前编译产物。脚本启动独立临时服务，通过真实 API 与页面添加多个预设，只用固定数据替代镜像目录，不运行容器或模型；检查桌面、平板和手机尺寸下的保存与重试按钮。

上述验证不代替实际镜像、Codex 认证或制作质量验收；部署后仍应用短任务分别核对不同预设的工具和成片。
