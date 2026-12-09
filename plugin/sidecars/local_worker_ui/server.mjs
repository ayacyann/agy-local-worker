import http from 'node:http';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONFIG_LIMITS,
  getConfigPath,
  getDefaultTuningConfig,
  loadConfig,
  readTaskHistory,
  REASONING_TIMEOUT_MULTIPLIERS,
  removeEndpoint,
  sanitizeConfigForDisplay,
  updateConfig,
  upsertEndpoint,
} from '../../server/config.mjs';
import {
  clearReasoningStyleCache,
  listModels,
  probeModel,
} from '../../server/llm_client.mjs';
import { createPanelHtml } from './ui.mjs';

export const UI_VERSION = '1.2.0';

function resolveOptionalTimeout(raw, fallback, { min, max }) {
  if (raw === undefined || raw === null || raw === '' || typeof raw === 'boolean') {
    return fallback;
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function createPanelController({ configPath } = {}) {
  return {
    getState() {
      const cfg = loadConfig(configPath);
      return {
        config_path: getConfigPath(configPath),
        config: sanitizeConfigForDisplay(cfg),
        defaults: getDefaultTuningConfig(),
        limits: CONFIG_LIMITS,
        reasoning_multipliers: REASONING_TIMEOUT_MULTIPLIERS,
        history: readTaskHistory(30, configPath),
      };
    },

    async fetchModels(data = {}) {
      const cfg = loadConfig(configPath);
      const baseUrl = (typeof data.baseUrl === 'string' && data.baseUrl.trim())
        ? data.baseUrl.trim()
        : cfg.baseUrl;
      const apiKey = typeof data.apiKey === 'string' && data.apiKey !== ''
        ? data.apiKey
        : cfg.apiKey;
      const timeoutMs = resolveOptionalTimeout(data.timeoutMs, cfg.modelsTimeoutMs, CONFIG_LIMITS.modelsTimeoutMs);
      const res = await listModels({ baseUrl, apiKey, timeoutMs });
      return {
        baseUrl: res.baseUrl,
        models: res.models,
      };
    },

    updateSettings(data = {}) {
      const updated = updateConfig(data, configPath);
      if (data.baseUrl !== undefined || data.reasoningParamStyle !== undefined) {
        clearReasoningStyleCache();
      }
      return {
        ok: true,
        config: sanitizeConfigForDisplay(updated),
      };
    },

    saveEndpoint(data = {}) {
      if (!data.baseUrl) throw new Error('baseUrl is required');
      const current = loadConfig(configPath);
      const existing = (current.endpoints || []).find(
        (ep) => ep.id === data.id || ep.baseUrl === data.baseUrl
      );
      const apiKey = data.apiKey !== undefined ? data.apiKey : (existing?.apiKey || '');
      const updated = upsertEndpoint(
        {
          id: data.id || existing?.id,
          name: data.name,
          baseUrl: data.baseUrl,
          apiKey,
          defaultModel: data.defaultModel || existing?.defaultModel || current.defaultModel,
        },
        { activate: data.activate !== false },
        configPath
      );
      clearReasoningStyleCache();
      return {
        ok: true,
        config: sanitizeConfigForDisplay(updated),
      };
    },

    switchEndpoint(data = {}) {
      if (!data.id) throw new Error('id is required');
      const updated = updateConfig({ activeEndpointId: data.id }, configPath);
      clearReasoningStyleCache();
      return {
        ok: true,
        config: sanitizeConfigForDisplay(updated),
      };
    },

    deleteEndpoint(data = {}) {
      if (!data.id) throw new Error('id is required');
      const updated = removeEndpoint(data.id, configPath);
      clearReasoningStyleCache();
      return {
        ok: true,
        config: sanitizeConfigForDisplay(updated),
      };
    },

    async probe(data = {}) {
      const cfg = loadConfig(configPath);
      const baseUrl = (typeof data.baseUrl === 'string' && data.baseUrl.trim())
        ? data.baseUrl.trim()
        : cfg.baseUrl;
      const apiKey = typeof data.apiKey === 'string' && data.apiKey !== ''
        ? data.apiKey
        : cfg.apiKey;
      const model = (typeof data.model === 'string' && data.model.trim())
        ? data.model.trim()
        : cfg.defaultModel;
      const probeTimeoutMs = resolveOptionalTimeout(data.timeoutMs, cfg.probeTimeoutMs, CONFIG_LIMITS.probeTimeoutMs);
      const probe = await probeModel({
        baseUrl,
        apiKey,
        model,
        reasoningEffort: 'none',
        reasoningParamStyle: cfg.reasoningParamStyle,
        timeoutMs: probeTimeoutMs,
      });
      return { ok: true, probe };
    },
  };
}

function startLsWatchdog(lsAddr, onExit) {
  if (!lsAddr) return () => {};
  let failures = 0;
  const timer = setInterval(async () => {
    try {
      const res = await fetch(`http://${lsAddr}/healthz`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        failures = 0;
      } else {
        failures++;
      }
    } catch {
      failures++;
    }
    if (failures >= 3) {
      clearInterval(timer);
      onExit('language server unreachable');
    }
  }, 10000);
  timer.unref?.();
  return () => clearInterval(timer);
}

function installEpipeGuard() {
  for (const stream of [process.stdout, process.stderr]) {
    stream?.on?.('error', (err) => {
      if (err?.code === 'EPIPE') process.exit(0);
    });
  }
}

export async function startSidecarPanel({
  controller = createPanelController(),
  loadSdk = () => import('sidecar_sdk'),
  env = process.env,
} = {}) {
  if (!env.ANTIGRAVITY_SIDECAR_UI_TOKEN?.trim()) {
    console.error('[agy-local-worker-ui] sidebar disabled: host did not supply ANTIGRAVITY_SIDECAR_UI_TOKEN');
    return null;
  }

  const { SidecarApp } = await loadSdk();
  const app = new SidecarApp();
  const html = createPanelHtml({ version: UI_VERSION });

  const wrap = (fn) => async (data = {}) => {
    try {
      return await fn(data);
    } catch (err) {
      return { error: err.message || String(err) };
    }
  };

  app.page('/', () => html);
  app.api('/api/state', wrap(() => controller.getState()), 'POST');
  app.api('/api/models', wrap((d) => controller.fetchModels(d)), 'POST');
  app.api('/api/config/update', wrap((d) => controller.updateSettings(d)), 'POST');
  app.api('/api/endpoint/save', wrap((d) => controller.saveEndpoint(d)), 'POST');
  app.api('/api/endpoint/switch', wrap((d) => controller.switchEndpoint(d)), 'POST');
  app.api('/api/endpoint/remove', wrap((d) => controller.deleteEndpoint(d)), 'POST');
  app.api('/api/probe', wrap((d) => controller.probe(d)), 'POST');

  await app.run();
  return app;
}

export function startStandaloneServer({ port = 0, controller = createPanelController() } = {}) {
  const html = createPanelHtml({ version: UI_VERSION });
  const routes = {
    '/api/state': () => controller.getState(),
    '/api/models': (d) => controller.fetchModels(d),
    '/api/config/update': (d) => controller.updateSettings(d),
    '/api/endpoint/save': (d) => controller.saveEndpoint(d),
    '/api/endpoint/switch': (d) => controller.switchEndpoint(d),
    '/api/endpoint/remove': (d) => controller.deleteEndpoint(d),
    '/api/probe': (d) => controller.probe(d),
  };

  const server = http.createServer(async (req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];
    if (req.method === 'GET' && (reqUrl === '/' || reqUrl === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    if (req.method === 'POST' && routes[reqUrl]) {
      let body = '';
      for await (const chunk of req) body += chunk;
      try {
        const parsed = body.trim() ? JSON.parse(body) : {};
        const result = await routes[reqUrl](parsed);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message || String(err) }));
      }
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

const isMain = (() => {
  try {
    return (
      Boolean(process.argv[1]) &&
      realpathSync(path.resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
})();

if (isMain) {
  installEpipeGuard();
  const standaloneIdx = process.argv.indexOf('--standalone-port');
  if (standaloneIdx >= 0) {
    const port = Number(process.argv[standaloneIdx + 1]) || 3499;
    const srv = await startStandaloneServer({ port });
    const addr = srv.address();
    console.error(`[agy-local-worker-ui] standalone preview running at http://127.0.0.1:${addr.port}/`);
  } else if (process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
    const stopWatchdog = startLsWatchdog(process.env.ANTIGRAVITY_LS_ADDRESS, (reason) => {
      console.error('[agy-local-worker-ui] exiting:', reason);
      process.exit(0);
    });
    for (const sig of ['SIGINT', 'SIGTERM']) {
      process.once(sig, () => {
        stopWatchdog();
        process.exit(0);
      });
    }
    await startSidecarPanel();
  }
}
