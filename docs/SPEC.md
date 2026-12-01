# agy-local-worker — Antigravity 主从模型调度插件开发文档

> **定位**：面向 Google Antigravity（Desktop App 与 `agy` CLI 通用）的轻量主从模型调度插件。  
> **核心模式**：**Gemini 4 Neon（架构规划 + 代码审查）** + **本机 OpenAI 兼容模型（默认 `http://127.0.0.1:3425` 的 `workbuddy/deepseek-v4.1-flash`，负责细碎编码、批量修改、测试与日志处理）**。  
> **适用对象**：本 README 为**可直接交给被控端主机开发者或 AI Agent 按图施工的完整开发与部署规范**。

---

## 1. 背景与设计目标

### 1.1 为什么采用 MCP Worker + Skill 方案
- Antigravity 原生自带 **Orchestrator（调度器）**，但内置 Orchestrator 仅允许在官方白名单模型间组合（如 Neon + Hydrogen），无法将第三方或本机 HTTP 端点设为内置 Executor。
- Antigravity 的 **原生插件体系（Plugin = `mcp_config.json` + `rules/AGENTS.md` + `skills/`）** 在 **Antigravity Desktop App** 与 **Antigravity CLI（`agy`）** 中 100% 通用，一次安装、全端生效。
- 本机 `http://127.0.0.1:3425` 网关已验证支持标准 OpenAI `/v1/models` 与 `/v1/chat/completions` 接口，其中 `workbuddy/deepseek-v4.1-flash` 具备：
  - **1M 上下文窗口 / 128K 输出**
  - 原生 **`tools` / `tool_choice` Function Calling**
  - 可调节 **`reasoning`**（`none` / `low` / `high` / `max`）
  - 同端口还聚合了 `workbuddy/glm-5.3-flash`、`bailian/qwen3.8-flash` 等高性价比模型，支持按需切换。

### 1.2 核心收益与设计原则
1. **最大化节省 Neon Token**：
   - 不在 Neon 上下文中读取大体积源码或几万行测试日志；Neon 只需把「文件路径 + 设计契约 + 验收命令」写成施工单派发给 MCP。
   - 本地 Worker 在内部自主完成多轮读文件、改代码、跑测试、修报错，**全部消耗本地 3425 端口流量，0 消耗 Neon Token**。
   - 任务结束后，MCP **绝不原样回吐几十轮工具调用历史**，仅回传「执行摘要 + 修改文件列表 + 精简 `git diff` + 验收命令结果 + Token/耗时统计」供 Neon 审查。
2. **零重型依赖、秒级启动**：
   - 基于 **Node.js `>= 22`** 原生 `fetch`、ESM 与 `node:child_process` 实现，**无需 `npm install` 外部依赖**（彻底避免被控主机离线或代理异常导致依赖安装失败）。
3. **严格安全护栏与防死循环熔断**：
   - 工作区路径沙箱、高危命令黑名单、最大步数与双层超时限制、连续验证失败熔断回退。
4. **多人并发友好**：
   - 无状态/按任务隔离设计，搭配需求二（多人远程共享 `agy` CLI）时，所有组员并发调用均互不干扰。

---

## 2. 总体架构

```mermaid
flowchart TB
    User["用户需求"] --> Neon["Antigravity 主模型 (Gemini 4 Neon)<br/>需求分析 · 架构设计 · 编写施工单 · 最终 Code Review"]

    subgraph Plugin["原生 Antigravity Plugin: ~/.gemini/config/plugins/agy-local-worker"]
        Rules["rules/AGENTS.md<br/>精简常驻分工原则 (<25行)"]
        Skill["skills/local-worker-dispatch/SKILL.md<br/>按需加载：派单模板与审查SOP"]
        MCPCfg["mcp_config.json<br/>Stdio 启动声明"]
        subgraph Server["server/ (零依赖 Node.js >=22 MCP Server)"]
            Proto["index.mjs<br/>MCP JSON-RPC 2.0 Stdio 传输层"]
            Loop["agent_loop.mjs<br/>多轮 Tool-Calling 执行循环 + 熔断器"]
            Tools["tools.mjs + guardrails.mjs<br/>文件/搜索/命令沙箱工具"]
            Diff["diff_collector.mjs<br/>前后快照与受控体积 Diff 提取"]
            Client["llm_client.mjs<br/>OpenAI 兼容请求 + reasoning 适配"]
        end
    end

    Neon <--> |"MCP Stdio (NDJSON)"| Proto
    Proto --> Loop
    Loop <--> |"POST /v1/chat/completions"| GW["本机模型网关 http://127.0.0.1:3425<br/>workbuddy/deepseek-v4.1-flash 等"]
    Loop --> Tools
    Tools <--> WS["目标工作区文件系统 & 本地终端"]
    Loop --> Diff
    Diff --> |"精炼报告 + 裁剪后 Diff"| Proto
```

