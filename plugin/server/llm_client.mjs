import { logWorker, normalizeBaseUrl } from './config.mjs';

const reasoningStyleCache = new Map();

export function clearReasoningStyleCache() {
  reasoningStyleCache.clear();
}

function buildHeaders(apiKey) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (typeof apiKey === 'string' && apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  return headers;
}

function combineSignals(timeoutMs, externalSignal) {
  const signals = [];
  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    signals.push(AbortSignal.timeout(timeoutMs));
  }
  if (externalSignal) {
    signals.push(externalSignal);
  }
  if (signals.length === 0) return undefined;
  if (signals.length === 1) return signals[0];
  return AbortSignal.any(signals);
}

function normalizeModelEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;

  const supportedParams = Array.isArray(raw.supported_parameters) ? raw.supported_parameters : [];
  let reasoningLevels = [];
  if (Array.isArray(raw.reasoning_levels)) {
    reasoningLevels = raw.reasoning_levels.filter((x) => typeof x === 'string');
  } else if (Array.isArray(raw.supported_reasoning_levels)) {
    reasoningLevels = raw.supported_reasoning_levels
      .map((x) => (typeof x === 'string' ? x : x?.effort))
      .filter((x) => typeof x === 'string');
  }

  const contextWindow =
    raw.context_window ?? raw.context_length ?? raw.max_input_tokens ?? null;
  const maxOutputTokens = raw.max_output_tokens ?? null;
  const toolCall =
    typeof raw.tool_call === 'boolean'
      ? raw.tool_call
      : supportedParams.includes('tools') || supportedParams.includes('tool_choice');
  const reasoning =
    typeof raw.reasoning === 'boolean'
      ? raw.reasoning
      : reasoningLevels.length > 0 || supportedParams.includes('reasoning');

  return {
    id,
    display_name: typeof raw.display_name === 'string' && raw.display_name.trim() ? raw.display_name.trim() : id,
    owned_by: typeof raw.owned_by === 'string' ? raw.owned_by : '',
    context_window: typeof contextWindow === 'number' ? contextWindow : null,
    max_output_tokens: typeof maxOutputTokens === 'number' ? maxOutputTokens : null,
    tool_call: Boolean(toolCall),
    reasoning: Boolean(reasoning),
    reasoning_levels: reasoningLevels,
  };
}

export async function listModels({ baseUrl, apiKey = '', timeoutMs = 15000, signal } = {}) {
  const normalizedUrl = normalizeBaseUrl(baseUrl);
  const url = `${normalizedUrl}/models`;
  const res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(apiKey),
    signal: combineSignals(timeoutMs, signal),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`GET ${url} failed (HTTP ${res.status}): ${text.slice(0, 400)}`);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error(`GET ${url} returned invalid JSON: ${err.message}`);
  }

  const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  const models = rawList.map(normalizeModelEntry).filter(Boolean);
  return {
    baseUrl: normalizedUrl,
    models,
  };
}

function applyReasoningParam(body, style, effort) {
  if (!effort || style === 'none') return;
  if (style === 'openai') {
    body.reasoning_effort = effort;
  } else if (style === 'nested') {
    body.reasoning = { effort };
  }
}

function looksLikeReasoningParamError(status, bodyText) {
  if (status !== 400 && status !== 422) return false;
  const lower = String(bodyText || '').toLowerCase();
  return (
    lower.includes('reasoning_effort') ||
    lower.includes('reasoning') && (
      lower.includes('unknown') ||
      lower.includes('unrecognized') ||
      lower.includes('invalid') ||
      lower.includes('unsupported') ||
      lower.includes('extra_forbidden') ||
      lower.includes('not permitted')
    )
  );
}

function isRetryableFallbackError(status, err) {
  if (status === 404 || status === 408 || status === 429 || (status >= 500 && status <= 599)) {
    return true;
  }
  if (!status && err && err.name !== 'AbortError') {
    return true;
  }
  return false;
}

async function postChatCompletionOnce({
  url,
  apiKey,
  body,
  timeoutMs,
  signal,
}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(apiKey),
    body: JSON.stringify(body),
    signal: combineSignals(timeoutMs, signal),
  });

  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`POST ${url} failed (HTTP ${res.status}): ${text.slice(0, 600)}`);
    err.httpStatus = res.status;
    err.responseBody = text;
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (parseErr) {
    throw new Error(`POST ${url} returned invalid JSON: ${parseErr.message}`);
  }
  return parsed;
}

