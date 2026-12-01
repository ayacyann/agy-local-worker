import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const VALID_REASONING_EFFORTS = ['none', 'low', 'medium', 'high', 'max', 'xhigh', 'ultra'];
export const VALID_REASONING_STYLES = ['auto', 'openai', 'nested', 'none'];
export const VALID_ROLES = ['coding', 'batch', 'ask'];

export const DEFAULT_CONFIG = Object.freeze({
  baseUrl: 'http://127.0.0.1:3425/v1',
  apiKey: '',
  defaultModel: 'workbuddy/deepseek-v4.1-flash',
  fallbackModels: ['deepseek/deepseek-flash', 'deepseek/deepseek-v4-pro'],
  roleModels: {
    coding: '',
    batch: '',
    ask: '',
  },
  activeEndpointId: 'local-3425',
  endpoints: [
    {
      id: 'local-3425',
      name: 'Local Gateway (3425)',
      baseUrl: 'http://127.0.0.1:3425/v1',
      apiKey: '',
      defaultModel: 'workbuddy/deepseek-v4.1-flash',
    },
  ],
  defaultReasoningEffort: 'low',
  reasoningParamStyle: 'auto',
  requestTimeoutMs: 180000,
  taskTimeoutMs: 600000,
  defaultMaxSteps: 40,
  maxStepsHardLimit: 100,
  maxToolOutputChars: 12000,
  maxReturnedDiffChars: 12000,
  maxAskFilesTotalBytes: 409600,
  maxBatchConcurrency: 2,
  maxConsecutiveVerifyFailures: 2,
  allowShellCommands: true,
  blockedCommandPatterns: [
    'rm\\s+-rf\\s+[/~\\\\]',
    'Remove-Item.*-Recurse.*-Force\\s+[A-Za-z]:\\\\',
    'git\\s+push\\s+(--force|-f)',
    'git\\s+reset\\s+--hard',
    'git\\s+clean\\s+-fdx',
    '\\b(format|shutdown|restart-computer|diskpart)\\b',
    'curl\\s+.*\\|\\s*(sh|bash|iex)',
    'Invoke-WebRequest.*\\|\\s*iex',
  ],
  logLevel: 'info',
});

const cacheByPath = new Map();

export function getConfigDir() {
  if (process.env.AGY_LOCAL_WORKER_CONFIG) {
    return path.dirname(path.resolve(process.env.AGY_LOCAL_WORKER_CONFIG));
  }
  return path.join(os.homedir(), '.gemini', 'config', 'agy-local-worker');
}

export function getConfigPath(customPath) {
  if (customPath) return path.resolve(customPath);
  if (process.env.AGY_LOCAL_WORKER_CONFIG) {
    return path.resolve(process.env.AGY_LOCAL_WORKER_CONFIG);
  }
  return path.join(getConfigDir(), 'config.json');
}

export function getLogsDir(customConfigPath) {
  return path.join(path.dirname(getConfigPath(customConfigPath)), 'logs');
}

export function normalizeBaseUrl(rawUrl, fallback = DEFAULT_CONFIG.baseUrl) {
  const input = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!input) return fallback;

  const withScheme = /^https?:\/\//i.test(input) ? input : `http://${input}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error(`Invalid baseUrl: "${rawUrl}"`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol "${parsed.protocol}". Only http and https are allowed.`);
  }

  let pathname = parsed.pathname.replace(/\/+$/, '');
  if (!pathname || pathname === '/') {
    pathname = '/v1';
  }
  return `${parsed.origin}${pathname}`;
}