---

## 3. 目标目录结构

被控端实现时，建议在项目仓库按如下结构组织，安装脚本会将 `plugin/` 复制到 `%USERPROFILE%\.gemini\config\plugins\agy-local-worker` 并自动写入绝对路径：

```text
agy-local-worker/
├── README.md                          # 本文档
├── config.example.json                # 用户级默认配置模板
├── plugin/                            # 安装到 ~/.gemini/config/plugins/agy-local-worker/
│   ├── plugin.json                    # Antigravity 插件清单
│   ├── mcp_config.json                # MCP Stdio 服务注册（安装时自动填充绝对路径）
│   ├── rules/
│   │   └── AGENTS.md                  # 轻量常驻调度原则
│   ├── skills/
│   │   └── local-worker-dispatch/
│   │       └── SKILL.md               # 详细派单协议与验收 SOP（渐进式按需加载）
│   └── server/
│       ├── index.mjs                  # MCP JSON-RPC 2.0 Stdio 入口
│       ├── config.mjs                 # 读取与热加载 ~/.gemini/config/agy-local-worker/config.json
│       ├── llm_client.mjs             # 127.0.0.1:3425 OpenAI 兼容客户端
│       ├── guardrails.mjs             # 路径沙箱、命令黑名单、并发与步数护栏
│       ├── tools.mjs                  # 提供给本地模型调用的 6 个内部工具
│       ├── diff_collector.mjs         # Git/非Git 变更基线与精简 Diff 收集器
│       ├── agent_loop.mjs             # 单任务 Agentic Loop + 失败熔断器
│       └── batch_runner.mjs           # 多任务并发调度 + 文件冲突检测
├── scripts/
│   ├── install.ps1                    # Windows 一键部署插件 + 校验 3425 连通性
│   ├── uninstall.ps1                  # 卸载插件（保留用户配置）
│   └── doctor.ps1                     # 诊断脚本（Node 版本、3425 网关、MCP 握手测试）
└── test/
    ├── guardrails.test.mjs            # 路径逃逸与危险命令拦截单测
    ├── mcp_protocol.test.mjs          # Stdio JSON-RPC 握手与 tools/list 测试
    ├── diff_collector.test.mjs        # Git / 非 Git Diff 裁剪测试
    └── e2e_worker.test.mjs            # 对接 127.0.0.1:3425 真实端到端冒烟测试
```

---

## 4. 配置文件规范

### 4.1 用户级运行时配置
路径：`~/.gemini/config/agy-local-worker/config.json`（Windows 为 `%USERPROFILE%\.gemini\config\agy-local-worker\config.json`）。  
每次工具调用时通过文件 `mtime` 缓存热加载，修改配置**无需重启 Antigravity**。

