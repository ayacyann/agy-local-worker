# agy-local-worker

**面向 Google Antigravity（Desktop App & `agy` CLI）的主从模型调度插件** — 让主模型（如 Gemini 4 Neon）专注架构设计与代码审查，把细碎编码、重构、补单测、文档批量改写与大日志清洗交给本机或局域网内的任意 OpenAI 兼容模型（如 `127.0.0.1:3425`、Ollama、vLLM、LM Studio、One-API / New-API 等），在最大化节省主模型 Token 的同时充分利用本地算力。

![Node.js >= 22](https://img.shields.io/badge/Node.js-%3E%3D22-339933?logo=node.js&logoColor=white)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-0284c7)
![MCP Protocol](https://img.shields.io/badge/MCP-JSON--RPC%202.0-7c3aed)
![Antigravity Plugin](https://img.shields.io/badge/Antigravity-Desktop%20%26%20CLI-10b981)

---

## 核心特性

- **主从分工，极致省 Token**
  - 主模型只输出「任务目标 + 文件路径 + 架构约束 + 验收命令」施工单，不将大源码或数万行日志读入主上下文。
  - 本地子模型在 MCP 内部自主完成多轮「读文件 → 改代码 → 跑测试 → 修报错」闭环，全部消耗本地模型流量。
  - 完成后仅回传「精炼总结 + 变更文件统计 + 受控体积 Diff + 校验结果 + Token/耗时指标」供主模型审查。
- **URL / 端口可配置，多模型实时拉取与自由切换**
  - 支持配置任意 OpenAI 兼容网关 URL 与端口（支持简写如 `127.0.0.1:3425`，自动补全 `/v1`）及多套网关预设。
  - 实时请求 `/v1/models` 拉取该 URL 下的全部可用模型，可自由选定**主执行子模型**、**备用回退列表（Fallback）**，并可按任务类型分别为 `coding` / `batch` / `ask` 指定不同子模型。
  - 所有配置变更写入用户目录 `config.json` 并通过文件 `mtime` **即时热加载，无需重启 Antigravity**。
- **三种交互方式全覆盖**
  - **Antigravity 原生侧边栏可视化面板（Local Worker）**：默认高对比度白底浅色主题（支持一键切换深色），可配置网关、拉取模型、点选主/备用/分角色模型、一键连通测试，并实时查看本地分流 Token 统计与派单历史。
  - **对话内自然语言调度**：通过 MCP 工具直接在对话中查看模型、切换端点与模型，或单次派单临时覆盖 `model` / `base_url`。
  - **终端交互向导**：内置 `scripts/configure.ps1`，适配 `agy` CLI 与 PowerShell 用户。
- **安全沙箱与防死循环熔断**
  - 严格限制工作区路径沙箱（拦截 `../` 越界与符号链接 / Junction 逃逸）。
  - 危险命令正则黑名单、步数上限、请求/任务双层超时、连续校验失败熔断（默认 2 次）、连续 3 轮重复工具调用熔断。
  - 并发批处理自动检测 `target_files` 重叠，冲突任务自动降级为串行执行，避免并发写坏同一文件。
- **精准 Diff 隔离与体积裁剪**
  - Git 仓库下仅采集 Worker 实际修改的文件，绝不混入用户原本未提交的无关脏文件；非 Git 目录自动生成标准 Unified Diff。
  - Diff 超过阈值（默认 12KB）时自动将完整 Diff 落盘到临时目录并返回 `full_diff_path` 与摘要片段。
- **零外部依赖、开箱即用**
  - 100% 基于 **Node.js `>= 22`** 原生 API 实现，无需 `npm install`，离线环境同样秒级部署。

---

## 工作原理

```mermaid
flowchart TB
    User["用户需求"] --> Main["Antigravity 主模型 (如 Gemini 4 Neon)<br/>需求分析 · 架构设计 · 编写施工单 · 最终 Code Review"]

    subgraph Plugin["Antigravity 原生插件: ~/.gemini/config/plugins/agy-local-worker"]
        Rules["rules/AGENTS.md<br/>精简常驻分工原则"]
        Skill["skills/local-worker-dispatch/SKILL.md<br/>按需加载派单与验收 SOP"]
        UI["sidecars/local_worker_ui/<br/>可视化侧边栏面板 (URL/多模型切换)"]
        subgraph Server["server/ (零依赖 Node.js MCP Server)"]
            Proto["index.mjs<br/>MCP JSON-RPC 2.0 Stdio"]
            Loop["agent_loop.mjs + batch_runner.mjs<br/>多轮 Tool-Calling 循环 · 熔断器 · 并发冲突检测"]
            Tools["tools.mjs + guardrails.mjs<br/>6 个沙箱内部工具 + 命令黑名单"]
            Diff["diff_collector.mjs<br/>Git/非Git 变更隔离与精简 Diff 裁剪"]
            Client["llm_client.mjs + config.mjs<br/>OpenAI 兼容客户端 · Reasoning 自适应 · 热加载"]
        end
    end

    Main <--> |"MCP Stdio (5 Tools)"| Proto
    Proto --> Loop
    Loop <--> |"POST /v1/chat/completions"| GW["可配置本地/局域网模型网关<br/>(默认 http://127.0.0.1:3425/v1)"]
    UI <--> |"GET /v1/models & 热更新 config.json"| GW
    Loop --> Tools
    Tools <--> WS["目标工作区文件系统 & 本地终端"]
    Loop --> Diff
    Diff --> |"精炼总结 + 受控 Diff + 校验结果"| Proto
```

---

## 快速开始

### 前置要求

- **Node.js `>= 22.0`**（推荐 `>= 22.5`，可通过 `node -v` 检查）
- **Google Antigravity** Desktop App 或 `agy` CLI
- 任意可访问的 **OpenAI 兼容模型接口**（支持 `/v1/models` 与 `/v1/chat/completions`，例如本地 `127.0.0.1:3425`、Ollama、LM Studio、vLLM、One-API 等）

### 1. 克隆仓库并一键安装（Windows PowerShell）

```powershell
git clone https://github.com/<your-username>/agy-local-worker.git
cd agy-local-worker
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install.ps1
```

安装脚本会自动完成：
1. 初始化用户级配置 `%USERPROFILE%\.gemini\config\agy-local-worker\config.json`（若已存在则保留原配置，不覆盖）。
2. 将 `plugin/` 同步安装至 `%USERPROFILE%\.gemini\config\plugins\agy-local-worker\`（支持运行中原地增量更新）。
3. 自动生成带绝对路径的 `mcp_config.json`（标记全部 5 个工具为 `eager` 加载）。
4. 自动执行 MCP Stdio 握手自检与网关连通性检测。

> **安装时直接指定自定义地址与模型**（可选）：
> ```powershell
> powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install.ps1 `
>   -BaseUrl "http://127.0.0.1:11434/v1" `
>   -DefaultModel "qwen3:8b"
> ```

### 2. 健康诊断

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\doctor.ps1
```

检查项包括 Node.js 版本、配置文件合法性、插件文件完整性、网关 `/v1/models` 连通性与 MCP Stdio 零污染握手。

### 3. 卸载插件

```powershell
# 卸载插件本体（默认保留用户 config.json）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\uninstall.ps1

# 如需连同用户配置与日志一起清除
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\uninstall.ps1 -PurgeConfig
```

---

## 配置 URL / 端口与切换子模型

配置持久化存储在 `%USERPROFILE%\.gemini\config\agy-local-worker\config.json`，支持以下 **3 种方式** 随时修改并立即热加载生效：

### 方式一：Antigravity 侧边栏可视化面板（推荐）

在 Antigravity 桌面端右上角菜单（`… → Extensions → Local Worker`）或辅助面板中打开 **Local Worker**：

1. **配置网关 URL / 端口**：输入任意地址（如 `http://127.0.0.1:3425`、`127.0.0.1:11434`），点击 **「保存并应用网关」**，并可保存多个网关预设快速切换。
2. **拉取并选择子模型**：点击 **「拉取模型」** 实时获取该 URL 下的全部模型，支持按关键词过滤，一键点击 **「设为主子模型」** 或 **「+备用」**。
3. **分角色模型与参数调优**：可单独为 `coding`（编码）、`batch`（批处理）、`ask`（长文/日志清洗）指定不同子模型，调整默认推理深度、最大步数与并发数。
4. **连通测试与监控**：点击 **「测试连通」** 实测端到端延迟，底部实时展示近期派单记录与本地已分流 Token 总量；右上角支持 **浅色 / 深色** 主题一键切换。

### 方式二：在对话中直接让主模型配置

直接对 Antigravity 主模型下达指令即可，例如：
- *“拉取 `http://127.0.0.1:3425` 上的可用模型列表，让我选一个作为默认执行子模型”*
- *“把本地模型网关切到 `http://127.0.0.1:11434/v1`，并测试 `qwen3:14b` 的连通性”*
- *“把这三个模块的单元测试拆成批处理任务交给本地子模型并行写完，完成后你来审查 Diff”*

### 方式三：终端交互向导（`agy` CLI / PowerShell）

```powershell
# 启动交互式配置向导（输入 URL -> 列出模型编号 -> 选择默认子模型）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\configure.ps1

# 仅查看当前网关可用模型
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\configure.ps1 -ListModels

# 非交互快捷切换
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\configure.ps1 `
  -BaseUrl "http://127.0.0.1:3425" `
  -Model "workbuddy/deepseek-v4.1-flash" `
  -ReasoningEffort "low"
```

---

## MCP 暴露工具一览

插件向 Antigravity 注册 MCP 服务 `local-worker`（命名空间为 `agy-local-worker_local-worker`），提供 5 个工具：

| 工具名 | 用途 | 关键参数 |
| :--- | :--- | :--- |
| `delegate_coding_task` | 单任务编码、重构、单测或文档修改（含内部多轮 Tool-Calling 闭环） | `task`, `workspace_dir`, `target_files`, `constraints`, `verify_cmd`, `allow_commands`, `model`, `base_url`, `reasoning_effort`, `max_steps` |
| `delegate_batch_tasks` | 多任务并发批处理（自动检测重叠 `target_files` 并降级串行） | `workspace_dir`, `tasks[]`, `max_concurrency` (1–5), `model`, `base_url` |
| `local_model_ask` | 无工具单轮快问 / 大日志与长文件清洗（直接由 MCP 读盘送入本地模型） | `prompt`, `system_prompt`, `file_paths`, `workspace_dir`, `model`, `base_url`, `reasoning_effort`, `response_format_json` |
| `list_local_models` | 实时查询当前或指定 URL 的 `/v1/models` 列表与能力元数据 | `base_url`, `api_key`, `filter`, `only_tool_capable` |
| `configure_local_worker` | 读取或热更新 `config.json`、管理网关预设、切换模型、探活测试 | `action` (`get`/`update`/`select_model`/`save_endpoint`/`switch_endpoint`/`remove_endpoint`/`probe_model`), `base_url`, `default_model`, `fallback_models`, `role_models` |

### 本地 Worker 内部沙箱工具（6 个）

为保证中小型 / Flash 模型工具调用准确率，Worker 内部仅暴露 6 个精简高稳定工具：`read_file`、`edit_file`（校验唯一命中 + CRLF/LF 自适应）、`write_file`、`list_dir`、`grep_search`（优先 `rg`，自动回退纯 Node 扫描）、`run_command`（强制 `cwd` 沙箱 + 输出头尾截断）。

---

## 如何确认子模型确实被调用了？

1. **查看对话中的工具调用行**：主模型不再自己连续执行 `read_file` / `edit_file` / `run_command`，而是只出现一次 `local-worker / delegate_coding_task`（或 `local_model_ask`）调用；展开结果可直接看到 `endpoint_used`、`model_used`、`metrics.steps_used` 与本地 `prompt_tokens` / `completion_tokens`。
2. **查看 Local Worker 侧边栏第 4 栏**：点击「刷新」，底部「最近派单记录（本地消费统计）」会实时追加每次派单的模型 ID、状态、耗时、改动文件数与本地分流 Token 总量。
3. **查看本机审计日志**：
   - 派单流水：`%USERPROFILE%\.gemini\config\agy-local-worker\logs\history.jsonl`
   - 运行日志：`%USERPROFILE%\.gemini\config\agy-local-worker\logs\worker.log`
4. **查看本地网关控制台**：目标端口（如 `3425`）会收到多轮带 `tools` 的 `POST /v1/chat/completions` 请求。

---

## 配置文件说明

配置文件路径：`~/.gemini/config/agy-local-worker/config.json`（完整模板见 [config.example.json](config.example.json)）。

| 字段 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `baseUrl` | `"http://127.0.0.1:3425/v1"` | OpenAI 兼容网关基础地址（自动补全 `/v1`） |
| `apiKey` | `""` | 可选 Bearer Key，留空时不发 `Authorization` 头；可用环境变量 `AGY_LOCAL_WORKER_API_KEY` 覆盖 |
| `defaultModel` | `"workbuddy/deepseek-v4.1-flash"` | 默认执行子模型 ID |
| `fallbackModels` | `["deepseek/deepseek-flash", ...]` | 主模型限流/404/5xx 时的顺序回退模型列表 |
| `roleModels` | `{ "coding": "", "batch": "", "ask": "" }` | 分角色子模型覆盖，留空则跟随 `defaultModel` |
| `endpoints` | `[...]` | 已保存的多网关预设列表（搭配 `activeEndpointId` 快速切换） |
| `defaultReasoningEffort` | `"low"` | 默认推理深度（`none` / `low` / `medium` / `high` / `max`） |
| `reasoningParamStyle` | `"auto"` | `auto`（自动兼容 `reasoning_effort` → `reasoning.effort` → 降级不发并缓存）/ `openai` / `nested` / `none` |
| `defaultMaxSteps` / `maxStepsHardLimit` | `20` / `40` | 单任务默认步数与硬上限 |
| `maxBatchConcurrency` | `3` | 批处理默认最大并发（硬上限 5） |
| `maxConsecutiveVerifyFailures` | `2` | `verify_cmd` 连续失败达到该次数立即熔断交回主模型 |
| `maxReturnedDiffChars` | `12000` | 返回 Diff 字符上限，超出自动写入临时文件并返回 `full_diff_path` |
| `allowShellCommands` | `true` | 是否允许本地子模型在沙箱内执行校验命令 |
| `blockedCommandPatterns` | `[...]` | 高危命令拦截正则列表（拦截 `rm -rf /`、`git push --force`、`git reset --hard`、`curl \| sh` 等） |

支持的环境变量覆盖：`AGY_LOCAL_WORKER_CONFIG`、`AGY_LOCAL_WORKER_BASE_URL`、`AGY_LOCAL_WORKER_API_KEY`、`AGY_LOCAL_WORKER_MODEL`。

---

## 目录结构

```text
agy-local-worker/
├── README.md                                  # 项目说明文档（本文件）
├── config.example.json                        # 运行时默认配置模板
├── docs/
│   └── SPEC.md                                # 原始详细设计规范归档
├── plugin/                                    # 安装到 ~/.gemini/config/plugins/agy-local-worker/
│   ├── plugin.json                            # Antigravity 插件清单
│   ├── README.md                              # Antigravity 插件页内嵌说明
│   ├── logo.svg                               # 插件图标
│   ├── mcp_config.json                        # MCP Stdio 服务声明
│   ├── rules/
│   │   └── AGENTS.md                          # 轻量常驻主从分工规则
│   ├── skills/
│   │   └── local-worker-dispatch/SKILL.md     # 按需加载的派单模板与审查 SOP
│   ├── server/                                # 零依赖 Node.js MCP Server
│   │   ├── index.mjs                          # JSON-RPC 2.0 Stdio 入口与 5 个 MCP 工具
│   │   ├── config.mjs                         # mtime 热加载、持久化、预设与日志
│   │   ├── llm_client.mjs                     # OpenAI 兼容请求 + Reasoning 自适应 + Fallback
│   │   ├── guardrails.mjs                     # 路径/符号链接沙箱与命令黑名单
│   │   ├── tools.mjs                          # 提供给本地模型的 6 个内部工具
│   │   ├── diff_collector.mjs                 # Git/非Git 变更隔离与超长 Diff 裁剪
│   │   ├── agent_loop.mjs                     # 单任务执行循环与熔断器
│   │   └── batch_runner.mjs                   # 并发批处理与文件冲突串行降级
│   └── sidecars/
│       └── local_worker_ui/                   # Antigravity 原生侧边栏可视化面板
│           ├── sidecar.json
│           ├── server.mjs
│           └── ui.mjs
├── scripts/
│   ├── install.ps1                            # Windows 一键安装与握手校验
│   ├── uninstall.ps1                          # 卸载插件（保留用户配置）
│   ├── doctor.ps1                             # 环境与连通性诊断
│   └── configure.ps1                          # 终端交互式 URL/模型配置向导
└── test/
    ├── guardrails.test.mjs                    # 路径逃逸、符号链接逃逸与命令拦截单测
    ├── mcp_protocol.test.mjs                  # MCP Stdio 握手与错误隔离单测
    ├── diff_collector.test.mjs                # Git 脏文件隔离、非Git Diff 与 12KB 落盘单测
    ├── config_and_batch.test.mjs              # URL 规范化、多模型切换、冲突串行与熔断集成测
    └── e2e_worker.test.mjs                    # 对接真实本地网关的端到端冒烟测试
```

---

## 运行自动化测试

```powershell
# 运行全部单测 + Mock 集成测试（完全离线可运行）
node --test test/guardrails.test.mjs test/mcp_protocol.test.mjs test/diff_collector.test.mjs test/config_and_batch.test.mjs

# 运行完整测试套件（含对接真实网关的 E2E 测试，默认 http://127.0.0.1:3425/v1）
node --test test/*.test.mjs

# 自定义 E2E 目标网关与模型
$env:AGY_LOCAL_WORKER_E2E_URL = "http://127.0.0.1:3425/v1"
$env:AGY_LOCAL_WORKER_E2E_MODEL = "workbuddy/deepseek-v4.1-flash"
node --test test/e2e_worker.test.mjs
```

---

## 常见问题

- **修改 URL 或切换模型后需要重启 Antigravity 吗？**  
  不需要。MCP Server 每次工具调用都会基于文件 `mtime` 热加载 `config.json`，在侧边栏、对话工具或 CLI 修改后下一轮立刻生效。
- **支持 Ollama / LM Studio / vLLM / One-API 等其他本地或局域网服务吗？**  
  支持。只要服务提供标准 OpenAI 兼容的 `/v1/models` 与 `/v1/chat/completions` 接口即可；部分网关不支持 `reasoning_effort` 字段时，`reasoningParamStyle: "auto"` 会自动降级并缓存，无需手动折腾。
- **如何避免同时启用两份重复的 `local-worker` MCP？**  
  插件启用后会自动注册其内部的 `mcp_config.json`，请勿再在全局 `~/.gemini/config/mcp_config.json` 中重复添加同名 `local-worker` 条目。
- **想查看完整原始设计规格？**  
  参阅 [docs/SPEC.md](docs/SPEC.md)。
