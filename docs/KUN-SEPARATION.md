# Kun 源码与进程边界

当前组合为 **RunDesk 0.92.0、Kun 0.19.0、SDK 0.19.0、JSONL 协议 16**。v0.87.0 将此前独立分发的 Kun 源码纳入同一仓库。进程通信和已有执行数据格式保持不变。参见[运行架构](ARCHITECTURE.md#kun-runtime)。

## 职责与依赖

| 组件 | 拥有的职责与数据 |
| --- | --- |
| Kun | 模型与工具循环、执行预算、审批状态、执行数据库、事件、快照、检查点和分叉 |
| Kun SDK | 公共消息、进程客户端、纯校验；独立 Go module |
| RunDesk | 用户、应用、项目、会话、队列、工作区、凭据、宿主事件投影、统一调试工作台 |
| 诊断桥 | RunDesk 固定来源快照和查询语义，通过现有 `__trace_mcp` 提供只读证据 |

仓库根目录是宿主 Go 模块。`kun/` 是可单独构建的引擎模块。`kun/sdk/` 是双方共享的唯一协议、进程客户端和校验模块。保留现有模块名以兼容已有导入路径，两个 `go.mod` 都指向仓库内的 SDK。新增协议字段时修改此处，并复验两端。独立引擎的原始说明与来源见 [Kun](../kun/README.md)。

## 构建与启动

```bash
make build
./bin/rundesk --check-kun
./bin/rundesk --data ./data
```

- `make host` 和 `make kun` 可分别构建。`make package` 生成双程序部署目录，`make package-windows` 生成 Windows amd64 目录。只部署宿主可使用 `make package-host`。
- `--check-kun` 只检查随包程序或指定的 `--kun`。无需读取线上数据或配置模型。它输出引擎版本、协议版本及诊断和检查点能力。
- 管理员通过 `GET /api/v1/setup/kun` 查看 `runtime.source`、`runtime.path`、`runtime.installed` 与 `runtime.expectedProtocol`。`kunPath` 仍保留已保存的值。启动参数覆盖时，两条路径可能不同。`available` 表示上次保存的握手和文件身份仍有效，`ready` 还要求匹配的模型测试。
- `POST /api/v1/setup/check` 发送 `{"kind":"kun-worker"}` 可检查当前程序。检查使用临时目录，不保存配置，不向模型发送数据。原来的 `kind=kun` 版本检查仍可使用。
- 使用独立工具时在 `kun/` 下执行 `make build`，其输出目录为 `kun/bin/`。常规双程序构建输出到仓库根目录的 `bin/`。

## 兼容范围

| 组合或数据 | 规则 |
| --- | --- |
| 本源码 RunDesk 0.92.0 + Kun 0.19.0 | 当前配套组合；诊断使用宿主只读证据桥 |
| RunDesk 0.49.3 + Kun 0.17.0 | 协议 16 的普通核心方法可兼容；旧宿主的 snapshot-path 诊断需要升级宿主 |
| RunDesk 0.49.4 及后续宿主 + 旧协议 16 worker | 以实际握手能力决定是否可用；缺少新诊断 provider 能力时不得启动新诊断 |
| Kun 0.16.0、0.17.0 与 0.18.0 执行目录、检查点与分叉清单 | 0.19.0 显式兼容既有格式，并继续执行结构、哈希与状态校验 |
| 其他历史引擎、手工改过的清单 | 不自动声明兼容，不通过改版本号绕过校验 |

Kun 执行目录继续沿用原路径和 journal 结构，不迁移为 RunDesk 平台数据库。停止相关执行后更换二进制并保持原 `--data`。只读历史查看与重新执行是不同操作；可查看历史并不证明可恢复。

协议版本、引擎版本、SDK 版本分别管理。保持原方法语义的可选字段和能力可以增量演进；必填字段、控制回执或恢复语义的破坏性变更需明确升级规则与契约测试。

## 诊断边界

宿主创建固定来源快照、控制认证和事件上界，将受限工具目录通过 `__trace_mcp` 提供给 Kun。Kun 只能使用这份诊断证据目录，不继承业务 MCP、Skills、任意文件访问、写入或 Bash。`trace_propose` 仍只是待审核建议，不执行修改。原始来源、建议卡片与人工审核语义保留，见 [独立诊断](KUN-DIAGNOSIS.md)。

普通运行的核心 JSONL 方法保持协议 16；诊断是有能力守卫的扩展边界。不能仅凭旧宿主能启动新 worker，就推断其旧诊断参数仍受支持。

## 验证入口

```bash
make test-kun
make test
python3 -B scripts/validate-kun.py --output ../kun-validation --checks build,engine,sdk-test,sdk-vet,http
```

验证脚本默认从仓库构建两个程序，`--kun` 可指定外部兼容性测试对象。HTTP 检查使用临时数据、真实子进程与本地模型夹具。浏览器测试依赖 Playwright 和 Chromium，程序运行本身不需要它们。

## 上游来源

感谢 MichaelKinsy/PiG、Michael Kinsy 与 PiG 贡献者，以及 Mario Zechner / Pi。参见 [Kun 来源清单](../kun/docs/UPSTREAM.md) 和 [第三方声明](../kun/THIRD_PARTY_NOTICES.md)。完整安装包在 `LICENSES/kun/` 保留引擎与依赖许可。

## 平台接口与公共资源

RunDesk 保持独立，不依赖 HarnessRouter；向下使用原生 Codex App Server 和 Kun JSONL。自身 RunDesk Control API（RDCA）继续使用 `/api/v1`；本源码另有固定 UHP `2026-10-19` 的 `/v1` 服务入口，复用任务核心。该入口不替换 Kun 的内部协议，也不声明完整 UHP 一致性。覆盖范围与迁移边界见 [UHP 服务](UHP.md)和 [API 定位](ARCHITECTURE.md#api-position)。

当前 Kun 仍拥有模型与工具循环、执行日志、检查点和分叉。进一步把 Kun 变成决策内核属于后续单独设计，不是本次拆分或 UHP 兼容已完成的能力。

资源目录、绑定、解析和策略服务已经接入任务准入与独立后端模块，记录 Skills、MCP、插件等声明的来源、版本和作用域。任务记录的是资源元数据；原生目录仍可能由外部工具修改，不能把声明清单当成已加载证明、内容快照或配置备份。完整资源写入管理、内容冻结和所有后端插件装载仍待扩展。Kun 的 `Start` Skills/MCP 公共类型继续使用；接口和边界见 [资源契约](RESOURCE-CONTRACTS.md)。

公共调试层统一事件、证据查询和请求/响应查看，同时保留原始后端载荷及实际能力。单步、内部快照、检查点和分叉只对提供这些能力的引擎开放，不为其他引擎伪造内部状态。现有模型 HTTP 直通观测继续保留原协议和字节证据，不变成统一模型网关。