async function callSingleModel({
  baseUrl,
  apiKey,
  model,
  messages,
  tools,
  toolChoice,
  reasoningEffort,
  reasoningParamStyle = 'auto',
  responseFormat,
  temperature,
  maxTokens,
  timeoutMs,
  signal,
}) {
  const url = `${baseUrl}/chat/completions`;
  const cacheKey = `${baseUrl}::${model}`;

  let candidateStyles;
  if (reasoningParamStyle === 'auto') {
    const cached = reasoningStyleCache.get(cacheKey);
    candidateStyles = cached ? [cached] : ['openai', 'nested', 'none'];
  } else {
    candidateStyles = [reasoningParamStyle];
  }

  let lastErr;
  for (let i = 0; i < candidateStyles.length; i++) {
    const style = candidateStyles[i];
    const body = {
      model,
      messages,
    };
    if (Array.isArray(tools) && tools.length > 0) {
      body.tools = tools;
      body.tool_choice = toolChoice || 'auto';
    }
    if (responseFormat) {
      body.response_format = responseFormat;
    }
    if (typeof temperature === 'number') {
      body.temperature = temperature;
    }
    if (typeof maxTokens === 'number') {
      body.max_tokens = maxTokens;
    }
    applyReasoningParam(body, style, reasoningEffort);

    try {
      const data = await postChatCompletionOnce({ url, apiKey, body, timeoutMs, signal });
      if (reasoningParamStyle === 'auto' && reasoningEffort) {
        reasoningStyleCache.set(cacheKey, style);
      }
      return data;
    } catch (err) {
      lastErr = err;
      const canDowngrade =
        reasoningParamStyle === 'auto' &&
        Boolean(reasoningEffort) &&
        i < candidateStyles.length - 1 &&
        looksLikeReasoningParamError(err.httpStatus, err.responseBody);
      if (canDowngrade) {
        logWorker('info', `Reasoning param style "${style}" rejected for ${model}, retrying with "${candidateStyles[i + 1]}"`);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function chatCompletion({
  baseUrl,
  apiKey = '',
  model,
  fallbackModels = [],
  messages,
  tools,
  toolChoice = 'auto',
  reasoningEffort,
  reasoningParamStyle = 'auto',
  responseFormat,
  temperature,
  maxTokens,
  timeoutMs = 120000,
  signal,
} = {}) {
  const normalizedUrl = normalizeBaseUrl(baseUrl);
  const candidates = [];
  const seen = new Set();
  for (const m of [model, ...(Array.isArray(fallbackModels) ? fallbackModels : [])]) {
    if (typeof m === 'string' && m.trim() && !seen.has(m.trim())) {
      seen.add(m.trim());
      candidates.push(m.trim());
    }
  }
  if (candidates.length === 0) {
    throw new Error('No model specified for chatCompletion.');
  }

  let lastErr;
  for (let idx = 0; idx < candidates.length; idx++) {
    const candidateModel = candidates[idx];
    try {
      const data = await callSingleModel({
        baseUrl: normalizedUrl,
        apiKey,
        model: candidateModel,
        messages,
        tools,
        toolChoice,
        reasoningEffort,
        reasoningParamStyle,
        responseFormat,
        temperature,
        maxTokens,
        timeoutMs,
        signal,
      });
      const choice = data?.choices?.[0];
      if (!choice || !choice.message) {
        throw new Error(`Model "${candidateModel}" returned empty choices.`);
      }
      const usage = data?.usage || {};
      return {
        modelUsed: data?.model || candidateModel,
        requestedModel: candidateModel,
        baseUrl: normalizedUrl,
        message: choice.message,
        finishReason: choice.finish_reason || '',
        usage: {
          prompt_tokens: Number(usage.prompt_tokens) || 0,
          completion_tokens: Number(usage.completion_tokens) || 0,
          total_tokens: Number(usage.total_tokens) || 0,
        },
        raw: data,
      };
    } catch (err) {
      lastErr = err;
      if (signal?.aborted) throw err;
      const hasMore = idx < candidates.length - 1;
      if (hasMore && isRetryableFallbackError(err.httpStatus, err)) {
        logWorker('warn', `Model "${candidateModel}" failed (${err.message}), falling back to "${candidates[idx + 1]}"`);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function probeModel({
  baseUrl,
  apiKey = '',
  model,
  reasoningEffort = 'none',
  reasoningParamStyle = 'auto',
  timeoutMs = 20000,
} = {}) {
  const started = Date.now();
  const res = await chatCompletion({
    baseUrl,
    apiKey,
    model,
    fallbackModels: [],
    messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
    reasoningEffort,
    reasoningParamStyle,
    maxTokens: 32,
    timeoutMs,
  });
  return {
    ok: true,
    baseUrl: res.baseUrl,
    modelUsed: res.modelUsed,
    reply: String(res.message?.content || '').trim().slice(0, 120),
    duration_ms: Date.now() - started,
    usage: res.usage,
  };
}
