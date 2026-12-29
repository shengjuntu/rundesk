RunDesk v0.92.1 · 文档收敛版

# RunDesk

[English](README.md) · [文档导航](docs/README.md)

**面向 Agent 应用的执行控制平台与调试工作台。**

RunDesk 连接应用和 Agent 运行时，保存任务执行生命周期，并把可获得的证据展示出来。当前接入 Codex 与 Kun 两种独立运行时。平台统一记录任务、会话、审批、工具活动、文件、制品和执行轨迹，也会明确标记缺失证据和未知结果。

本次文档收敛版本为 **v0.92.1**。运行时、API 契约、worker 协议和可执行文件仍为 **RunDesk 0.92.0 · Kun 0.19.0 · worker 协议 16**。

## RunDesk 解决什么问题

- **运行 Agent 任务**，为每条会话和应用任务选择 Codex 或 Kun 实例。
- **接入领域应用**，提供范围受控的凭据、队列、工作区、审批、进度和制品访问。
- **调试执行过程**，查看时间轴、活动流、命令输出、文件变化、制品来源、实时历史、协作回放和只读诊断。
- **保持事实边界**，任务完成、工具调用成功和业务结果被接受属于三个不同事实。

## 核心架构

```mermaid
flowchart TD
    A["应用或 WebUI"] --> B["RunDesk 控制层"]
    B --> C["任务、权限、资源、队列"]
    C --> D["Codex 适配器"]
    C --> E["Kun 独立 Worker"]
    B --> F["轨迹与证据"]
```

RunDesk 负责授权、任务准入、队列状态、资源绑定、宿主事件和轨迹查询。Codex 与 Kun 保留各自的执行循环。Kun 通过 `kun/sdk` 和 JSONL worker 协议 16 以独立进程运行。宿主日志和 worker journal 分开保存，恢复时可以明确表示结果未知。

参阅[系统架构](docs/ARCHITECTURE.md)和[存储契约](docs/STORAGE.md)。

## Codex 与 Kun

每条会话和每个应用任务使用一个选定的运行时，执行开始后不再切换。实际能力取决于实例配置和执行环境。

| 能力 | Codex | Kun 0.19.0 |
| --- | --- | --- |
| 日常对话与应用任务 | 支持 | 支持 |
| 本机执行 | 支持 | 支持 |
| RunDesk 托管 Docker | 支持 | 尚未实现 |
| 模型配置 | Codex 原生 Provider 与认证 | OpenAI 兼容 Chat Completions 和工具调用 |
| 轨迹与证据 | 原生事件和可选 HTTP 观测 | worker 事件、快照、检查点和高级调试面板 |
| 单步、断点、分叉 | RunDesk 未开放 | 符合条件的运行支持 |
| 文件工具 | Codex 原生工具 | 读取、写入、精确编辑、列目录、grep、find，可选 Bash |
| 主机 Bash | 取决于 Codex 环境 | 显式开启后使用服务账号权限 |
| 图像输入 | 取决于 Codex 配置 | 当前不支持 |

Kun 当前是本地可控的工具循环运行时，调试和研究能力较强，执行能力还没有与 Codex 完全对齐。参阅[双引擎指南](docs/AGENT-ENGINES.md)和[后端边界](docs/BACKENDS.md)。

## 轨迹与证据

统一工作台是 RunDesk 的主要使用入口。

- **时间轴**定位慢调用、间隔、重叠和缺失结果。
- **活动流与命令终端**展示重复操作、保存的输出、退出码和来源事件。
- **文件变化与制品历史**把写入关联到产生它的运行，证据不足时保持未确认。
- **实时历史与回放**支持暂停、固定事件范围检查和继续查看后续事件。
- **协作视图**展示记录到的线程关系、任务依赖、等待和可回放调度状态。
- **智能诊断**汇总已记录的失败、耗时、证据链接和后续检查，不展示隐藏思维链。

从[轨迹指南](docs/TRACE.md#debug-overview)开始。

## 应用接入

应用契约保持简单。

1. 注册应用并取得范围受控的凭据。
2. 选择管理员批准的运行预设或实例。
3. 使用幂等键提交任务。
4. 查询进度或使用文档化接口观察任务。
5. 读取记录结果并获取制品。

应用继续负责业务数据、领域工具、用户体验和业务验收。RunDesk 负责执行生命周期、授权、证据和制品访问。

参阅[RDCA v1](docs/API-V1.md)、[应用连接](docs/APPLICATION-CONNECT.md)和[Python 客户端](clients/python/application_quickstart.py)。`/api/v1` 是 RunDesk 的主要 API。`/v1` UHP 入口属于实验性兼容接口，存在已记录的差异，也不声明完整兼容。

## 快速开始

### 运行安装包

Linux 和 Windows 安装包包含 RunDesk、Kun、资源和启动文件，不需要安装 Go、Python、Node.js 或 npm。

Linux：

```bash
chmod +x ./start-rundesk.sh ./rundesk ./kun
./start-rundesk.sh
```

Windows 运行 `start-rundesk.cmd`。打开 `http://127.0.0.1:3210` 并按向导完成配置。Docker 是可选项。Kun 需要支持工具调用的 OpenAI 兼容 Chat Completions 服务。

### 从源码构建

使用 Go 1.25.12 或兼容的更新版本。

```bash
make build
./bin/rundesk --check-kun
./bin/rundesk --data ./data
```

不调用真实模型时可以运行：

```bash
./bin/rundesk --data ./demo-data --demo
```

Windows、远程监听、模型发现、Docker 和 worker 路径选择见[启动与部署](docs/SETUP.md)。

## 安全边界与当前限制

- Kun 文件工具限制在工作区相对路径内。Kun Bash 默认关闭，开启后使用主机服务账号权限。文件工具限制不等于操作系统沙箱。
- HTTP 观测默认关闭，只记录经过配置代理并实际保留的流量。
- 任务完成不等于业务结果被接受，缺失证据保持未知。
- Kun 托管 Docker、交互式 Bash、任意动态后端插件和完整 UHP 兼容尚未实现。
- Build Center、Skill Center、镜像分发和研究 API 是控制平台的扩展能力，它们的检查结果不等于模型质量或业务任务验收。

参阅[当前能力与缺口](docs/STATUS.md)、[验证范围](docs/VALIDATION.md)和[安全策略](SECURITY.md)。

## 文档导航

| 读者 | 从这里开始 |
| --- | --- |
| 部署与 Agent 调试 | [轨迹指南](docs/TRACE.md) · [启动部署](docs/SETUP.md) · [系统架构](docs/ARCHITECTURE.md) |
| 应用开发者 | [RDCA API](docs/API-V1.md) · [应用连接](docs/APPLICATION-CONNECT.md) · [运行预设](docs/APPLICATION-RUNTIME-PRESETS.md) |
| Kun 与 Harness 开发 | [Kun 指南](docs/KUN.md) · [Harness 控制](docs/KUN-HARNESS.md) · [评测](docs/KUN-EVALUATION.md) |
| 构建与 Skill 运维 | [构建中心](docs/BUILD-CENTER.md) · [技能中心](docs/SKILL-CENTER.md) · [升级](docs/UPGRADING.md) |

## 许可

[许可证](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md) · [上游来源](docs/UPSTREAM.md)