```json
{
  "baseUrl": "http://127.0.0.1:3425/v1",
  "apiKey": "",
  "defaultModel": "workbuddy/deepseek-v4.1-flash",
  "fallbackModels": [
    "workbuddy/glm-5.3-flash",
    "bailian/qwen3.8-flash"
  ],
  "defaultReasoningEffort": "low",
  "reasoningParamStyle": "auto",
  "requestTimeoutMs": 120000,
  "taskTimeoutMs": 300000,
  "defaultMaxSteps": 20,
  "maxStepsHardLimit": 40,
  "maxToolOutputChars": 12000,
  "maxReturnedDiffChars": 12000,
  "maxBatchConcurrency": 3,
  "maxConsecutiveVerifyFailures": 2,
  "allowShellCommands": true,
  "blockedCommandPatterns": [
    "rm\\s+-rf\\s+[/~\\\\]",
    "Remove-Item.*-Recurse.*-Force\\s+[A-Za-z]:\\\\",
    "git\\s+push\\s+(--force|-f)",
    "git\\s+reset\\s+--hard",
    "git\\s+clean\\s+-fdx",
    "\\b(format|shutdown|restart-computer|diskpart)\\b",
    "curl\\s+.*\\|\\s*(sh|bash|iex)",
    "Invoke-WebRequest.*\\|\\s*iex"
  ],
  "logLevel": "info"
}
```

> **字段说明**：
> - `reasoningParamStyle`：支持 `"auto"` | `"openai"`（传 `reasoning_effort`）| `"nested"`（传 `reasoning: { effort }`）| `"none"`（不传）。`"auto"` 默认优先使用 `reasoning_effort`，若网关返回 HTTP 400 提示未知字段则自动降级重试并缓存结果。
> - `apiKey`：留空时不发送 `Authorization` 请求头；支持通过环境变量 `AGY_LOCAL_WORKER_API_KEY` 覆盖。

### 4.2 Antigravity 插件清单与 MCP 注册
1. `plugin/plugin.json`：
```json
{
  "name": "agy-local-worker",
  "displayName": "Local Model Worker",
  "version": "1.0.0",
  "description": "Delegates granular coding, refactoring, testing, and log-analysis tasks from Neon to local OpenAI-compatible models (e.g. 127.0.0.1:3425 workbuddy/deepseek-v4.1-flash) with sandbox guardrails and compact diff return."
}
```

2. `plugin/mcp_config.json`（由 `install.ps1` 自动填入真实绝对路径，兼容中文目录与 Windows 反斜杠）：
```json
{
  "mcpServers": {
    "local-worker": {
      "command": "node",
      "args": [
        "C:/Users/<USER>/.gemini/config/plugins/agy-local-worker/server/index.mjs"
      ],
      "env": {
        "AGY_LOCAL_WORKER_CONFIG": "C:/Users/<USER>/.gemini/config/agy-local-worker/config.json"
      }
    }
  }
}
```

> **避坑提示**：
> - 也可同时将相同条目注册到 `~/.gemini/config/mcp_config.json` 作为备选，但若插件已启用，**切勿两处重复注册同名 `local-worker`**，避免工具名冲突。
> - MCP Server 内部一切调试日志**必须写入 `process.stderr` 或 `~/.gemini/config/agy-local-worker/logs/worker.log`**，严禁向 `stdout` 打印任何非 JSON-RPC 内容。

---

## 5. MCP 协议与暴露工具详细设计

### 5.1 Stdio 传输层规范（`server/index.mjs`）
实现标准 MCP Stdio 传输协议（按 `\n` 分隔的 JSON-RPC 2.0 消息，不使用 HTTP `Content-Length` 头）：
- 必需支持方法：
  - `initialize`：协商 `protocolVersion`（兼容 `2025-03-26` 与 `2024-11-05`，回显客户端支持版本或 `2024-11-05`），声明 `capabilities: { tools: {} }` 与 `serverInfo`。
  - `notifications/initialized`：无返回值静默确认。
  - `ping`：返回 `{}`。
  - `tools/list`：返回下方 4 个工具的定义与 JSON Schema。
  - `tools/call`：路由到具体执行器；业务错误返回 `{ content: [{ type: "text", text: JSON.stringify(errObj) }], isError: true }`，确保进程永不因单个任务异常退出。

### 5.2 工具清单与契约

#### 工具 1：`delegate_coding_task`（主力工具）
将具体编码、重构、补单测、文档批改任务派发给本机模型在指定工作区独立执行。

