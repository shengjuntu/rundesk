# Kun 运行与调试

Kun 0.19.0 的[源码](../kun/)随 RunDesk 0.92.0 提供。宿主通过共享 SDK 启动独立的 JSONL worker，协议版本为 16。

普通会话和应用接入见[双引擎使用指南](AGENT-ENGINES.md)。普通 Kun 实例有自己的模型和权限配置，维护助手仍单独启用。

源码布局、独立构建与 0.16.0、0.17.0、0.18.0 检查点和分叉兼容规则见 [Kun 接口](KUN-SEPARATION.md)。

首次使用见 [启动向导](SETUP.md)，功能差异见 [后端能力](BACKENDS.md)，完整进程关系见 [架构](ARCHITECTURE.md)。

专用初始化实例先验证 worker 协议、模型推理和自动函数调用，再为明确的安装或构建失败执行受限修复。它使用普通任务与轨迹接口，修复经验按服务端证据积累版本；该经验库与 K4 快速工具流程是不同能力。

- [核心工具和 Bash](KUN-PIG-CORE.md)
- [轨迹调试与分叉入口](TRACE.md#debug-overview)
- [模块、执行预算与两套内置循环策略](KUN-HARNESS.md)
- [K4 验证和复用](KUN-K4.md)
- [当前状态](STATUS.md)与[验证](VALIDATION.md)

Kun 不依赖 Codex 或 Node.js。模型服务应支持 Chat Completions 工具调用；当前不支持图像输入、完整 PiG 扩展生态或托管容器。Bash 为显式授权的宿主执行，固定文件评测目录不是 OS 沙箱。