function sanitizeStringArray(arr, fallback) {
  if (!Array.isArray(arr)) return [...fallback];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function sanitizeRoleModels(raw) {
  const out = { coding: '', batch: '', ask: '' };
  if (!raw || typeof raw !== 'object') return out;
  for (const role of VALID_ROLES) {
    if (typeof raw[role] === 'string') {
      out[role] = raw[role].trim();
    }
  }
  return out;
}

function sanitizeEndpoints(rawEndpoints, currentBaseUrl, currentApiKey, currentDefaultModel) {
  const list = [];
  const seenIds = new Set();
  if (Array.isArray(rawEndpoints)) {
    for (const item of rawEndpoints) {
      if (!item || typeof item !== 'object') continue;
      const rawId = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
      let baseUrl;
      try {
        baseUrl = normalizeBaseUrl(item.baseUrl, '');
      } catch {
        continue;
      }
      if (!baseUrl) continue;
      const id = rawId || slugifyEndpointId(item.name || baseUrl);
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      list.push({
        id,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : baseUrl,
        baseUrl,
        apiKey: typeof item.apiKey === 'string' ? item.apiKey : '',
        defaultModel: typeof item.defaultModel === 'string' ? item.defaultModel.trim() : '',
      });
    }
  }

  if (list.length === 0) {
    list.push({
      id: slugifyEndpointId(currentBaseUrl) || 'default',
      name: formatEndpointLabel(currentBaseUrl),
      baseUrl: currentBaseUrl,
      apiKey: currentApiKey || '',
      defaultModel: currentDefaultModel || '',
    });
  }
  return list;
}

export function slugifyEndpointId(input) {
  const cleaned = String(input || '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/v1$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'endpoint';
}

function formatEndpointLabel(baseUrl) {
  try {
    const u = new URL(baseUrl);
    return `Gateway (${u.host})`;
  } catch {
    return baseUrl;
  }
}

function clampPositiveInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function mergeWithDefaults(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let baseUrl = DEFAULT_CONFIG.baseUrl;
  try {
    baseUrl = normalizeBaseUrl(src.baseUrl, DEFAULT_CONFIG.baseUrl);
  } catch {
    baseUrl = DEFAULT_CONFIG.baseUrl;
  }

  const apiKey = typeof src.apiKey === 'string' ? src.apiKey : DEFAULT_CONFIG.apiKey;
  const defaultModel =
    typeof src.defaultModel === 'string' && src.defaultModel.trim()
      ? src.defaultModel.trim()
      : DEFAULT_CONFIG.defaultModel;

  const fallbackModels =
    src.fallbackModels !== undefined
      ? sanitizeStringArray(src.fallbackModels, [])
      : [...DEFAULT_CONFIG.fallbackModels];

  const roleModels = sanitizeRoleModels(src.roleModels);
  const endpoints = sanitizeEndpoints(src.endpoints, baseUrl, apiKey, defaultModel);

  let activeEndpointId = typeof src.activeEndpointId === 'string' ? src.activeEndpointId.trim() : '';
  if (!activeEndpointId || !endpoints.some((ep) => ep.id === activeEndpointId)) {
    const matchByUrl = endpoints.find((ep) => ep.baseUrl === baseUrl);
    activeEndpointId = matchByUrl ? matchByUrl.id : endpoints[0].id;
  }

  const defaultReasoningEffort = VALID_REASONING_EFFORTS.includes(src.defaultReasoningEffort)
    ? src.defaultReasoningEffort
    : DEFAULT_CONFIG.defaultReasoningEffort;

  const reasoningParamStyle = VALID_REASONING_STYLES.includes(src.reasoningParamStyle)
    ? src.reasoningParamStyle
    : DEFAULT_CONFIG.reasoningParamStyle;

  const maxStepsHardLimit = clampPositiveInt(src.maxStepsHardLimit, DEFAULT_CONFIG.maxStepsHardLimit, 1, 200);
  const defaultMaxSteps = clampPositiveInt(src.defaultMaxSteps, DEFAULT_CONFIG.defaultMaxSteps, 1, maxStepsHardLimit);

  return {
    baseUrl,
    apiKey,
    defaultModel,
    fallbackModels,
    roleModels,
    activeEndpointId,
    endpoints,
    defaultReasoningEffort,
    reasoningParamStyle,
    requestTimeoutMs: clampPositiveInt(src.requestTimeoutMs, DEFAULT_CONFIG.requestTimeoutMs, 5000, 900000),
    taskTimeoutMs: clampPositiveInt(src.taskTimeoutMs, DEFAULT_CONFIG.taskTimeoutMs, 10000, 3600000),
    defaultMaxSteps,
    maxStepsHardLimit,
    maxToolOutputChars: clampPositiveInt(src.maxToolOutputChars, DEFAULT_CONFIG.maxToolOutputChars, 1000, 200000),
    maxReturnedDiffChars: clampPositiveInt(src.maxReturnedDiffChars, DEFAULT_CONFIG.maxReturnedDiffChars, 1000, 200000),
    maxAskFilesTotalBytes: clampPositiveInt(src.maxAskFilesTotalBytes, DEFAULT_CONFIG.maxAskFilesTotalBytes, 4096, 4 * 1024 * 1024),
    maxBatchConcurrency: clampPositiveInt(src.maxBatchConcurrency, DEFAULT_CONFIG.maxBatchConcurrency, 1, 5),
    maxConsecutiveVerifyFailures: clampPositiveInt(src.maxConsecutiveVerifyFailures, DEFAULT_CONFIG.maxConsecutiveVerifyFailures, 1, 10),
    allowShellCommands: typeof src.allowShellCommands === 'boolean' ? src.allowShellCommands : DEFAULT_CONFIG.allowShellCommands,
    blockedCommandPatterns:
      Array.isArray(src.blockedCommandPatterns)
        ? src.blockedCommandPatterns.filter((p) => typeof p === 'string' && p.length > 0)
        : [...DEFAULT_CONFIG.blockedCommandPatterns],
    logLevel: ['debug', 'info', 'warn', 'error'].includes(src.logLevel) ? src.logLevel : DEFAULT_CONFIG.logLevel,
  };
}

export function loadConfig(customPath) {
  const cfgPath = getConfigPath(customPath);
  let mtimeMs = -1;
  let exists = false;
  try {
    const stat = fs.statSync(cfgPath);
    if (stat.isFile()) {
      exists = true;
      mtimeMs = stat.mtimeMs;
    }
  } catch {
    exists = false;
  }

  const envSig = [
    process.env.AGY_LOCAL_WORKER_BASE_URL || '',
    process.env.AGY_LOCAL_WORKER_API_KEY || '',
    process.env.AGY_LOCAL_WORKER_MODEL || '',
  ].join('\0');

  const cached = cacheByPath.get(cfgPath);
  if (cached && cached.exists === exists && cached.mtimeMs === mtimeMs && cached.envSig === envSig) {
    return structuredClone(cached.config);
  }

  let raw = {};
  if (exists) {
    try {
      const content = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
      raw = JSON.parse(content);
    } catch (err) {
      logWorker('warn', `Failed to parse config at ${cfgPath}, falling back to defaults: ${err.message}`);
      raw = {};
    }
  }

  const merged = mergeWithDefaults(raw);

  if (process.env.AGY_LOCAL_WORKER_BASE_URL?.trim()) {
    try {
      merged.baseUrl = normalizeBaseUrl(process.env.AGY_LOCAL_WORKER_BASE_URL);
    } catch {
      // Ignore malformed env override
    }
  }
  if (process.env.AGY_LOCAL_WORKER_API_KEY !== undefined && process.env.AGY_LOCAL_WORKER_API_KEY !== '') {
    merged.apiKey = process.env.AGY_LOCAL_WORKER_API_KEY;
  }
  if (process.env.AGY_LOCAL_WORKER_MODEL?.trim()) {
    merged.defaultModel = process.env.AGY_LOCAL_WORKER_MODEL.trim();
  }

  cacheByPath.set(cfgPath, { exists, mtimeMs, envSig, config: merged });
  return structuredClone(merged);
}

export function clearConfigCache(customPath) {
  if (customPath) {
    cacheByPath.delete(getConfigPath(customPath));
  } else {
    cacheByPath.clear();
  }
}

export function saveConfig(nextConfig, customPath) {
  const cfgPath = getConfigPath(customPath);
  const dir = path.dirname(cfgPath);
  fs.mkdirSync(dir, { recursive: true });

  const normalized = mergeWithDefaults(nextConfig);
  const json = JSON.stringify(normalized, null, 2) + '\n';
  const tmpPath = `${cfgPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, json, 'utf8');
  try {
    fs.renameSync(tmpPath, cfgPath);
  } catch {
    // Windows fallback when destination is momentarily locked
    fs.copyFileSync(tmpPath, cfgPath);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
  }
  clearConfigCache(cfgPath);
  return loadConfig(cfgPath);
}

export function updateConfig(patch = {}, customPath) {
  const cfgPath = getConfigPath(customPath);
  // Load raw disk config (without env overrides baked into disk)
  let raw = {};
  try {
    if (fs.existsSync(cfgPath)) {
      raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
    }
  } catch {
    raw = {};
  }
  const current = mergeWithDefaults(raw);

  const next = structuredClone(current);

  if (patch.baseUrl !== undefined) {
    next.baseUrl = normalizeBaseUrl(patch.baseUrl);
    // Keep active endpoint or add/update matching endpoint entry
    const existing = next.endpoints.find((ep) => ep.baseUrl === next.baseUrl);
    if (existing) {
      next.activeEndpointId = existing.id;
    } else {
      const id = slugifyEndpointId(next.baseUrl);
      const uniqueId = next.endpoints.some((ep) => ep.id === id) ? `${id}-${Date.now().toString(36).slice(-4)}` : id;
      next.endpoints.push({
        id: uniqueId,
        name: formatEndpointLabel(next.baseUrl),
        baseUrl: next.baseUrl,
        apiKey: patch.apiKey !== undefined ? String(patch.apiKey) : next.apiKey,
        defaultModel: patch.defaultModel !== undefined ? String(patch.defaultModel).trim() : next.defaultModel,
      });
      next.activeEndpointId = uniqueId;
    }
  }

  if (patch.apiKey !== undefined) {
    next.apiKey = typeof patch.apiKey === 'string' ? patch.apiKey : '';
    const activeEp = next.endpoints.find((ep) => ep.id === next.activeEndpointId);
    if (activeEp) activeEp.apiKey = next.apiKey;
  }

  if (patch.defaultModel !== undefined && typeof patch.defaultModel === 'string' && patch.defaultModel.trim()) {
    next.defaultModel = patch.defaultModel.trim();
    const activeEp = next.endpoints.find((ep) => ep.id === next.activeEndpointId);
    if (activeEp) activeEp.defaultModel = next.defaultModel;
  }

  if (patch.fallbackModels !== undefined) {
    next.fallbackModels = sanitizeStringArray(patch.fallbackModels, []);
  }

  if (patch.roleModels !== undefined && typeof patch.roleModels === 'object') {
    next.roleModels = {
      ...next.roleModels,
      ...sanitizeRoleModels({ ...next.roleModels, ...patch.roleModels }),
    };
  }

  if (patch.endpoints !== undefined && Array.isArray(patch.endpoints)) {
    next.endpoints = sanitizeEndpoints(patch.endpoints, next.baseUrl, next.apiKey, next.defaultModel);
  }

  if (patch.activeEndpointId !== undefined && typeof patch.activeEndpointId === 'string') {
    const target = next.endpoints.find((ep) => ep.id === patch.activeEndpointId.trim());
    if (target) {
      next.activeEndpointId = target.id;
      next.baseUrl = target.baseUrl;
      next.apiKey = target.apiKey || '';
      if (target.defaultModel) {
        next.defaultModel = target.defaultModel;
      }
    }
  }

  const scalarFields = [
    'defaultReasoningEffort',
    'reasoningParamStyle',
    'requestTimeoutMs',
    'taskTimeoutMs',
    'defaultMaxSteps',
    'maxStepsHardLimit',
    'maxToolOutputChars',
    'maxReturnedDiffChars',
    'maxAskFilesTotalBytes',
    'maxBatchConcurrency',
    'maxConsecutiveVerifyFailures',
    'allowShellCommands',
    'blockedCommandPatterns',
    'logLevel',
  ];
  for (const field of scalarFields) {
    if (patch[field] !== undefined) {
      next[field] = patch[field];
    }
  }

  // Raising defaultMaxSteps above an older maxStepsHardLimit must never be silently clamped back.
  if (patch.defaultMaxSteps !== undefined && patch.maxStepsHardLimit === undefined) {
    if (
      Number.isFinite(Number(next.defaultMaxSteps)) &&
      Number(next.defaultMaxSteps) > Number(next.maxStepsHardLimit)
    ) {
      next.maxStepsHardLimit = Math.min(200, Math.round(Number(next.defaultMaxSteps)));
    }
  }

  return saveConfig(next, cfgPath);
}

export function upsertEndpoint(endpoint, { activate = true } = {}, customPath) {
  const cfgPath = getConfigPath(customPath);
  const current = loadConfig(cfgPath);
  const baseUrl = normalizeBaseUrl(endpoint.baseUrl);
  const id = (endpoint.id && String(endpoint.id).trim()) || slugifyEndpointId(endpoint.name || baseUrl);
  const name = (endpoint.name && String(endpoint.name).trim()) || formatEndpointLabel(baseUrl);
  const apiKey = typeof endpoint.apiKey === 'string' ? endpoint.apiKey : '';
  const defaultModel = typeof endpoint.defaultModel === 'string' ? endpoint.defaultModel.trim() : '';

  const endpoints = structuredClone(current.endpoints);
  const idx = endpoints.findIndex((ep) => ep.id === id);
  const record = { id, name, baseUrl, apiKey, defaultModel };
  if (idx >= 0) {
    endpoints[idx] = { ...endpoints[idx], ...record };
  } else {
    endpoints.push(record);
  }

  const patch = { endpoints };
  if (activate) {
    patch.activeEndpointId = id;
    patch.baseUrl = baseUrl;
    patch.apiKey = apiKey;
    if (defaultModel) patch.defaultModel = defaultModel;
  }
  return updateConfig(patch, cfgPath);
}

export function removeEndpoint(endpointId, customPath) {
  const cfgPath = getConfigPath(customPath);
  const current = loadConfig(cfgPath);
  const remaining = current.endpoints.filter((ep) => ep.id !== endpointId);
  if (remaining.length === 0) {
    throw new Error('Cannot remove the last remaining endpoint.');
  }
  const patch = { endpoints: remaining };
  if (current.activeEndpointId === endpointId) {
    const first = remaining[0];
    patch.activeEndpointId = first.id;
    patch.baseUrl = first.baseUrl;
    patch.apiKey = first.apiKey || '';
    if (first.defaultModel) patch.defaultModel = first.defaultModel;
  }
  return updateConfig(patch, cfgPath);
}

export function resolveModelForRole(config, { model, role } = {}) {
  if (typeof model === 'string' && model.trim()) {
    return model.trim();
  }
  if (role && config?.roleModels?.[role] && String(config.roleModels[role]).trim()) {
    return String(config.roleModels[role]).trim();
  }
  return config.defaultModel;
}

export function maskApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== 'string') return '';
  if (apiKey.length <= 8) return '****';
  return `${apiKey.slice(0, 4)}...${apiKey.slice(-4)}`;
}

export function sanitizeConfigForDisplay(config) {
  return {
    ...config,
    apiKey: maskApiKey(config.apiKey),
    hasApiKey: Boolean(config.apiKey),
    endpoints: (config.endpoints || []).map((ep) => ({
      ...ep,
      apiKey: maskApiKey(ep.apiKey),
      hasApiKey: Boolean(ep.apiKey),
    })),
  };
}

const LOG_PRIORITY = { debug: 10, info: 20, warn: 30, error: 40 };

export function logWorker(level, message, meta = null, customConfigPath) {
  const lvl = LOG_PRIORITY[level] ? level : 'info';
  let minLevel = 'info';
  try {
    const cached = cacheByPath.get(getConfigPath(customConfigPath));
    if (cached?.config?.logLevel) minLevel = cached.config.logLevel;
  } catch {
    // ignore
  }
  if (LOG_PRIORITY[lvl] < LOG_PRIORITY[minLevel]) return;

  const line = `[${new Date().toISOString()}] [${lvl.toUpperCase()}] ${message}${meta ? ' ' + JSON.stringify(meta) : ''}`;
  try {
    process.stderr.write(line + '\n');
  } catch {
    // ignore stderr pipe errors
  }

  try {
    const logsDir = getLogsDir(customConfigPath);
    fs.mkdirSync(logsDir, { recursive: true });
    fs.appendFileSync(path.join(logsDir, 'worker.log'), line + '\n', 'utf8');
  } catch {
    // ignore disk log errors
  }
}

export function appendTaskHistory(entry, customConfigPath) {
  try {
    const logsDir = getLogsDir(customConfigPath);
    fs.mkdirSync(logsDir, { recursive: true });
    const record = {
      timestamp: new Date().toISOString(),
      ...entry,
    };
    fs.appendFileSync(path.join(logsDir, 'history.jsonl'), JSON.stringify(record) + '\n', 'utf8');
  } catch {
    // ignore history errors
  }
}

export function readTaskHistory(limit = 30, customConfigPath) {
  try {
    const filePath = path.join(getLogsDir(customConfigPath), 'history.jsonl');
    if (!fs.existsSync(filePath)) return [];
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean);
    const slice = lines.slice(-Math.max(1, Math.min(200, limit)));
    const items = [];
    for (let i = slice.length - 1; i >= 0; i--) {
      try {
        items.push(JSON.parse(slice[i]));
      } catch {
        // skip corrupted line
      }
    }
    return items;
  } catch {
    return [];
  }
}