**输入参数（Input Schema）：**
```json
{
  "type": "object",
  "required": ["task", "workspace_dir"],
  "properties": {
    "task": {
      "type": "string",
      "description": "清晰、可独立执行的施工指令（包含目标行为、接口签名、边界条件）。"
    },
    "workspace_dir": {
      "type": "string",
      "description": "工作区绝对路径，所有读写与命令执行均被沙箱限制在此目录内。"
    },
    "target_files": {
      "type": "array",
      "items": { "type": "string" },
      "description": "建议重点阅读或修改的相对路径列表（可选，避免 Worker 盲搜）。"
    },
    "constraints": {
      "type": "array",
      "items": { "type": "string" },
      "description": "硬性架构约束，如“禁止修改公共类型导出”、“保持零外部依赖”。"
    },
    "verify_cmd": {
      "type": "string",
      "description": "本地模型完成修改后应运行的验证命令，如 'npm test' 或 'node --test test/foo.test.mjs'。"
    },
    "allow_commands": {
      "type": "boolean",
      "default": true,
      "description": "是否允许本地模型执行只读/测试 shell 命令。"
    },
    "model": {
      "type": "string",
      "description": "可选覆盖默认模型 ID，例如 'workbuddy/deepseek-v4.1-flash' 或 'workbuddy/glm-5.3-flash'。"
    },
    "reasoning_effort": {
      "type": "string",
      "enum": ["none", "low", "medium", "high", "max"],
      "description": "推理深度；简单机械修改用 'none' 或 'low'，复杂逻辑实现用 'high'。"
    },
    "max_steps": {
      "type": "integer",
      "minimum": 1,
      "maximum": 40,
      "default": 20
    }
  }
}
```

**返回结构（紧凑 Markdown + JSON 尾部摘要，直接供 Neon 审查）：**
```json
{
  "status": "completed | partial | verify_failed | blocked | timeout",
  "model_used": "workbuddy/deepseek-v4.1-flash",
  "summary": "Worker 对完成情况、关键改动与未决问题的精炼中文总结（<=500字）",
  "files_changed": [
    { "path": "src/parser.mjs", "change": "modified", "added": 42, "deleted": 11 }
  ],
  "diff": "受控长度内的 unified diff（超 maxReturnedDiffChars 时附 --stat + 前段关键 hunk + 完整 diff 文件路径）",
  "full_diff_path": "可选，仅当 diff 被截断时写入临时文件供 Neon 按需查看",
  "verification": {
    "command": "node --test test/parser.test.mjs",
    "ran": true,
    "exit_code": 0,
    "output_tail": "截断至最后 2000 字符的测试输出"
  },
  "blockers": [],
  "metrics": {
    "steps_used": 6,
    "duration_ms": 14200,
    "prompt_tokens": 28400,
    "completion_tokens": 3120
  }
}
```

#### 工具 2：`delegate_batch_tasks`（并发批处理工具）
用于将多个**互相独立、不修改同一文件**的细碎子任务（如给 5 个独立模块补单元测试、批量补 JSDoc/类型注释）一次性并发交给本地 Flash 模型执行。

**输入参数：**
- `workspace_dir`（必填）
- `tasks`（必填数组，每项包含 `id`, `task`, `target_files`, `constraints`, `verify_cmd`, `model`, `reasoning_effort`）
- `max_concurrency`（可选，默认取配置 `3`，最大 `5`）

**安全约束（必实现）：**
- 启动前检查所有子任务声明的 `target_files` 是否有交集；若存在重叠文件，**自动将冲突任务降级为串行执行**并在返回中注明，防止并发写坏同一个文件。

#### 工具 3：`local_model_ask`（无工具快问 / 大文本清洗工具）
无需文件修改工具循环的纯推理任务（例如：分析 5 万行构建日志找报错根因、批量翻译 i18n JSON、从大文件提取结构化表格、草拟正则/SQL）。

