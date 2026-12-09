export function createPanelHtml({ version = '1.0.0' } = {}) {
  return `<!doctype html>
<html lang="zh-CN" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Local Model Worker</title>
  <script src="/preload.js"></script>
  <style>
    :root,
    :root[data-theme="light"] {
      color-scheme: light;
      --lw-bg: #ffffff;
      --lw-surface: #f8fafc;
      --lw-card: #ffffff;
      --lw-card-hover: #f1f5f9;
      --lw-input-bg: #ffffff;
      --lw-border: #e2e8f0;
      --lw-border-strong: #cbd5e1;
      --lw-text: #0f172a;
      --lw-text-secondary: #334155;
      --lw-muted: #64748b;
      --lw-placeholder: #94a3b8;

      --lw-accent: #0284c7;
      --lw-accent-hover: #0369a1;
      --lw-accent-soft: #e0f2fe;
      --lw-accent-border: #7dd3fc;
      --lw-banner-bg: linear-gradient(135deg, #f0f9ff 0%, #ecfdf5 100%);
      --lw-banner-border: #bae6fd;

      --lw-green: #047857;
      --lw-green-dot: #10b981;
      --lw-green-soft: #ecfdf5;
      --lw-green-border: #6ee7b7;

      --lw-amber: #b45309;
      --lw-amber-soft: #fef3c7;
      --lw-amber-border: #fcd34d;

      --lw-red: #b91c1c;
      --lw-red-dot: #ef4444;
      --lw-red-soft: #fef2f2;
      --lw-red-border: #fca5a5;

      --lw-purple: #6d28d9;
      --lw-purple-soft: #f3e8ff;
      --lw-purple-border: #d8b4fe;

      --lw-btn-bg: #ffffff;
      --lw-btn-hover: #f1f5f9;
      --lw-btn-text: #1e293b;

      --lw-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
      --lw-toast-bg: #ffffff;
      --lw-toast-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
      --lw-scroll-track: #f8fafc;
      --lw-scroll-thumb: #cbd5e1;
    }

    :root[data-theme="dark"] {
      color-scheme: dark;
      --lw-bg: #0f141c;
      --lw-surface: #111824;
      --lw-card: #161d28;
      --lw-card-hover: #1c2635;
      --lw-input-bg: #0c1118;
      --lw-border: #273345;
      --lw-border-strong: #36475e;
      --lw-text: #e6edf3;
      --lw-text-secondary: #cbd5e1;
      --lw-muted: #94a3b8;
      --lw-placeholder: #64748b;

      --lw-accent: #38bdf8;
      --lw-accent-hover: #60ccf9;
      --lw-accent-soft: rgba(56, 189, 248, 0.15);
      --lw-accent-border: rgba(56, 189, 248, 0.45);
      --lw-banner-bg: linear-gradient(135deg, rgba(56, 189, 248, 0.14), rgba(52, 211, 153, 0.1));
      --lw-banner-border: rgba(56, 189, 248, 0.35);

      --lw-green: #34d399;
      --lw-green-dot: #34d399;
      --lw-green-soft: rgba(52, 211, 153, 0.14);
      --lw-green-border: rgba(52, 211, 153, 0.4);

      --lw-amber: #fbbf24;
      --lw-amber-soft: rgba(251, 191, 36, 0.15);
      --lw-amber-border: rgba(251, 191, 36, 0.4);

      --lw-red: #f87171;
      --lw-red-dot: #f87171;
      --lw-red-soft: rgba(248, 113, 113, 0.15);
      --lw-red-border: rgba(248, 113, 113, 0.4);

      --lw-purple: #c4b5fd;
      --lw-purple-soft: rgba(167, 139, 250, 0.16);
      --lw-purple-border: rgba(167, 139, 250, 0.4);

      --lw-btn-bg: #1c2533;
      --lw-btn-hover: #263244;
      --lw-btn-text: #e6edf3;

      --lw-shadow: none;
      --lw-toast-bg: #1e293b;
      --lw-toast-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
      --lw-scroll-track: #0f141c;
      --lw-scroll-thumb: #334155;
    }

    * { box-sizing: border-box; }

    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: var(--lw-bg) !important;
      color: var(--lw-text) !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif !important;
      font-size: 13px;
      line-height: 1.45;
      min-height: 100vh;
    }

    .page {
      padding: 12px 12px 24px;
      background: var(--lw-bg);
      color: var(--lw-text);
      min-height: 100vh;
    }

    ::-webkit-scrollbar { width: 7px; height: 7px; }
    ::-webkit-scrollbar-track { background: var(--lw-scroll-track); }
    ::-webkit-scrollbar-thumb { background: var(--lw-scroll-thumb); border-radius: 999px; }

    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }
    .title-wrap { display: flex; align-items: center; gap: 7px; min-width: 0; }
    .title { font-size: 15px; font-weight: 700; color: var(--lw-text); letter-spacing: 0.1px; }
    .ver {
      font-size: 11px;
      color: var(--lw-muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      background: var(--lw-surface);
      border: 1px solid var(--lw-border);
      padding: 1px 7px;
      border-radius: 999px;
    }
    .status-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--lw-placeholder); display: inline-block; flex-shrink: 0; }
    .status-dot.ok { background: var(--lw-green-dot); box-shadow: 0 0 6px rgba(16, 185, 129, 0.55); }
    .status-dot.err { background: var(--lw-red-dot); }

    .card {
      background: var(--lw-card);
      border: 1px solid var(--lw-border);
      border-radius: 10px;
      padding: 12px;
      margin-bottom: 10px;
      box-shadow: var(--lw-shadow);
    }
    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }
    .card-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--lw-text-secondary);
      letter-spacing: 0.2px;
    }

    .row { display: flex; gap: 6px; align-items: center; }
    .field { margin-bottom: 9px; }
    .field:last-child { margin-bottom: 0; }
    label {
      display: block;
      font-size: 11.5px;
      font-weight: 500;
      color: var(--lw-text-secondary);
      margin-bottom: 4px;
    }

    input[type="text"], input[type="password"], input[type="number"], select {
      width: 100%;
      background: var(--lw-input-bg);
      color: var(--lw-text);
      border: 1px solid var(--lw-border-strong);
      border-radius: 7px;
      padding: 7px 9px;
      font-size: 12.5px;
      font-family: inherit;
      outline: none;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
    input::placeholder { color: var(--lw-placeholder); }
    input[type="text"]:focus, input[type="password"]:focus, input[type="number"]:focus, select:focus {
      border-color: var(--lw-accent);
      box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.14);
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }

    .btn {
      border: 1px solid var(--lw-border-strong);
      background: var(--lw-btn-bg);
      color: var(--lw-btn-text);
      border-radius: 7px;
      padding: 6px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s, border-color 0.15s;
    }
    .btn:hover { background: var(--lw-btn-hover); border-color: var(--lw-accent-border); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn.primary {
      background: var(--lw-accent);
      color: #ffffff;
      border-color: var(--lw-accent);
    }
    :root[data-theme="dark"] .btn.primary { color: #06131c; }
    .btn.primary:hover { background: var(--lw-accent-hover); border-color: var(--lw-accent-hover); }
    .btn.success {
      background: var(--lw-green-soft);
      color: var(--lw-green);
      border-color: var(--lw-green-border);
    }
    .btn.success:hover { filter: brightness(0.97); }
    .btn.sm { padding: 4px 8px; font-size: 11.5px; }

    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 9px; }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 500;
      border: 1px solid var(--lw-border-strong);
      background: var(--lw-surface);
      color: var(--lw-text-secondary);
      cursor: pointer;
    }
    .chip:hover { border-color: var(--lw-accent-border); }
    .chip.active {
      border-color: var(--lw-accent-border);
      background: var(--lw-accent-soft);
      color: var(--lw-accent-hover);
      font-weight: 600;
    }
    :root[data-theme="dark"] .chip.active { color: var(--lw-text); }
    .chip .x { opacity: 0.65; margin-left: 2px; font-weight: 700; }
    .chip .x:hover { opacity: 1; color: var(--lw-red); }

    .active-banner {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 10px 12px;
      border-radius: 9px;
      background: var(--lw-banner-bg);
      border: 1px solid var(--lw-banner-border);
      margin-bottom: 10px;
    }
    .active-banner .lbl { font-size: 11.5px; font-weight: 600; color: var(--lw-text-secondary); }
    .active-banner .val {
      font-size: 13.5px;
      font-weight: 700;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      color: var(--lw-accent-hover);
      word-break: break-all;
    }
    :root[data-theme="dark"] .active-banner .val { color: var(--lw-accent); }

    .model-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
      max-height: 310px;
      overflow-y: auto;
      padding-right: 3px;
    }
    .model-item {
      border: 1px solid var(--lw-border);
      border-radius: 8px;
      padding: 9px 10px;
      background: var(--lw-surface);
      transition: border-color 0.15s, background 0.15s;
    }
    .model-item:hover { background: var(--lw-card-hover); border-color: var(--lw-border-strong); }
    .model-item.selected {
      border-color: var(--lw-accent);
      background: var(--lw-accent-soft);
    }
    .model-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .model-id {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      font-weight: 700;
      color: var(--lw-text);
      word-break: break-all;
    }
    .model-sub {
      font-size: 11.5px;
      color: var(--lw-text-secondary);
      margin-top: 5px;
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      align-items: center;
    }

    .badge {
      display: inline-block;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 600;
      border: 1px solid transparent;
    }
    .badge.blue { background: var(--lw-accent-soft); color: var(--lw-accent-hover); border-color: var(--lw-accent-border); }
    :root[data-theme="dark"] .badge.blue { color: var(--lw-accent); }
    .badge.green { background: var(--lw-green-soft); color: var(--lw-green); border-color: var(--lw-green-border); }
    .badge.amber { background: var(--lw-amber-soft); color: var(--lw-amber); border-color: var(--lw-amber-border); }
    .badge.red { background: var(--lw-red-soft); color: var(--lw-red); border-color: var(--lw-red-border); }
    .badge.purple { background: var(--lw-purple-soft); color: var(--lw-purple); border-color: var(--lw-purple-border); }
    .badge.gray { background: var(--lw-surface); color: var(--lw-muted); border-color: var(--lw-border); }

    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }
    @media (max-width: 340px) {
      .grid-3 { grid-template-columns: 1fr; }
    }

    .subhead {
      font-size: 11px;
      font-weight: 700;
      color: var(--lw-muted);
      letter-spacing: 0.25px;
      margin: 10px 0 6px;
      padding-top: 8px;
      border-top: 1px dashed var(--lw-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .subhead.first { margin-top: 2px; padding-top: 0; border-top: none; }

    .hint-box {
      padding: 7px 9px;
      border-radius: 7px;
      font-size: 11.5px;
      line-height: 1.45;
      background: var(--lw-surface);
      border: 1px solid var(--lw-border);
      color: var(--lw-text-secondary);
      margin-top: 6px;
    }
    .hint-box.warn {
      background: var(--lw-amber-soft);
      border-color: var(--lw-amber-border);
      color: var(--lw-amber);
    }
    .hint-box .mono { font-size: 11px; }

    details.tuning-group {
      margin-top: 10px;
      border: 1px solid var(--lw-border);
      border-radius: 8px;
      background: var(--lw-surface);
      padding: 0 9px;
    }
    details.tuning-group[open] { padding-bottom: 9px; }
    details.tuning-group > summary {
      cursor: pointer;
      list-style: none;
      padding: 8px 0;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--lw-text-secondary);
      display: flex;
      align-items: center;
      justify-content: space-between;
      user-select: none;
    }
    details.tuning-group > summary::-webkit-details-marker { display: none; }
    details.tuning-group > summary::after {
      content: '▾';
      font-size: 11px;
      color: var(--lw-muted);
      transition: transform 0.15s;
    }
    details.tuning-group:not([open]) > summary::after { transform: rotate(-90deg); }

    .field-note {
      font-size: 10.5px;
      color: var(--lw-muted);
      margin-top: 2px;
      line-height: 1.35;
    }
    .hidden { display: none !important; }

    .hist-item {
      border-top: 1px solid var(--lw-border);
      padding: 7px 0;
      font-size: 12px;
      color: var(--lw-text);
    }
    .hist-item:first-child { border-top: none; padding-top: 0; }
    .hist-meta {
      color: var(--lw-muted);
      font-size: 11px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      margin-top: 2px;
      word-break: break-all;
    }

    .toast {
      position: fixed;
      bottom: 12px;
      left: 12px;
      right: 12px;
      padding: 9px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      background: var(--lw-toast-bg);
      border: 1px solid var(--lw-accent);
      color: var(--lw-text);
      box-shadow: var(--lw-toast-shadow);
      opacity: 0;
      pointer-events: none;
      transform: translateY(8px);
      transition: opacity 0.18s, transform 0.18s;
      z-index: 99;
    }
    .toast.show { opacity: 1; transform: translateY(0); }
    .toast.err { border-color: var(--lw-red-border); background: var(--lw-red-soft); color: var(--lw-red); }
    .toast.ok { border-color: var(--lw-green-border); background: var(--lw-green-soft); color: var(--lw-green); }

    .muted { color: var(--lw-muted); font-size: 11.5px; }
    .checkbox-row {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      color: var(--lw-text-secondary);
      cursor: pointer;
    }
    .checkbox-row input { width: auto; accent-color: var(--lw-accent); }
  </style>
</head>
<body>
  <main class="page">
    <div class="header">
      <div class="title-wrap">
        <span class="status-dot" id="connDot"></span>
        <span class="title">Local Model Worker</span>
        <span class="ver">v${version}</span>
      </div>
      <div class="row">
        <button type="button" class="btn sm" id="themeToggleBtn" title="切换浅色 / 深色主题">深色</button>
        <button type="button" class="btn sm" id="refreshAllBtn">刷新</button>
      </div>
    </div>

    <div class="active-banner">
      <div class="lbl">当前调度执行子模型（热加载生效，无需重启）</div>
      <div class="val" id="activeModelDisplay">-</div>
      <div class="muted mono" id="activeUrlDisplay">-</div>
      <div class="muted mono" id="activeTuningDisplay">-</div>
    </div>

    <!-- 1. Gateway URL & Endpoints -->
    <section class="card">
      <div class="card-head">
        <span class="card-title">1. 模型网关 URL / 端口配置</span>
        <button type="button" class="btn sm" id="probeBtn">测试连通</button>
      </div>

      <div class="chips" id="endpointChips"></div>

      <div class="field">
        <label for="baseUrlInput">OpenAI 兼容网关地址（支持只填 host:port，自动补全 /v1）</label>
        <div class="row">
          <input type="text" class="mono" id="baseUrlInput" placeholder="http://127.0.0.1:3425/v1" />
          <button type="button" class="btn primary" id="fetchModelsBtn">拉取模型</button>
        </div>
      </div>

      <div class="grid-2">
        <div class="field">
          <label for="endpointNameInput">预设名称（可选）</label>
          <input type="text" id="endpointNameInput" placeholder="如：本机 3425 / Ollama" />
        </div>
        <div class="field">
          <label for="apiKeyInput">API Key（可选，留空不发送）</label>
          <input type="password" id="apiKeyInput" placeholder="保持不变请留空" />
        </div>
      </div>

      <div class="row" style="margin-top:8px; justify-content:space-between;">
        <span class="muted" id="probeResultText">点击「拉取模型」实时获取该 URL 下的全部模型</span>
        <button type="button" class="btn sm success" id="saveEndpointBtn">保存并应用网关</button>
      </div>
    </section>

    <!-- 2. Pulled Models Picker -->
    <section class="card">
      <div class="card-head">
        <span class="card-title">2. 选择执行子模型（从 URL 实时拉取）</span>
        <span class="badge blue" id="modelCountBadge">0 个模型</span>
      </div>

      <div class="field">
        <input type="text" id="modelSearchInput" placeholder="搜索模型 ID / 名称（如 deepseek / flash / qwen / gpt）..." />
      </div>

      <div class="model-list" id="modelList">
        <div class="muted">正在拉取模型列表...</div>
      </div>
    </section>

    <!-- 3. Role Models & Reasoning Strategy -->
    <section class="card">
      <div class="card-head">
        <span class="card-title">3. 分角色子模型 & 推理策略</span>
        <button type="button" class="btn sm primary" id="saveTuningBtn">保存参数</button>
      </div>

      <div class="grid-3" style="margin-bottom:8px;">
        <div>
          <label for="roleCodingSelect">编码任务 (coding)</label>
          <select id="roleCodingSelect" data-tuning="1"></select>
        </div>
        <div>
          <label for="roleBatchSelect">并发批处理 (batch)</label>
          <select id="roleBatchSelect" data-tuning="1"></select>
        </div>
        <div>
          <label for="roleAskSelect">长文/日志分析 (ask)</label>
          <select id="roleAskSelect" data-tuning="1"></select>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:8px;">
        <div>
          <label for="reasoningEffortSelect">默认推理深度</label>
          <select id="reasoningEffortSelect" data-tuning="1">
            <option value="none">none（最快最省）</option>
            <option value="low">low（推荐默认，更快）</option>
            <option value="medium">medium</option>
            <option value="high">high（复杂逻辑）</option>
            <option value="max">max（深度思考）</option>
            <option value="xhigh">xhigh（更深推理）</option>
            <option value="ultra">ultra（极限推理，最慢）</option>
          </select>
        </div>
        <div>
          <label for="reasoningStyleSelect">Reasoning 参数风格</label>
          <select id="reasoningStyleSelect" data-tuning="1">
            <option value="auto">auto（自动探测降级）</option>
            <option value="openai">openai (reasoning_effort)</option>
            <option value="nested">nested (reasoning.effort)</option>
            <option value="none">none（不发送）</option>
          </select>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:8px;">
        <div>
          <label for="maxOutputTokensInput">最大输出 Token (0-262144)</label>
          <input type="number" id="maxOutputTokensInput" min="0" max="262144" step="512" value="0" data-tuning="1" />
          <div class="field-note">填 0 表示不传 max_tokens，跟随网关默认</div>
        </div>
        <div>
          <label for="logLevelSelect">日志级别</label>
          <select id="logLevelSelect" data-tuning="1">
            <option value="debug">debug（最详细）</option>
            <option value="info">info（默认）</option>
            <option value="warn">warn（仅警告与错误）</option>
            <option value="error">error（仅错误）</option>
          </select>
        </div>
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="allowShellCheckbox" checked data-tuning="1" />
        <span>允许本地 Worker 在沙箱内运行校验命令（如 npm test / node --test）</span>
      </label>
    </section>

    <!-- 4. Timeout, Step & Anti-Truncation Tuning -->
    <section class="card">
      <div class="card-head">
        <div class="row" style="min-width:0;">
          <span class="card-title">4. 超时、步数与防截断调参</span>
          <span class="badge amber hidden" id="unsavedBadge">待保存</span>
        </div>
        <div class="row">
          <button type="button" class="btn sm" id="resetTuningBtn" title="恢复所有超时与截断参数为默认值（不影响网关与模型）">恢复默认</button>
          <button type="button" class="btn sm primary" id="saveTuningBtn2">保存参数</button>
        </div>
      </div>

      <div class="subhead first">
        <span>一键场景预设（填入后点击保存生效）</span>
      </div>
      <div class="chips" id="presetChips">
        <span class="chip" data-preset="fast" title="适合 Flash / none-low 轻量改动">快速轻量</span>
        <span class="chip" data-preset="balanced" title="v1.2 默认推荐参数">均衡默认</span>
        <span class="chip" data-preset="long" title="放大超时、步数与读取/输出上限，减少截断">长任务防截断</span>
        <span class="chip" data-preset="deep" title="适合 max / xhigh / ultra 深度思考模型">深度推理</span>
      </div>

      <div class="subhead">
        <span>超时与保活心跳（单位：秒）</span>
      </div>
      <div class="grid-2" style="margin-bottom:8px;">
        <div>
          <label for="requestTimeoutSecInput">单次请求超时 (5-1800s)</label>
          <input type="number" id="requestTimeoutSecInput" min="5" max="1800" step="10" value="180" data-tuning="1" />
        </div>
        <div>
          <label for="taskTimeoutSecInput">单任务总超时 (10-7200s)</label>
          <input type="number" id="taskTimeoutSecInput" min="10" max="7200" step="30" value="600" data-tuning="1" />
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:8px;">
        <div>
          <label for="commandTimeoutSecInput">Shell 命令超时 (5-1800s)</label>
          <input type="number" id="commandTimeoutSecInput" min="5" max="1800" step="5" value="60" data-tuning="1" />
        </div>
        <div>
          <label for="progressHeartbeatSecInput">MCP 进度心跳 (0-120s)</label>
          <input type="number" id="progressHeartbeatSecInput" min="0" max="120" step="5" value="25" data-tuning="1" />
          <div class="field-note">0 = 关闭周期心跳；防长思考客户端断连</div>
        </div>
      </div>

      <div class="grid-3" style="margin-bottom:8px;">
        <div>
          <label for="probeTimeoutSecInput">连通探测 (3-300s)</label>
          <input type="number" id="probeTimeoutSecInput" min="3" max="300" step="5" value="25" data-tuning="1" />
        </div>
        <div>
          <label for="modelsTimeoutSecInput">拉取模型 (3-120s)</label>
          <input type="number" id="modelsTimeoutSecInput" min="3" max="120" step="5" value="15" data-tuning="1" />
        </div>
        <div>
          <label for="grepTimeoutSecInput">代码搜索 (2-120s)</label>
          <input type="number" id="grepTimeoutSecInput" min="2" max="120" step="5" value="15" data-tuning="1" />
        </div>
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="adaptiveTimeoutCheckbox" data-tuning="1" />
        <span>按推理深度自动放大请求 / 任务超时（自适应时长）</span>
      </label>
      <div class="hint-box" id="adaptivePreviewBox">实际生效预览：请求 180s / 任务 600s</div>

      <div class="subhead">
        <span>步数、并发与熔断阈值</span>
      </div>
      <div class="grid-2" style="margin-bottom:8px;">
        <div>
          <label for="maxStepsInput">默认最大步数 (1-200)</label>
          <input type="number" id="maxStepsInput" min="1" max="200" value="40" data-tuning="1" />
        </div>
        <div>
          <label for="maxStepsHardLimitInput">步数硬上限 (1-200)</label>
          <input type="number" id="maxStepsHardLimitInput" min="1" max="200" value="100" data-tuning="1" />
        </div>
      </div>

      <div class="grid-3">
        <div>
          <label for="concurrencyInput">批处理并发 (1-5)</label>
          <input type="number" id="concurrencyInput" min="1" max="5" value="2" data-tuning="1" />
        </div>
        <div>
          <label for="maxVerifyFailuresInput">校验熔断 (1-10)</label>
          <input type="number" id="maxVerifyFailuresInput" min="1" max="10" value="2" data-tuning="1" />
        </div>
        <div>
          <label for="maxRepeatedCallsInput">重复熔断 (2-20)</label>
          <input type="number" id="maxRepeatedCallsInput" min="2" max="20" value="3" data-tuning="1" />
        </div>
      </div>

      <details class="tuning-group" open>
        <summary>防截断与读取 / 搜索上限（可折叠）</summary>
        <div class="grid-2" style="margin-bottom:8px;">
          <div>
            <label for="maxToolOutputCharsInput">命令输出上限 (字符)</label>
            <input type="number" id="maxToolOutputCharsInput" min="1000" max="500000" step="2000" value="12000" data-tuning="1" />
          </div>
          <div>
            <label for="maxReturnedDiffCharsInput">返回 Diff 上限 (字符)</label>
            <input type="number" id="maxReturnedDiffCharsInput" min="1000" max="500000" step="2000" value="12000" data-tuning="1" />
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:8px;">
          <div>
            <label for="maxReadLinesInput">单次读文件行数 (50-5000)</label>
            <input type="number" id="maxReadLinesInput" min="50" max="5000" step="50" value="400" data-tuning="1" />
          </div>
          <div>
            <label for="maxReadBytesKbInput">单次读文件体积 (KB, 4-512)</label>
            <input type="number" id="maxReadBytesKbInput" min="4" max="512" step="4" value="24" data-tuning="1" />
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:8px;">
          <div>
            <label for="maxAskFilesTotalKbInput">Ask 文件总上限 (KB, 4-16384)</label>
            <input type="number" id="maxAskFilesTotalKbInput" min="4" max="16384" step="64" value="400" data-tuning="1" />
          </div>
          <div>
            <label for="maxVerifyOutputTailCharsInput">校验尾部上限 (字符)</label>
            <input type="number" id="maxVerifyOutputTailCharsInput" min="500" max="50000" step="500" value="2000" data-tuning="1" />
          </div>
        </div>

        <div class="grid-3">
          <div>
            <label for="maxSummaryCharsInput">摘要上限 (字符)</label>
            <input type="number" id="maxSummaryCharsInput" min="300" max="20000" step="200" value="1200" data-tuning="1" />
          </div>
          <div>
            <label for="maxGrepMatchesInput">Grep 匹配 (条)</label>
            <input type="number" id="maxGrepMatchesInput" min="10" max="1000" step="10" value="80" data-tuning="1" />
          </div>
          <div>
            <label for="maxListEntriesInput">目录条目 (条)</label>
            <input type="number" id="maxListEntriesInput" min="50" max="3000" step="50" value="300" data-tuning="1" />
          </div>
        </div>
        <div class="field-note" style="margin-top:6px;">
          调大单次读文件行数/体积与命令/Diff 上限，可明显减少长文件反复分段读取与输出截断。
        </div>
      </details>
    </section>

    <!-- 5. Recent Task History -->
    <section class="card">
      <div class="card-head">
        <span class="card-title">5. 最近派单记录（本地消费统计）</span>
        <span class="muted mono" id="totalTokensStat">0 tok</span>
      </div>
      <div id="historyList"><div class="muted">暂无派单记录</div></div>
    </section>
  </main>

  <div class="toast" id="toast"></div>

  <script>
    const $ = (id) => document.getElementById(id);

    let state = {
      config: null,
      defaults: null,
      limits: null,
      multipliers: { none: 1, low: 1, medium: 1.5, high: 2, max: 3, xhigh: 4, ultra: 5 },
      models: [],
      pulledFromUrl: '',
      history: [],
      dirtyTuning: false,
    };
    let toastTimer = null;

    const FALLBACK_DEFAULTS = {
      defaultReasoningEffort: 'low',
      reasoningParamStyle: 'auto',
      adaptiveTimeout: false,
      requestTimeoutMs: 180000,
      taskTimeoutMs: 600000,
      commandTimeoutMs: 60000,
      modelsTimeoutMs: 15000,
      probeTimeoutMs: 25000,
      grepTimeoutMs: 15000,
      progressHeartbeatMs: 25000,
      defaultMaxSteps: 40,
      maxStepsHardLimit: 100,
      maxOutputTokens: 0,
      maxToolOutputChars: 12000,
      maxReturnedDiffChars: 12000,
      maxAskFilesTotalBytes: 409600,
      maxReadLines: 400,
      maxReadBytes: 24576,
      maxGrepMatches: 80,
      maxListEntries: 300,
      maxVerifyOutputTailChars: 2000,
      maxSummaryChars: 1200,
      maxBatchConcurrency: 2,
      maxConsecutiveVerifyFailures: 2,
      maxRepeatedToolCalls: 3,
      allowShellCommands: true,
      logLevel: 'info',
    };

    const TUNING_PRESETS = {
      fast: {
        label: '快速轻量',
        values: {
          adaptiveTimeout: false,
          requestTimeoutMs: 90000,
          taskTimeoutMs: 300000,
          commandTimeoutMs: 45000,
          modelsTimeoutMs: 15000,
          probeTimeoutMs: 20000,
          grepTimeoutMs: 10000,
          progressHeartbeatMs: 20000,
          defaultMaxSteps: 25,
          maxStepsHardLimit: 60,
          maxOutputTokens: 0,
          maxToolOutputChars: 12000,
          maxReturnedDiffChars: 12000,
          maxAskFilesTotalBytes: 409600,
          maxReadLines: 400,
          maxReadBytes: 24576,
          maxGrepMatches: 80,
          maxListEntries: 300,
          maxVerifyOutputTailChars: 2000,
          maxSummaryChars: 1200,
          maxBatchConcurrency: 2,
          maxConsecutiveVerifyFailures: 2,
          maxRepeatedToolCalls: 3,
        },
      },
      balanced: {
        label: '均衡默认',
        values: null,
      },
      long: {
        label: '长任务防截断',
        values: {
          adaptiveTimeout: true,
          requestTimeoutMs: 360000,
          taskTimeoutMs: 1200000,
          commandTimeoutMs: 180000,
          modelsTimeoutMs: 30000,
          probeTimeoutMs: 45000,
          grepTimeoutMs: 30000,
          progressHeartbeatMs: 15000,
          defaultMaxSteps: 80,
          maxStepsHardLimit: 150,
          maxOutputTokens: 0,
          maxToolOutputChars: 32000,
          maxReturnedDiffChars: 32000,
          maxAskFilesTotalBytes: 1048576,
          maxReadLines: 800,
          maxReadBytes: 65536,
          maxGrepMatches: 160,
          maxListEntries: 600,
          maxVerifyOutputTailChars: 6000,
          maxSummaryChars: 3000,
          maxBatchConcurrency: 2,
          maxConsecutiveVerifyFailures: 3,
          maxRepeatedToolCalls: 4,
        },
      },
      deep: {
        label: '深度推理',
        values: {
          adaptiveTimeout: true,
          requestTimeoutMs: 600000,
          taskTimeoutMs: 2400000,
          commandTimeoutMs: 300000,
          modelsTimeoutMs: 45000,
          probeTimeoutMs: 90000,
          grepTimeoutMs: 45000,
          progressHeartbeatMs: 15000,
          defaultMaxSteps: 120,
          maxStepsHardLimit: 200,
          maxOutputTokens: 0,
          maxToolOutputChars: 64000,
          maxReturnedDiffChars: 64000,
          maxAskFilesTotalBytes: 2097152,
          maxReadLines: 1200,
          maxReadBytes: 131072,
          maxGrepMatches: 250,
          maxListEntries: 1000,
          maxVerifyOutputTailChars: 10000,
          maxSummaryChars: 4000,
          maxBatchConcurrency: 1,
          maxConsecutiveVerifyFailures: 4,
          maxRepeatedToolCalls: 5,
        },
      },
    };

    function applyTheme(theme) {
      const safe = theme === 'dark' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', safe);
      $('themeToggleBtn').textContent = safe === 'light' ? '深色' : '浅色';
      try {
        localStorage.setItem('agy_lw_theme', safe);
      } catch {}
    }

    (function initTheme() {
      let saved = 'light';
      try {
        saved = localStorage.getItem('agy_lw_theme') || 'light';
      } catch {}
      applyTheme(saved);
    })();

    function showToast(msg, kind = 'info') {
      const el = $('toast');
      el.textContent = msg;
      el.className = 'toast show' + (kind === 'err' ? ' err' : kind === 'ok' ? ' ok' : '');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { el.className = 'toast'; }, 3200);
    }

    async function postApi(url, body = {}) {
      let res;
      if (window.sidecar && typeof window.sidecar.fetch === 'function') {
        res = await window.sidecar.fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } else {
        const params = new URLSearchParams(window.location.search);
        const token = params.get('token');
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['X-Sidecar-Token'] = token;
        res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        });
      }
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || ('HTTP ' + res.status));
      }
      return data;
    }

    function formatCtx(n) {
      if (!n) return '';
      if (n >= 1000000) return (n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1) + 'M ctx';
      if (n >= 1000) return Math.round(n / 1000) + 'K ctx';
      return n + ' ctx';
    }

    function formatTok(n) {
      const v = Number(n) || 0;
      if (v >= 1000000) return (v / 1000000).toFixed(2) + 'M';
      if (v >= 1000) return (v / 1000).toFixed(1) + 'K';
      return String(v);
    }

    function readIntInput(id, fallback, min, max) {
      const el = $(id);
      if (!el) return fallback;
      const raw = String(el.value ?? '').trim();
      if (raw === '') return fallback;
      const n = Number(raw);
      if (!Number.isFinite(n)) return fallback;
      const rounded = Math.round(n);
      if (min !== undefined && rounded < min) return min;
      if (max !== undefined && rounded > max) return max;
      return rounded;
    }

    function msToSec(ms, fallbackSec) {
      if (ms === undefined || ms === null || !Number.isFinite(Number(ms))) return fallbackSec;
      return Math.round(Number(ms) / 1000);
    }

    function bytesToKb(bytes, fallbackKb) {
      if (bytes === undefined || bytes === null || !Number.isFinite(Number(bytes))) return fallbackKb;
      return Math.round(Number(bytes) / 1024);
    }

    function formatDurationSec(sec) {
      const s = Math.max(0, Math.round(Number(sec) || 0));
      if (s >= 60 && s % 60 === 0) return s + 's (' + (s / 60) + 'm)';
      if (s >= 120) return s + 's (' + (s / 60).toFixed(1) + 'm)';
      return s + 's';
    }

    function setDirtyTuning(dirty) {
      state.dirtyTuning = Boolean(dirty);
      const badge = $('unsavedBadge');
      if (badge) badge.className = 'badge amber' + (state.dirtyTuning ? '' : ' hidden');
    }

    function fillTuningInputs(src) {
      const d = state.defaults || FALLBACK_DEFAULTS;
      const getVal = (k) => (src && src[k] !== undefined && src[k] !== null ? src[k] : d[k]);

      if (src.defaultReasoningEffort !== undefined) {
        $('reasoningEffortSelect').value = getVal('defaultReasoningEffort');
      }
      if (src.reasoningParamStyle !== undefined) {
        $('reasoningStyleSelect').value = getVal('reasoningParamStyle');
      }
      if (src.logLevel !== undefined) {
        $('logLevelSelect').value = getVal('logLevel');
      }
      if (src.allowShellCommands !== undefined) {
        $('allowShellCheckbox').checked = Boolean(getVal('allowShellCommands'));
      }

      $('maxOutputTokensInput').value = String(Math.max(0, Math.round(Number(getVal('maxOutputTokens')) || 0)));
      $('requestTimeoutSecInput').value = String(msToSec(getVal('requestTimeoutMs'), 180));
      $('taskTimeoutSecInput').value = String(msToSec(getVal('taskTimeoutMs'), 600));
      $('commandTimeoutSecInput').value = String(msToSec(getVal('commandTimeoutMs'), 60));
      $('progressHeartbeatSecInput').value = String(msToSec(getVal('progressHeartbeatMs'), 25));
      $('probeTimeoutSecInput').value = String(msToSec(getVal('probeTimeoutMs'), 25));
      $('modelsTimeoutSecInput').value = String(msToSec(getVal('modelsTimeoutMs'), 15));
      $('grepTimeoutSecInput').value = String(msToSec(getVal('grepTimeoutMs'), 15));
      $('adaptiveTimeoutCheckbox').checked = Boolean(getVal('adaptiveTimeout'));

      $('maxStepsInput').value = String(getVal('defaultMaxSteps'));
      $('maxStepsHardLimitInput').value = String(getVal('maxStepsHardLimit'));
      $('concurrencyInput').value = String(getVal('maxBatchConcurrency'));
      $('maxVerifyFailuresInput').value = String(getVal('maxConsecutiveVerifyFailures'));
      $('maxRepeatedCallsInput').value = String(getVal('maxRepeatedToolCalls'));

      $('maxToolOutputCharsInput').value = String(getVal('maxToolOutputChars'));
      $('maxReturnedDiffCharsInput').value = String(getVal('maxReturnedDiffChars'));
      $('maxReadLinesInput').value = String(getVal('maxReadLines'));
      $('maxReadBytesKbInput').value = String(bytesToKb(getVal('maxReadBytes'), 24));
      $('maxAskFilesTotalKbInput').value = String(bytesToKb(getVal('maxAskFilesTotalBytes'), 400));
      $('maxVerifyOutputTailCharsInput').value = String(getVal('maxVerifyOutputTailChars'));
      $('maxSummaryCharsInput').value = String(getVal('maxSummaryChars'));
      $('maxGrepMatchesInput').value = String(getVal('maxGrepMatches'));
      $('maxListEntriesInput').value = String(getVal('maxListEntries'));

      updateAdaptivePreview();
    }

    function updateAdaptivePreview() {
      const box = $('adaptivePreviewBox');
      if (!box) return;
      const limits = state.limits || {};
      const maxReqSec = Math.round((limits.requestTimeoutMs?.max || 1800000) / 1000);
      const maxTaskSec = Math.round((limits.taskTimeoutMs?.max || 7200000) / 1000);
      const effort = $('reasoningEffortSelect').value || 'low';
      const adaptive = $('adaptiveTimeoutCheckbox').checked;
      const baseReqSec = readIntInput('requestTimeoutSecInput', 180, 5, maxReqSec);
      const baseTaskSec = readIntInput('taskTimeoutSecInput', 600, 10, maxTaskSec);
      const defSteps = readIntInput('maxStepsInput', 40, 1, 200);
      const hardSteps = readIntInput('maxStepsHardLimitInput', 100, 1, 200);

      const mult = adaptive ? (Number(state.multipliers?.[effort]) || 1) : 1;
      const effReqSec = Math.min(maxReqSec, Math.round(baseReqSec * mult));
      const effTaskSec = Math.min(maxTaskSec, Math.max(effReqSec, Math.round(baseTaskSec * mult)));

      const warnings = [];
      if (baseReqSec > baseTaskSec) {
        warnings.push('单次请求超时大于总超时，保存时将自动拉齐总超时至 ' + baseReqSec + 's');
      }
      if (defSteps > hardSteps) {
        warnings.push('默认最大步数大于硬上限，保存时将自动提高硬上限至 ' + defSteps);
      }

      const modeText = adaptive
        ? ('自适应已开启 · 推理 ' + effort + ' (×' + mult + ') → 实际：请求 ' + formatDurationSec(effReqSec) + ' / 任务 ' + formatDurationSec(effTaskSec))
        : ('固定时长 · 推理 ' + effort + ' → 实际：请求 ' + formatDurationSec(baseReqSec) + ' / 任务 ' + formatDurationSec(Math.max(baseReqSec, baseTaskSec)));

      box.className = 'hint-box' + (warnings.length > 0 ? ' warn' : '');
      box.textContent = warnings.length > 0 ? (modeText + '；注意：' + warnings.join('；')) : modeText;
    }

    function updatePresetChipHighlight(activeKey) {
      const chips = document.querySelectorAll('#presetChips .chip');
      for (const c of chips) {
        c.className = 'chip' + (activeKey && c.dataset.preset === activeKey ? ' active' : '');
      }
    }

    function applyPreset(key) {
      const preset = TUNING_PRESETS[key];
      if (!preset) return;
      const values = key === 'balanced'
        ? { ...(state.defaults || FALLBACK_DEFAULTS) }
        : preset.values;
      if (key === 'balanced') {
        delete values.defaultReasoningEffort;
        delete values.reasoningParamStyle;
        delete values.allowShellCommands;
        delete values.logLevel;
      }
      fillTuningInputs(values);
      updatePresetChipHighlight(key);
      setDirtyTuning(true);
      showToast('已填入「' + preset.label + '」预设，点击「保存参数」立即生效', 'info');
    }

    function renderConfig() {
      const cfg = state.config;
      if (!cfg) return;

      $('activeModelDisplay').textContent = cfg.defaultModel || '-';
      $('activeUrlDisplay').textContent = cfg.baseUrl || '-';
      const effMult = cfg.adaptiveTimeout ? (Number(state.multipliers?.[cfg.defaultReasoningEffort]) || 1) : 1;
      const reqSec = msToSec(cfg.requestTimeoutMs, 180);
      const taskSec = msToSec(cfg.taskTimeoutMs, 600);
      const outK = Math.round((Number(cfg.maxToolOutputChars) || 12000) / 1000) + 'K';
      $('activeTuningDisplay').textContent =
        '推理: ' + (cfg.defaultReasoningEffort || 'low') +
        (cfg.adaptiveTimeout ? (' (自适应×' + effMult + ')') : '') +
        ' · 超时 ' + reqSec + 's/' + taskSec + 's' +
        ' · 步数 ' + (cfg.defaultMaxSteps || 40) + '/' + (cfg.maxStepsHardLimit || 100) +
        ' · 截断 ' + outK;

      $('baseUrlInput').value = cfg.baseUrl || '';
      const activeEp = (cfg.endpoints || []).find((e) => e.id === cfg.activeEndpointId);
      $('endpointNameInput').value = activeEp ? activeEp.name : '';
      $('apiKeyInput').value = '';
      $('apiKeyInput').placeholder = cfg.hasApiKey ? ('已配置: ' + cfg.apiKey + '（留空保持不变）') : '可选，留空不发送';

      fillTuningInputs(cfg);
      updatePresetChipHighlight('');
      setDirtyTuning(false);

      renderEndpointChips();
      renderRoleSelects();
      renderModelList();
    }

    function renderEndpointChips() {
      const cfg = state.config;
      const box = $('endpointChips');
      box.innerHTML = '';
      for (const ep of (cfg.endpoints || [])) {
        const chip = document.createElement('span');
        chip.className = 'chip' + (ep.id === cfg.activeEndpointId ? ' active' : '');
        const label = document.createElement('span');
        label.textContent = ep.name;
        label.title = ep.baseUrl;
        chip.appendChild(label);
        chip.addEventListener('click', () => switchEndpoint(ep.id));

        if ((cfg.endpoints || []).length > 1) {
          const del = document.createElement('span');
          del.className = 'x';
          del.textContent = '×';
          del.title = '删除预设';
          del.addEventListener('click', (e) => {
            e.stopPropagation();
            removeEndpoint(ep.id);
          });
          chip.appendChild(del);
        }
        box.appendChild(chip);
      }
    }

    function renderRoleSelects() {
      const cfg = state.config;
      if (!cfg) return;
      const modelIds = new Set(state.models.map((m) => m.id));
      if (cfg.defaultModel) modelIds.add(cfg.defaultModel);
      for (const r of ['coding', 'batch', 'ask']) {
        if (cfg.roleModels?.[r]) modelIds.add(cfg.roleModels[r]);
      }
      const sorted = [...modelIds];

      const mapping = [
        ['roleCodingSelect', cfg.roleModels?.coding || ''],
        ['roleBatchSelect', cfg.roleModels?.batch || ''],
        ['roleAskSelect', cfg.roleModels?.ask || ''],
      ];
      for (const [elId, currentVal] of mapping) {
        const sel = $(elId);
        sel.innerHTML = '';
        const defOpt = document.createElement('option');
        defOpt.value = '';
        defOpt.textContent = '跟随默认 (' + (cfg.defaultModel || '-') + ')';
        sel.appendChild(defOpt);
        for (const id of sorted) {
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = id;
          sel.appendChild(opt);
        }
        sel.value = currentVal;
      }
    }

    function renderModelList() {
      const cfg = state.config;
      const box = $('modelList');
      const query = ($('modelSearchInput').value || '').trim().toLowerCase();
      const filtered = state.models.filter((m) => {
        if (!query) return true;
        return (
          m.id.toLowerCase().includes(query) ||
          (m.display_name || '').toLowerCase().includes(query) ||
          (m.owned_by || '').toLowerCase().includes(query)
        );
      });

      $('modelCountBadge').textContent = filtered.length + ' / ' + state.models.length + ' 个模型';
      box.innerHTML = '';

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'muted';
        empty.textContent = state.models.length === 0
          ? '当前 URL 未拉取到模型，请检查网关地址与端口后点击「拉取模型」。'
          : '没有匹配搜索条件的模型。';
        box.appendChild(empty);
        return;
      }

      const fallbacks = new Set(cfg?.fallbackModels || []);
      for (const m of filtered) {
        const isDefault = cfg && m.id === cfg.defaultModel;
        const isFallback = fallbacks.has(m.id);

        const item = document.createElement('div');
        item.className = 'model-item' + (isDefault ? ' selected' : '');

        const top = document.createElement('div');
        top.className = 'model-top';

        const idEl = document.createElement('div');
        idEl.className = 'model-id';
        idEl.textContent = m.id;
        top.appendChild(idEl);

        const actions = document.createElement('div');
        actions.className = 'row';

        const useBtn = document.createElement('button');
        useBtn.type = 'button';
        useBtn.className = isDefault ? 'btn sm success' : 'btn sm primary';
        useBtn.textContent = isDefault ? '当前主子模型' : '设为主子模型';
        useBtn.disabled = isDefault;
        useBtn.addEventListener('click', () => selectDefaultModel(m.id));
        actions.appendChild(useBtn);

        const fbBtn = document.createElement('button');
        fbBtn.type = 'button';
        fbBtn.className = 'btn sm';
        fbBtn.textContent = isFallback ? '取消备用' : '+备用';
        fbBtn.addEventListener('click', () => toggleFallbackModel(m.id));
        actions.appendChild(fbBtn);

        top.appendChild(actions);
        item.appendChild(top);

        const sub = document.createElement('div');
        sub.className = 'model-sub';
        if (m.display_name && m.display_name !== m.id) {
          const dn = document.createElement('span');
          dn.textContent = m.display_name;
          sub.appendChild(dn);
        }
        if (m.context_window) {
          const b = document.createElement('span');
          b.className = 'badge blue';
          b.textContent = formatCtx(m.context_window);
          sub.appendChild(b);
        }
        if (m.tool_call) {
          const b = document.createElement('span');
          b.className = 'badge green';
          b.textContent = 'Tools';
          sub.appendChild(b);
        }
        if (m.reasoning) {
          const b = document.createElement('span');
          b.className = 'badge purple';
          b.textContent = m.reasoning_levels?.length ? ('Reasoning: ' + m.reasoning_levels.join('/')) : 'Reasoning';
          sub.appendChild(b);
        }
        if (isFallback) {
          const b = document.createElement('span');
          b.className = 'badge amber';
          b.textContent = '备用';
          sub.appendChild(b);
        }
        item.appendChild(sub);
        box.appendChild(item);
      }
    }

    function renderHistory() {
      const box = $('historyList');
      const items = state.history || [];
      let totalTok = 0;
      for (const h of items) {
        totalTok += (Number(h.prompt_tokens) || 0) + (Number(h.completion_tokens) || 0);
      }
      $('totalTokensStat').textContent = '已分流 ' + formatTok(totalTok) + ' tok';

      if (items.length === 0) {
        box.innerHTML = '<div class="muted">暂无派单记录</div>';
        return;
      }

      box.innerHTML = '';
      for (const h of items.slice(0, 10)) {
        const div = document.createElement('div');
        div.className = 'hist-item';

        const statusBadge =
          h.status === 'completed' ? 'green'
            : (h.status === 'timeout' || h.status === 'blocked') ? 'red'
              : (h.status === 'verify_failed' || h.status === 'partial') ? 'amber'
                : 'gray';
        const line1 = document.createElement('div');
        line1.className = 'row';
        line1.style.justifyContent = 'space-between';

        const preview = document.createElement('span');
        preview.textContent = h.task_preview || h.task_id || '-';
        preview.style.overflow = 'hidden';
        preview.style.textOverflow = 'ellipsis';
        preview.style.whiteSpace = 'nowrap';
        preview.style.maxWidth = '74%';

        const badge = document.createElement('span');
        badge.className = 'badge ' + statusBadge;
        badge.textContent = h.status || 'done';

        line1.appendChild(preview);
        line1.appendChild(badge);

        const meta = document.createElement('div');
        meta.className = 'hist-meta';
        const tok = (Number(h.prompt_tokens) || 0) + (Number(h.completion_tokens) || 0);
        const sec = ((Number(h.duration_ms) || 0) / 1000).toFixed(1) + 's';
        const stepsText = h.steps_used ? (' · ' + h.steps_used + ' steps') : '';
        meta.textContent = (h.model_used || '-') + ' · ' + formatTok(tok) + ' tok · ' + sec + stepsText + ' · ' + (h.files_changed_count || 0) + ' files';

        div.appendChild(line1);
        div.appendChild(meta);
        box.appendChild(div);
      }
    }

    async function loadState() {
      try {
        const data = await postApi('/api/state', {});
        state.config = data.config;
        state.defaults = data.defaults || FALLBACK_DEFAULTS;
        state.limits = data.limits || null;
        if (data.reasoning_multipliers) {
          state.multipliers = data.reasoning_multipliers;
        }
        state.history = data.history || [];
        renderConfig();
        renderHistory();
        await fetchModels(state.config.baseUrl, '', true);
      } catch (err) {
        $('connDot').className = 'status-dot err';
        showToast('加载配置失败: ' + err.message, 'err');
      }
    }

    async function fetchModels(urlOverride, keyOverride, silent = false) {
      const targetUrl = (urlOverride !== undefined ? urlOverride : $('baseUrlInput').value).trim();
      const targetKey = keyOverride !== undefined ? keyOverride : $('apiKeyInput').value;
      $('fetchModelsBtn').disabled = true;
      try {
        const payload = {
          baseUrl: targetUrl,
          timeoutMs: readIntInput('modelsTimeoutSecInput', 15, 3, 120) * 1000,
        };
        if (targetKey) payload.apiKey = targetKey;
        const data = await postApi('/api/models', payload);
        state.models = data.models || [];
        state.pulledFromUrl = data.baseUrl;
        $('connDot').className = 'status-dot ok';
        $('probeResultText').textContent = '已连接 ' + data.baseUrl + '，拉取到 ' + state.models.length + ' 个模型';
        renderRoleSelects();
        renderModelList();
        if (!silent) showToast('成功拉取 ' + state.models.length + ' 个模型', 'ok');
      } catch (err) {
        state.models = [];
        $('connDot').className = 'status-dot err';
        $('probeResultText').textContent = '连接失败: ' + err.message;
        renderModelList();
        if (!silent) showToast('拉取模型失败: ' + err.message, 'err');
      } finally {
        $('fetchModelsBtn').disabled = false;
      }
    }

    async function saveEndpoint() {
      const baseUrl = $('baseUrlInput').value.trim();
      if (!baseUrl) {
        showToast('请输入网关 URL / 端口', 'err');
        return;
      }
      const name = $('endpointNameInput').value.trim();
      const apiKey = $('apiKeyInput').value;
      const body = { baseUrl, name, activate: true };
      if (apiKey !== '') body.apiKey = apiKey;

      try {
        const data = await postApi('/api/endpoint/save', body);
        state.config = data.config;
        renderConfig();
        showToast('网关已保存并立即生效', 'ok');
        await fetchModels(state.config.baseUrl, '', true);
      } catch (err) {
        showToast('保存网关失败: ' + err.message, 'err');
      }
    }

    async function switchEndpoint(id) {
      try {
        const data = await postApi('/api/endpoint/switch', { id });
        state.config = data.config;
        renderConfig();
        showToast('已切换网关: ' + state.config.baseUrl, 'ok');
        await fetchModels(state.config.baseUrl, '', true);
      } catch (err) {
        showToast('切换网关失败: ' + err.message, 'err');
      }
    }

    async function removeEndpoint(id) {
      try {
        const data = await postApi('/api/endpoint/remove', { id });
        state.config = data.config;
        renderConfig();
        showToast('已删除网关预设', 'ok');
        await fetchModels(state.config.baseUrl, '', true);
      } catch (err) {
        showToast('删除失败: ' + err.message, 'err');
      }
    }

    async function selectDefaultModel(modelId) {
      const patch = { defaultModel: modelId };
      if (state.pulledFromUrl && state.pulledFromUrl !== state.config?.baseUrl) {
        patch.baseUrl = state.pulledFromUrl;
      }
      try {
        const data = await postApi('/api/config/update', patch);
        state.config = data.config;
        renderConfig();
        showToast('已将主执行子模型切换为: ' + modelId, 'ok');
      } catch (err) {
        showToast('切换模型失败: ' + err.message, 'err');
      }
    }

    async function toggleFallbackModel(modelId) {
      const current = [...(state.config?.fallbackModels || [])];
      const idx = current.indexOf(modelId);
      if (idx >= 0) current.splice(idx, 1);
      else current.push(modelId);
      try {
        const data = await postApi('/api/config/update', { fallbackModels: current });
        state.config = data.config;
        renderConfig();
        showToast(idx >= 0 ? '已移出备用列表' : '已加入备用列表', 'ok');
      } catch (err) {
        showToast('更新备用模型失败: ' + err.message, 'err');
      }
    }

    async function saveTuning() {
      const limits = state.limits || {};
      const lim = (k, defMin, defMax) => ({
        min: limits[k]?.min !== undefined ? limits[k].min : defMin,
        max: limits[k]?.max !== undefined ? limits[k].max : defMax,
      });

      const reqLim = lim('requestTimeoutMs', 5000, 1800000);
      const taskLim = lim('taskTimeoutMs', 10000, 7200000);
      const cmdLim = lim('commandTimeoutMs', 5000, 1800000);
      const modelsLim = lim('modelsTimeoutMs', 3000, 120000);
      const probeLim = lim('probeTimeoutMs', 3000, 300000);
      const grepLim = lim('grepTimeoutMs', 2000, 120000);
      const hbLim = lim('progressHeartbeatMs', 0, 120000);
      const stepsLim = lim('defaultMaxSteps', 1, 200);
      const hardLim = lim('maxStepsHardLimit', 1, 200);
      const outTokLim = lim('maxOutputTokens', 0, 262144);
      const toolOutLim = lim('maxToolOutputChars', 1000, 500000);
      const diffLim = lim('maxReturnedDiffChars', 1000, 500000);
      const askLim = lim('maxAskFilesTotalBytes', 4096, 16 * 1024 * 1024);
      const readLinesLim = lim('maxReadLines', 50, 5000);
      const readBytesLim = lim('maxReadBytes', 4096, 512 * 1024);
      const grepMatchLim = lim('maxGrepMatches', 10, 1000);
      const listLim = lim('maxListEntries', 50, 3000);
      const tailLim = lim('maxVerifyOutputTailChars', 500, 50000);
      const sumLim = lim('maxSummaryChars', 300, 20000);
      const concLim = lim('maxBatchConcurrency', 1, 5);
      const verifyLim = lim('maxConsecutiveVerifyFailures', 1, 10);
      const repLim = lim('maxRepeatedToolCalls', 2, 20);

      const defaultMaxSteps = readIntInput('maxStepsInput', 40, stepsLim.min, stepsLim.max);
      const maxStepsHardLimit = Math.max(
        defaultMaxSteps,
        readIntInput('maxStepsHardLimitInput', 100, hardLim.min, hardLim.max)
      );
      const requestTimeoutMs = readIntInput('requestTimeoutSecInput', 180, Math.ceil(reqLim.min / 1000), Math.floor(reqLim.max / 1000)) * 1000;
      const taskTimeoutMs = Math.max(
        requestTimeoutMs,
        readIntInput('taskTimeoutSecInput', 600, Math.ceil(taskLim.min / 1000), Math.floor(taskLim.max / 1000)) * 1000
      );

      const patch = {
        roleModels: {
          coding: $('roleCodingSelect').value,
          batch: $('roleBatchSelect').value,
          ask: $('roleAskSelect').value,
        },
        defaultReasoningEffort: $('reasoningEffortSelect').value,
        reasoningParamStyle: $('reasoningStyleSelect').value,
        logLevel: $('logLevelSelect').value,
        allowShellCommands: $('allowShellCheckbox').checked,
        adaptiveTimeout: $('adaptiveTimeoutCheckbox').checked,
        requestTimeoutMs,
        taskTimeoutMs: Math.min(taskLim.max, taskTimeoutMs),
        commandTimeoutMs: readIntInput('commandTimeoutSecInput', 60, Math.ceil(cmdLim.min / 1000), Math.floor(cmdLim.max / 1000)) * 1000,
        modelsTimeoutMs: readIntInput('modelsTimeoutSecInput', 15, Math.ceil(modelsLim.min / 1000), Math.floor(modelsLim.max / 1000)) * 1000,
        probeTimeoutMs: readIntInput('probeTimeoutSecInput', 25, Math.ceil(probeLim.min / 1000), Math.floor(probeLim.max / 1000)) * 1000,
        grepTimeoutMs: readIntInput('grepTimeoutSecInput', 15, Math.ceil(grepLim.min / 1000), Math.floor(grepLim.max / 1000)) * 1000,
        progressHeartbeatMs: readIntInput('progressHeartbeatSecInput', 25, Math.ceil(hbLim.min / 1000), Math.floor(hbLim.max / 1000)) * 1000,
        defaultMaxSteps,
        maxStepsHardLimit: Math.min(hardLim.max, maxStepsHardLimit),
        maxOutputTokens: readIntInput('maxOutputTokensInput', 0, outTokLim.min, outTokLim.max),
        maxToolOutputChars: readIntInput('maxToolOutputCharsInput', 12000, toolOutLim.min, toolOutLim.max),
        maxReturnedDiffChars: readIntInput('maxReturnedDiffCharsInput', 12000, diffLim.min, diffLim.max),
        maxAskFilesTotalBytes: readIntInput('maxAskFilesTotalKbInput', 400, Math.ceil(askLim.min / 1024), Math.floor(askLim.max / 1024)) * 1024,
        maxReadLines: readIntInput('maxReadLinesInput', 400, readLinesLim.min, readLinesLim.max),
        maxReadBytes: readIntInput('maxReadBytesKbInput', 24, Math.ceil(readBytesLim.min / 1024), Math.floor(readBytesLim.max / 1024)) * 1024,
        maxGrepMatches: readIntInput('maxGrepMatchesInput', 80, grepMatchLim.min, grepMatchLim.max),
        maxListEntries: readIntInput('maxListEntriesInput', 300, listLim.min, listLim.max),
        maxVerifyOutputTailChars: readIntInput('maxVerifyOutputTailCharsInput', 2000, tailLim.min, tailLim.max),
        maxSummaryChars: readIntInput('maxSummaryCharsInput', 1200, sumLim.min, sumLim.max),
        maxBatchConcurrency: readIntInput('concurrencyInput', 2, concLim.min, concLim.max),
        maxConsecutiveVerifyFailures: readIntInput('maxVerifyFailuresInput', 2, verifyLim.min, verifyLim.max),
        maxRepeatedToolCalls: readIntInput('maxRepeatedCallsInput', 3, repLim.min, repLim.max),
      };
      try {
        const data = await postApi('/api/config/update', patch);
        state.config = data.config;
        renderConfig();
        showToast('全部运行、超时与防截断参数已保存（热加载生效）', 'ok');
      } catch (err) {
        showToast('保存参数失败: ' + err.message, 'err');
      }
    }

    async function resetTuningDefaults() {
      const defaults = { ...(state.defaults || FALLBACK_DEFAULTS) };
      try {
        const data = await postApi('/api/config/update', defaults);
        state.config = data.config;
        renderConfig();
        showToast('已恢复默认超时与防截断参数（已保留网关与模型）', 'ok');
      } catch (err) {
        showToast('恢复默认失败: ' + err.message, 'err');
      }
    }

    async function probeCurrent() {
      $('probeBtn').disabled = true;
      $('probeResultText').textContent = '正在向当前模型发送测试请求...';
      try {
        const data = await postApi('/api/probe', {
          baseUrl: $('baseUrlInput').value.trim() || state.config?.baseUrl,
          model: state.config?.defaultModel,
          timeoutMs: readIntInput('probeTimeoutSecInput', 25, 3, 300) * 1000,
        });
        $('connDot').className = 'status-dot ok';
        $('probeResultText').textContent = '连通正常 (' + data.probe.duration_ms + 'ms): ' + data.probe.modelUsed + ' -> "' + data.probe.reply + '"';
        showToast('模型连通测试通过 (' + data.probe.duration_ms + 'ms)', 'ok');
      } catch (err) {
        $('connDot').className = 'status-dot err';
        $('probeResultText').textContent = '测试失败: ' + err.message;
        showToast('连通测试失败: ' + err.message, 'err');
      } finally {
        $('probeBtn').disabled = false;
      }
    }

    $('fetchModelsBtn').addEventListener('click', () => fetchModels());
    $('saveEndpointBtn').addEventListener('click', saveEndpoint);
    $('saveTuningBtn').addEventListener('click', saveTuning);
    $('saveTuningBtn2').addEventListener('click', saveTuning);
    $('resetTuningBtn').addEventListener('click', resetTuningDefaults);
    $('probeBtn').addEventListener('click', probeCurrent);
    $('refreshAllBtn').addEventListener('click', loadState);
    $('modelSearchInput').addEventListener('input', renderModelList);
    $('themeToggleBtn').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(cur === 'light' ? 'dark' : 'light');
    });

    for (const chip of document.querySelectorAll('#presetChips .chip')) {
      chip.addEventListener('click', () => applyPreset(chip.dataset.preset));
    }
    for (const el of document.querySelectorAll('[data-tuning="1"]')) {
      const evt = (el.tagName === 'SELECT' || el.type === 'checkbox') ? 'change' : 'input';
      el.addEventListener(evt, () => {
        setDirtyTuning(true);
        updatePresetChipHighlight('');
        updateAdaptivePreview();
      });
    }

    loadState();
  </script>
</body>
</html>`;
}
