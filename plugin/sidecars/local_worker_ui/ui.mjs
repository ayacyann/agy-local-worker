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
    .badge.purple { background: var(--lw-purple-soft); color: var(--lw-purple); border-color: var(--lw-purple-border); }
    .badge.gray { background: var(--lw-surface); color: var(--lw-muted); border-color: var(--lw-border); }

    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }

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

    <!-- 3. Role Models & Execution Tuning -->
    <section class="card">
      <div class="card-head">
        <span class="card-title">3. 分角色子模型 & 推理 / 护栏参数</span>
        <button type="button" class="btn sm primary" id="saveTuningBtn">保存参数</button>
      </div>

      <div class="grid-3" style="margin-bottom:8px;">
        <div>
          <label for="roleCodingSelect">编码任务 (coding)</label>
          <select id="roleCodingSelect"></select>
        </div>
        <div>
          <label for="roleBatchSelect">并发批处理 (batch)</label>
          <select id="roleBatchSelect"></select>
        </div>
        <div>
          <label for="roleAskSelect">长文/日志分析 (ask)</label>
          <select id="roleAskSelect"></select>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:8px;">
        <div>
          <label for="reasoningEffortSelect">默认推理深度</label>
          <select id="reasoningEffortSelect">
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
          <select id="reasoningStyleSelect">
            <option value="auto">auto（自动探测降级）</option>
            <option value="openai">openai (reasoning_effort)</option>
            <option value="nested">nested (reasoning.effort)</option>
            <option value="none">none（不发送）</option>
          </select>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:8px;">
        <div>
          <label for="maxStepsInput">默认最大步数 (1-200)</label>
          <input type="number" id="maxStepsInput" min="1" max="200" value="40" />
        </div>
        <div>
          <label for="maxStepsHardLimitInput">步数硬上限 (1-200)</label>
          <input type="number" id="maxStepsHardLimitInput" min="1" max="200" value="100" />
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:8px;">
        <div>
          <label for="requestTimeoutSecInput">单次请求超时 (秒, 5-900)</label>
          <input type="number" id="requestTimeoutSecInput" min="5" max="900" value="180" />
        </div>
        <div>
          <label for="taskTimeoutSecInput">单任务总超时 (秒, 10-3600)</label>
          <input type="number" id="taskTimeoutSecInput" min="10" max="3600" value="600" />
        </div>
      </div>

      <div class="field" style="margin-bottom:8px;">
        <label for="concurrencyInput">批处理最大并发 (1-5，默认 2)</label>
        <input type="number" id="concurrencyInput" min="1" max="5" value="2" />
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="allowShellCheckbox" checked />
        <span>允许本地 Worker 在沙箱内运行校验命令（如 npm test / node --test）</span>
      </label>
    </section>

    <!-- 4. Recent Task History -->
    <section class="card">
      <div class="card-head">
        <span class="card-title">4. 最近派单记录（本地消费统计）</span>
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
      models: [],
      pulledFromUrl: '',
      history: [],
    };
    let toastTimer = null;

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

    function renderConfig() {
      const cfg = state.config;
      if (!cfg) return;

      $('activeModelDisplay').textContent = cfg.defaultModel || '-';
      $('activeUrlDisplay').textContent = cfg.baseUrl || '-';
      $('baseUrlInput').value = cfg.baseUrl || '';
      const activeEp = (cfg.endpoints || []).find((e) => e.id === cfg.activeEndpointId);
      $('endpointNameInput').value = activeEp ? activeEp.name : '';
      $('apiKeyInput').value = '';
      $('apiKeyInput').placeholder = cfg.hasApiKey ? ('已配置: ' + cfg.apiKey + '（留空保持不变）') : '可选，留空不发送';

      $('reasoningEffortSelect').value = cfg.defaultReasoningEffort || 'low';
      $('reasoningStyleSelect').value = cfg.reasoningParamStyle || 'auto';
      $('maxStepsInput').value = String(cfg.defaultMaxSteps || 40);
      $('maxStepsHardLimitInput').value = String(cfg.maxStepsHardLimit || 100);
      $('requestTimeoutSecInput').value = String(Math.round((Number(cfg.requestTimeoutMs) || 180000) / 1000));
      $('taskTimeoutSecInput').value = String(Math.round((Number(cfg.taskTimeoutMs) || 600000) / 1000));
      $('concurrencyInput').value = String(cfg.maxBatchConcurrency || 2);
      $('allowShellCheckbox').checked = Boolean(cfg.allowShellCommands);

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

        const statusBadge = h.status === 'completed' ? 'green' : h.status === 'verify_failed' ? 'amber' : 'gray';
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
        meta.textContent = (h.model_used || '-') + ' · ' + formatTok(tok) + ' tok · ' + sec + ' · ' + (h.files_changed_count || 0) + ' files';

        div.appendChild(line1);
        div.appendChild(meta);
        box.appendChild(div);
      }
    }

    async function loadState() {
      try {
        const data = await postApi('/api/state', {});
        state.config = data.config;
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
        const payload = { baseUrl: targetUrl };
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
      const patch = {
        roleModels: {
          coding: $('roleCodingSelect').value,
          batch: $('roleBatchSelect').value,
          ask: $('roleAskSelect').value,
        },
        defaultReasoningEffort: $('reasoningEffortSelect').value,
        reasoningParamStyle: $('reasoningStyleSelect').value,
        defaultMaxSteps: Number($('maxStepsInput').value) || 40,
        maxStepsHardLimit: Number($('maxStepsHardLimitInput').value) || 100,
        requestTimeoutMs: (Number($('requestTimeoutSecInput').value) || 180) * 1000,
        taskTimeoutMs: (Number($('taskTimeoutSecInput').value) || 600) * 1000,
        maxBatchConcurrency: Number($('concurrencyInput').value) || 2,
        allowShellCommands: $('allowShellCheckbox').checked,
      };
      try {
        const data = await postApi('/api/config/update', patch);
        state.config = data.config;
        renderConfig();
        showToast('角色模型与运行参数已保存（热加载生效）', 'ok');
      } catch (err) {
        showToast('保存参数失败: ' + err.message, 'err');
      }
    }

    async function probeCurrent() {
      $('probeBtn').disabled = true;
      $('probeResultText').textContent = '正在向当前模型发送测试请求...';
      try {
        const data = await postApi('/api/probe', {
          baseUrl: $('baseUrlInput').value.trim() || state.config?.baseUrl,
          model: state.config?.defaultModel,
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
    $('probeBtn').addEventListener('click', probeCurrent);
    $('refreshAllBtn').addEventListener('click', loadState);
    $('modelSearchInput').addEventListener('input', renderModelList);
    $('themeToggleBtn').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(cur === 'light' ? 'dark' : 'light');
    });

    loadState();
  </script>
</body>
</html>`;
}