**输入参数：**
- `prompt`（必填）
- `system_prompt`（可选）
- `file_paths`（可选字符串数组）：**关键省 Token 能力** —— 由 MCP Server 直接从本机磁盘读取这些文件内容拼入本地模型上下文（受 `workspace_dir` 或显式绝对路径限制，总大小可配上限如 400KB），**彻底避免大文件内容进入 Neon 上下文**！
- `model`、`reasoning_effort`、`response_format_json`（可选布尔值，要求输出严格 JSON）。

#### 工具 4：`list_local_models`（模型发现工具）
实时请求 `GET <baseUrl>/models`，返回精简的模型清单（`id`, `display_name`, `context_window`, `tool_call`, `reasoning_levels`），帮助 Neon 或用户在需要时动态挑选模型。

---

## 6. Worker 内部执行循环与核心模块设计

### 6.1 内部工具集（`server/tools.mjs`，供本地模型调用）
保持精简、清晰、高成功率（Flash 模型在工具数 <= 6 时工具调用准确率最高）：

| 内部工具名 | 职责 | 关键安全与稳定性要求 |
| :--- | :--- | :--- |
| `read_file` | 读取文件指定行范围（`start_line`, `end_line`） | 单次最多返回 400 行或 24KB，附带行号，避免一次读爆上下文 |
| `edit_file` | 精确字符串替换（`target` -> `replacement`） | 校验 `target` 唯一命中（若匹配 0 次或多次返回明确报错与行号提示，防止改错位置） |
| `write_file` | 创建新文件或整文件覆盖 | 仅允许在 `workspace_dir` 内写入，自动创建父目录 |
| `list_dir` | 列出目录树（支持 `depth`） | 默认忽略 `node_modules`、`.git`、`dist`、`build`、`.venv` |
| `grep_search` | 在工作区按关键字/正则检索文件与行号 | 优先调用 `rg`（若系统存在），否则回退 Node.js 递归扫描；单次最多返回 80 条命中 |
| `run_command` | 在 `workspace_dir` 下执行校验命令 | 经 `guardrails.mjs` 检查黑名单；强制 `cwd = workspace_dir`；默认超时 60s；输出超 12KB 时保留头 2KB + 尾 10KB |

### 6.2 Agentic Loop 与熔断策略（`server/agent_loop.mjs`）
1. **System Prompt 设计**：
   - 明确告知本地模型其角色为“精确执行工程师”：严格遵守 `constraints`，修改前先用 `read_file` / `grep_search` 确认上下文，优先使用 `edit_file` 做最小改动，改完后必须运行 `verify_cmd`（若有），最后用精炼中文输出总结。
2. **循环控制**：
   - 每轮调用 `POST <baseUrl>/chat/completions`（带 `tools`）。
   - 若返回 `tool_calls`：逐个校验参数与沙箱权限并执行，将 `role: "tool"` 结果追加进消息数组。
   - **验证失败熔断**：记录 `verify_cmd` 连续非零退出次数；达到 `maxConsecutiveVerifyFailures`（默认 2 次）时立即终止循环，返回 `status: "verify_failed"` 与最后一次报错尾巴，交由 Neon 重新分析根因，杜绝小模型原地打转。
   - **重复无效调用熔断**：若连续 3 轮发出完全相同的工具名和参数，直接注入系统提醒要求总结退出，返回 `status: "blocked"`。
   - **总步数与总超时硬上限**：达到 `max_steps` 或 `taskTimeoutMs` 时优雅收尾，仍执行 `diff_collector` 汇报当前已产生的部分变更（`status: "partial"` 或 `"timeout"`）。

### 6.3 变更快照与精简 Diff 收集（`server/diff_collector.mjs`）
- **在 Git 仓库中（优先）**：
  1. Worker 启动前记录已存在的脏文件列表与未跟踪文件集合（`git status --porcelain`），并记录 Worker 实际通过 `edit_file`/`write_file` 触碰过的文件集合 `touchedFiles`。
  2. Worker 结束后，仅对 `touchedFiles`（以及新出现的未跟踪文件）计算 `git diff -- <files>` 和 `git diff --stat -- <files>`，**绝不把用户原本未提交的无关脏文件混进报告**。
