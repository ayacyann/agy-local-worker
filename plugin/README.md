# Local Model Worker (`agy-local-worker`)

面向 **Google Antigravity** 的主从模型调度插件：由主模型（如 Gemini 4 Neon）负责架构设计与 Code Review，将细碎编码、重构、单元测试与长日志分析派发给可配置的本机 / 局域网 OpenAI 兼容模型（默认 `http://127.0.0.1:3425/v1`）。

## 主要能力

- **5 个原生 MCP 工具**：`delegate_coding_task`、`delegate_batch_tasks`、`local_model_ask`、`list_local_models`、`configure_local_worker`。
- **可配置网关与多模型自由切换**：支持任意 URL/端口、多网关预设、实时拉取 `/v1/models`、主/备用/分角色模型指定，修改 `config.json` 即时热加载。
- **侧边栏可视化面板（Local Worker）**：在右上角 `… → Extensions → Local Worker` 打开，支持白底浅色 / 深色主题切换、一键拉取与切换模型、连通测试及派单 Token 统计。
- **沙箱安全与熔断护栏**：工作区路径与符号链接防逃逸、危险命令黑名单、Git 无关脏文件 Diff 隔离、连续校验失败及重复调用自动熔断。

## 运行时配置与日志路径

- 配置文件：`%USERPROFILE%\.gemini\config\agy-local-worker\config.json`
- 派单日志：`%USERPROFILE%\.gemini\config\agy-local-worker\logs\history.jsonl` / `worker.log`
