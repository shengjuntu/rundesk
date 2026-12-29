# RunDesk 0.89.0 双引擎使用指南

同一个工作区可以有一条 Codex 对话和一条 Kun 对话。每条对话固定一个实例。应用则按任务选择已获授权的执行环境。RunDesk 提供共同的会话、队列、审批、文件和轨迹入口。

## 新建日常对话

1. 正常启动 RunDesk。在「会话」选择普通工作区，点击「＋ 新会话」。
2. 在标题旁选择 Codex 或 Kun 实例。已有 Codex 默认实例会优先选中。首次配置 Kun 时，管理员可选择「＋ 新建 Kun 实例」。
3. 填写名称、模型服务地址和模型名。例如，服务在 RunDesk 主机上监听 8000 端口时，可填 `http://127.0.0.1:8000/v1`。模型名须与服务端发布的名称一致。服务需支持 Chat Completions 与工具调用。
4. 服务需要鉴权时，只填环境变量名，例如 `KUN_API_KEY`。由启动 RunDesk 的进程提供变量值。首次使用可关闭写文件权限，发送「请列出当前工作区的文件并说明项目结构」。查看回复和轨迹后，再按需要启用写入。
5. 修改普通 Kun 实例时，打开「会话设置 → 模型与认证 → 配置 Kun 引擎」。配置对使用该实例的后续执行生效，既有会话保留创建时的模型名。

切换空白草稿的引擎时，已有目标草稿优先。附件与技能跟随原实例。发出首条消息后，引擎标签固定。需要比较另一引擎时，在原工作区新建会话。工作区文件可能共享，原对话历史、模型上下文和审批不会自动转交。应用预设或项目专用工作区只允许使用其绑定环境。

## Kun 执行限制

展开「执行限制」可配置历史精简、单次请求大小和连续相同读取次数。网页新建普通实例和应用实例默认启用，已有实例保留原策略。[查看停止原因与复验方法](KUN-ENGINE-REVIEW.md)。

## 同一应用的两种引擎

以已绑定 Codex 的应用为例。

1. 进入「应用接入 → 设置 → 应用设置 → 添加预设」。选择「＋ 新建 Kun 实例」并配置模型，或选择一个没有历史记录和其他绑定的本机 Kun 实例。保存预设后记下预设编号。RunDesk 为它分配独立工作区。
2. 打开「任务 → 新建任务」，选择来源应用。选「应用默认环境」使用原 Codex，选 Kun 预设使用新实例。核对引擎和工作区，再提交。任务记录会显示执行引擎。
3. 外部应用需要使用该预设时，管理员在「接入信息与高级操作 → API 凭据」中为应用签发限定预设的凭据。已有凭据不会自动扩权。停用预设会阻止新任务及续接，历史仍可读。
4. 新应用也可以在「应用接入 → 添加应用」选「本机 Kun」作默认引擎，再添加 Codex Docker 预设。默认环境和预设的文件独立存放，切换引擎前请确认输入文件已经进入目标工作区。

### API 示例

下面两个请求都发到 `POST /api/v1/tasks`，每次新任务使用独立的 `Idempotency-Key`。管理员提交普通任务时，使用 `GET /api/v1/instances` 返回的实例 ID 及普通工作区 ID。

```json
{
  "instanceId": "<kun-instance-id>",
  "workspaceId": "<workspace-id>",
  "runtimeKind": "kun",
  "input": {"text": "列出当前项目的入口文件"}
}
```

应用凭据提交时，以下示例假定凭据有 `run` 权限并获准使用编号为 `studio-kun` 的预设。应用 ID 和执行资源由服务器根据凭据解析。

```json
{
  "source": {"presetId": "studio-kun"},
  "runtimeKind": "kun",
  "input": {"text": "根据项目素材整理一版分镜提纲"}
}
```

- `runtimeKind` 可省略。指定 `codex` 或 `kun` 时，服务端会校验实例实际引擎。收到 `409 runtime_mismatch` 后应刷新绑定信息。客户端无法通过该值覆盖授权。
- `GET /api/v1/applications/{appId}/runtime?presetId=studio-kun` 查看引擎与运行方式。`POST /api/v1/applications/{appId}/runtime/prepare` 可带 `{"presetId":"studio-kun","probe":true}` 检查 worker 握手。`modelTested: false` 表示尚未验证模型推理。
- 项目任务仍使用 `source.projectId` 和对应预设。不同引擎的项目工作区分开。只识别 Docker 的外部应用需要读取 `runtimeKind` 和 `executionMode` 再决定要调用哪些环境管理接口。

## 能力与故障定位

| 项目 | Codex | Kun 0.18.0 |
| --- | --- | --- |
| 运行方式 | 本机或托管 Docker | 本机独立 worker，协议 16 |
| 模型配置 | Codex 原生认证与提供方 | Chat Completions 地址、模型、可选凭据变量名 |
| 输入与工具 | 以已配置 Codex 能力为准 | 文本、文本文件、工具调用，可选文件写入。暂不接收图片 |
| 排查问题 | Codex 轨迹、原生状态、可选 HTTP 观测 | Kun 轨迹、调试状态、检查点与事件序号 |
| 项目隔离 | 托管 Docker 有独立容器与 HOME | 独立工作区，共用该实例的模型配置。主机工具受服务账号权限影响 |

- 「环境设置」中的 `setup-kun` 只用于安装、修复和受限轨迹问答。普通实例单独配置，防止维护权限流入业务任务。
- `--demo` 禁止真实 Kun 调用。正常模式可先执行 `./rundesk --check-kun` 或 Windows 的 `.\rundesk.exe --check-kun`。指定的 worker 路径无效时，检查启动参数和已保存路径。
- 新建实例默认关闭 Bash 和文件写入。启用写入仍受实例权限限制。主机 Bash 与本机 MCP 命令可以访问服务账号有权访问的资源。仅向可信任务开放相应能力。依赖 Docker 隔离的成员授权规则保持不变。
- 本版保留 Kun 原执行循环、工具实现和推理策略。下一版可用相同输入和独立工作区复测完成率、工具调用失败率、重复步骤与端到端耗时，先定位瓶颈再改进引擎。

参阅[运行架构](ARCHITECTURE.md#kun-runtime)、[运行预设](APPLICATION-RUNTIME-PRESETS.md)、[项目环境](APPLICATION-PROJECT-ENVIRONMENTS.md)和[升级说明](UPGRADING.md)。