- **在非 Git 目录中（降级）**：
  1. 在 `edit_file` / `write_file` 执行前缓存每个文件的原始内容。
  2. 结束后生成最小上下文 Unified Diff（每处变更前后 3 行上下文）。
- **体积裁剪**：
  - 若总 Diff 字符数 <= `maxReturnedDiffChars`（默认 12000），直接完整返回；
  - 若超限：将完整 Diff 写入系统临时目录（`os.tmpdir()/agy-local-worker-diffs/<taskId>.diff`），返回值中提供 `files_changed` 统计 + 截断后的关键片段 + `full_diff_path`。

---

## 7. 配套调度规则与 Skill 模板

### 7.1 `plugin/rules/AGENTS.md`（常驻规则，极简以省 Token）
```markdown
## Local Worker Delegation (Neon Architect + Local Flash Executor)

When MCP server `local-worker` is available, follow a strict **Architect / Executor** split to conserve primary model tokens:
1. **Primary model (you) owns**: requirement clarification, architecture/interface design, complex cross-module root-cause debugging, security/concurrency core logic, and final Code Review.
2. **Delegate to `local-worker` (`delegate_coding_task` / `delegate_batch_tasks` / `local_model_ask`)**: well-scoped implementation from your design, boilerplate/CRUD, repetitive multi-file refactors, unit tests, docs/comments/i18n batch edits, and summarizing large logs or long files.
3. **Token hygiene**: Do NOT read huge files or long logs into your own context just to forward them—pass `file_paths` / `target_files` and let the local 1M-context worker read them directly.
4. **Mandatory review**: Always inspect the returned `diff` and `verification` output before accepting a worker result. If flawed, issue a targeted follow-up task or fix the final edge case directly.
5. For detailed delegation templates and escalation rules, activate the `local-worker-dispatch` skill.
```

### 7.2 `plugin/skills/local-worker-dispatch/SKILL.md`（按需加载）
- YAML Frontmatter：
  - `name: local-worker-dispatch`
  - `description: Use when delegating coding, refactoring, testing, documentation, or large-log analysis tasks to the local OpenAI-compatible worker model (127.0.0.1:3425) and reviewing its diff output.`
- 正文内容规范：
  1. 任务拆分检查表（如何写出一份零歧义施工单：目标、文件路径、接口签名、约束、验证命令）；
  2. 模型与 `reasoning_effort` 选择建议：
     - 纯文本/翻译/注释/机械替换：`workbuddy/deepseek-v4.1-flash` + `reasoning_effort: "none"` 或 `"low"`；
     - 独立模块功能实现/单测编写：`workbuddy/deepseek-v4.1-flash` + `reasoning_effort: "low"` 或 `"high"`；
     - 主模型接口限流/不可用时的备用切换顺序（调用 `list_local_models` 查看备用模型）；
  3. 审查与返工流程（Diff 核对要点、何时二次派单、何时升级回 Neon 亲手修复）。

---

## 8. 被控主机部署与验收测试清单

### 8.1 前置检查
1. 确认被控主机已安装 **Node.js `>= 22.5`**（`node -v`）。
2. 确认本机模型网关运行在 `http://127.0.0.1:3425`：
   ```powershell
   Invoke-RestMethod http://127.0.0.1:3425/v1/models | ConvertTo-Json -Depth 3
   ```

### 8.2 一键安装（`scripts/install.ps1` 应完成以下动作）
1. 创建 `%USERPROFILE%\.gemini\config\agy-local-worker\config.json`（若不存在则从 `config.example.json` 复制，不覆盖已有用户配置）。
2. 将 `plugin/` 同步安装到 `%USERPROFILE%\.gemini\config\plugins\agy-local-worker\`。
3. 自动将 `plugin/mcp_config.json` 中的 `args[0]` 与 `env.AGY_LOCAL_WORKER_CONFIG` 替换为当前用户的真实绝对路径（使用正斜杠 `/` 避免 JSON 转义问题）。
4. 运行内置握手自检（通过管道向 `server/index.mjs` 发送 `initialize` + `tools/list`，确认返回 4 个工具且零 `stdout` 污染）。
5. 提示用户在 Antigravity 桌面端（**Customizations → Installed**）或 CLI（`agy plugin list` / `agy mcp list`）中确认 `agy-local-worker` 已启用。

### 8.3 自动化测试与验收标准（实现完毕后必须全部通过）

| 测试项 | 对应文件 / 命令 | 通过标准 |
| :--- | :--- | :--- |
| 1. 沙箱安全单测 | `node --test test/guardrails.test.mjs` | 拦截 `../` 越界读写、符号链接逃逸、黑名单高危命令；放行合法工作区读写与 `npm test` |
| 2. MCP 协议握手单测 | `node --test test/mcp_protocol.test.mjs` | `initialize`、`ping`、`tools/list`、`tools/call`（含非法参数错误返回）全部符合 JSON-RPC 2.0 且 `stdout` 无任何杂音 |
| 3. Diff 收集与裁剪单测 | `node --test test/diff_collector.test.mjs` | Git 仓库下仅包含 Worker 改动（忽略无关脏文件）；非 Git 仓库正常生成 diff；超 12KB 自动落盘并返回 `full_diff_path` |
| 4. 真实网关 E2E 测试 | `node --test test/e2e_worker.test.mjs` | 在临时目录派发一个小函数 + 单测任务给 `127.0.0.1:3425` `workbuddy/deepseek-v4.1-flash`，成功改文件、跑通单测并返回结构化 Diff 与 Token 统计 |
| 5. Antigravity 实机联调 | 在 Antigravity App 与 `agy` CLI 中分别执行 `/mcp` 与一次真实派单 | 能看到 `local-worker` 的 5 个工具；Neon 拆解任务并调用 `delegate_coding_task` 后正确审阅 Diff 并验收 |

---

## 9. 已实现的扩展能力：可配置 URL / 端口与多模型选择

在满足上述全部需求规范的基础上，本插件实现了全链路 **URL/端口可配置** 与 **多模型动态拉取与切换**（所有变更均持久化写入 `%USERPROFILE%\.gemini\config\agy-local-worker\config.json` 并通过 `mtime` 即时热加载，**无需重启 Antigravity**）：

1. **MCP 工具直控（Antigravity App & `agy` CLI 通用）**：
   - `list_local_models`：支持临时传入任意 `base_url`（如 `127.0.0.1:3425`、`http://127.0.0.1:11434/v1`）和 `api_key`，自动规范化 `/v1`，返回该端点全部可用模型及其 `context_window`、`tool_call`、`reasoning_levels`、当前激活状态。
   - `configure_local_worker`（第 5 个工具）：支持 `get`、`update`、`select_model`、`save_endpoint`、`switch_endpoint`、`remove_endpoint`、`probe_model`，可在对话中直接切换 URL/端口、保存多套网关预设、挑选任意拉取到的模型作为默认子模型（`default_model`）、配置备用列表（`fallback_models`）或按角色（`coding` / `batch` / `ask`）分别指定不同子模型，并可实时连通测试。
   - `delegate_coding_task` / `delegate_batch_tasks` / `local_model_ask` 均支持单次调用传入 `model`、`base_url`、`api_key` 临时覆盖。
2. **Antigravity 原生侧边栏可视化面板（`plugin/sidecars/local_worker_ui/`）**：
   - 零外部依赖，在 Antigravity 桌面端侧边栏打开 **Local Worker** 面板即可编辑 URL/端口、管理网关预设、一键拉取 `/v1/models`、搜索并点选主执行子模型/备用模型/分角色模型、运行连通测试，并实时查看本地分流 Token 统计与近期派单记录。
3. **终端交互配置向导（`scripts/configure.ps1`）**：
   - 面向 `agy` CLI 与 PowerShell 用户，运行 `powershell -ExecutionPolicy Bypass -File scripts\configure.ps1` 即可交互填写 URL/端口、查看编号模型列表并切换执行子模型（支持 `-ListModels`、`-BaseUrl`、`-Model` 等非交互参数）。

