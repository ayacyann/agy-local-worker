#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  appendTaskHistory,
  CONFIG_LIMITS,
  DEFAULT_CONFIG,
  getConfigPath,
  loadConfig,
  logWorker,
  normalizeBaseUrl,
  removeEndpoint,
  resolveEffectiveTimeouts,
  resolveModelForRole,
  sanitizeConfigForDisplay,
  updateConfig,
  upsertEndpoint,
  VALID_LOG_LEVELS,
  VALID_REASONING_EFFORTS,
  VALID_REASONING_STYLES,
} from './config.mjs';
import { runCodingTask } from './agent_loop.mjs';
import { runBatchTasks } from './batch_runner.mjs';
import { resolveSafePath } from './guardrails.mjs';
import {
  chatCompletion,
  clearReasoningStyleCache,
  listModels,
  probeModel,
} from './llm_client.mjs';

export const SERVER_INFO = {
  name: 'agy-local-worker',
  version: '1.2.0',
};

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'];

export const MCP_TOOLS = [
  {
    name: 'delegate_coding_task',
    description:
      'Delegate a well-scoped coding, refactoring, unit-testing, or documentation task to the configured local OpenAI-compatible model inside workspace_dir. Returns a compact summary, changed file stats, bounded unified diff, verification results, and token metrics for architect review.',
    inputSchema: {
      type: 'object',
      required: ['task', 'workspace_dir'],
      properties: {
        task: {
          type: 'string',
          description: 'Clear, self-contained implementation specification (target behavior, interface signatures, edge cases).',
        },
        workspace_dir: {
          type: 'string',
          description: 'Absolute workspace directory path. All file access and shell commands are sandboxed inside this directory.',
        },
        target_files: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional relative file paths to focus reading/editing and avoid blind searching.',
        },
        constraints: {
          type: 'array',
          items: { type: 'string' },
          description: 'Hard architectural constraints the local worker must obey.',
        },
        verify_cmd: {
          type: 'string',
          description: 'Verification command to run after edits (e.g., "npm test" or "node --test test/foo.test.mjs").',
        },
        allow_commands: {
          type: 'boolean',
          default: true,
          description: 'Whether the local worker may run inspection/test shell commands.',
        },
        model: {
          type: 'string',
          description: 'Optional model ID override for this task (e.g., "workbuddy/deepseek-v4.1-flash"). Defaults to configured coding/default model.',
        },
        base_url: {
          type: 'string',
          description: 'Optional OpenAI-compatible endpoint URL override for this task (e.g., "http://127.0.0.1:3425/v1").',
        },
        api_key: {
          type: 'string',
          description: 'Optional API key override for this task.',
        },
        reasoning_effort: {
          type: 'string',
          enum: VALID_REASONING_EFFORTS,
          description:
            'Optional reasoning effort override. Omit by default so the server inherits defaultReasoningEffort from config.json (default "low"); only set explicitly when the user requests a specific effort level for this task.',
        },
        max_steps: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          default: 40,
          description: 'Maximum tool-calling loop iterations (default 40, capped by maxStepsHardLimit up to 200).',
        },
        request_timeout_ms: {
          type: 'integer',
          minimum: CONFIG_LIMITS.requestTimeoutMs.min,
          maximum: CONFIG_LIMITS.requestTimeoutMs.max,
          description: 'Optional single-LLM-request timeout override in ms for this task.',
        },
        task_timeout_ms: {
          type: 'integer',
          minimum: CONFIG_LIMITS.taskTimeoutMs.min,
          maximum: CONFIG_LIMITS.taskTimeoutMs.max,
          description: 'Optional total task timeout override in ms for this task.',
        },
        max_output_tokens: {
          type: 'integer',
          minimum: CONFIG_LIMITS.maxOutputTokens.min,
          maximum: CONFIG_LIMITS.maxOutputTokens.max,
          description: 'Optional max_tokens override for model replies (0 omits max_tokens to use gateway default).',
        },
      },
    },
  },
  {
    name: 'delegate_batch_tasks',
    description:
      'Execute multiple independent granular coding tasks concurrently using local OpenAI-compatible worker models. Automatically detects overlapping target_files and downgrades conflicting tasks to serial execution.',
    inputSchema: {
      type: 'object',
      required: ['workspace_dir', 'tasks'],
      properties: {
        workspace_dir: {
          type: 'string',
          description: 'Absolute workspace directory path.',
        },
        tasks: {
          type: 'array',
          minItems: 1,
          description: 'List of sub-tasks to execute.',
          items: {
            type: 'object',
            required: ['task'],
            properties: {
              id: { type: 'string', description: 'Optional sub-task identifier.' },
              task: { type: 'string', description: 'Self-contained sub-task specification.' },
              target_files: { type: 'array', items: { type: 'string' } },
              constraints: { type: 'array', items: { type: 'string' } },
              verify_cmd: { type: 'string' },
              allow_commands: { type: 'boolean', default: true },
              model: { type: 'string', description: 'Optional model override for this sub-task.' },
              base_url: { type: 'string', description: 'Optional endpoint URL override for this sub-task.' },
              api_key: { type: 'string' },
              reasoning_effort: {
                type: 'string',
                enum: VALID_REASONING_EFFORTS,
                description:
                  'Optional reasoning effort override for this sub-task. Omit by default to inherit config.defaultReasoningEffort.',
              },
              max_steps: { type: 'integer', minimum: 1, maximum: 200, default: 40 },
              request_timeout_ms: {
                type: 'integer',
                minimum: CONFIG_LIMITS.requestTimeoutMs.min,
                maximum: CONFIG_LIMITS.requestTimeoutMs.max,
              },
              task_timeout_ms: {
                type: 'integer',
                minimum: CONFIG_LIMITS.taskTimeoutMs.min,
                maximum: CONFIG_LIMITS.taskTimeoutMs.max,
              },
              max_output_tokens: {
                type: 'integer',
                minimum: CONFIG_LIMITS.maxOutputTokens.min,
                maximum: CONFIG_LIMITS.maxOutputTokens.max,
              },
            },
          },
        },
        max_concurrency: {
          type: 'integer',
          minimum: 1,
          maximum: 5,
          description: 'Maximum parallel workers (default from config, hard cap 5).',
        },
        model: {
          type: 'string',
          description: 'Optional default model override for all sub-tasks without an explicit model.',
        },
        base_url: {
          type: 'string',
          description: 'Optional default endpoint URL override for all sub-tasks.',
        },
        api_key: {
          type: 'string',
          description: 'Optional API key override.',
        },
      },
    },
  },
  {
    name: 'local_model_ask',
    description:
      'Single-turn local model inference without editing tools, ideal for analyzing huge build logs, summarizing long files directly from disk without entering primary model context, batch translation, or structured extraction.',
    inputSchema: {
      type: 'object',
      required: ['prompt'],
      properties: {
        prompt: {
          type: 'string',
          description: 'Instruction or question for the local model.',
        },
        system_prompt: {
          type: 'string',
          description: 'Optional system prompt.',
        },
        file_paths: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional local file paths read directly by the MCP server into local model context (never enters primary model context).',
        },
        workspace_dir: {
          type: 'string',
          description: 'Optional workspace directory for resolving relative file_paths and enforcing sandbox containment.',
        },
        model: {
          type: 'string',
          description: 'Optional model ID override.',
        },
        base_url: {
          type: 'string',
          description: 'Optional endpoint URL override.',
        },
        api_key: {
          type: 'string',
          description: 'Optional API key override.',
        },
        reasoning_effort: {
          type: 'string',
          enum: VALID_REASONING_EFFORTS,
          description:
            'Optional reasoning effort override. Omit by default to inherit config.defaultReasoningEffort.',
        },
        response_format_json: {
          type: 'boolean',
          default: false,
          description: 'When true, requests strict JSON output (response_format: { type: "json_object" }).',
        },
        request_timeout_ms: {
          type: 'integer',
          minimum: CONFIG_LIMITS.requestTimeoutMs.min,
          maximum: CONFIG_LIMITS.requestTimeoutMs.max,
          description: 'Optional single-request timeout override in ms.',
        },
        max_output_tokens: {
          type: 'integer',
          minimum: CONFIG_LIMITS.maxOutputTokens.min,
          maximum: CONFIG_LIMITS.maxOutputTokens.max,
          description: 'Optional max_tokens override (0 omits max_tokens to use gateway default).',
        },
      },
    },
  },
  {
    name: 'list_local_models',
    description:
      'Query GET <baseUrl>/models on the configured or specified URL/port and return all available models with capabilities (context_window, tool_call, reasoning_levels) plus the current active worker selection.',
    inputSchema: {
      type: 'object',
      properties: {
        base_url: {
          type: 'string',
          description: 'Optional URL/port to probe instead of the saved baseUrl (e.g., "http://127.0.0.1:3425" or "http://127.0.0.1:11434/v1").',
        },
        api_key: {
          type: 'string',
          description: 'Optional API key when probing an alternate URL.',
        },
        filter: {
          type: 'string',
          description: 'Optional case-insensitive substring filter on model id, display_name, or owned_by.',
        },
        only_tool_capable: {
          type: 'boolean',
          default: false,
          description: 'If true, only return models advertising tool calling support.',
        },
      },
    },
  },
  {
    name: 'configure_local_worker',
    description:
      'Inspect or update agy-local-worker runtime configuration (persisted to config.json with instant hot-reload). Configure gateway URL/port, manage saved endpoint presets, choose which pulled model acts as the active subagent/worker (default_model, fallback_models, per-role coding/batch/ask models), or probe connectivity.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['get', 'update', 'select_model', 'save_endpoint', 'switch_endpoint', 'remove_endpoint', 'probe_model'],
          description: 'Operation to perform. Defaults to "update" if configuration fields are supplied, otherwise "get".',
        },
        base_url: {
          type: 'string',
          description: 'Gateway URL and port (e.g. "http://127.0.0.1:3425" or "http://127.0.0.1:3425/v1"). Automatically normalized.',
        },
        api_key: {
          type: 'string',
          description: 'Optional Bearer API key (pass "" to clear).',
        },
        default_model: {
          type: 'string',
          description: 'Select which model ID acts as the default local worker / subagent.',
        },
        fallback_models: {
          type: 'array',
          items: { type: 'string' },
          description: 'Ordered fallback model IDs used if the primary model fails.',
        },
        role_models: {
          type: 'object',
          description: 'Optional per-role model overrides (empty string inherits default_model).',
          properties: {
            coding: { type: 'string' },
            batch: { type: 'string' },
            ask: { type: 'string' },
          },
        },
        default_reasoning_effort: {
          type: 'string',
          enum: VALID_REASONING_EFFORTS,
          description:
            'Default reasoning effort inherited by delegate_coding_task, delegate_batch_tasks, and local_model_ask whenever reasoning_effort is omitted (default "low").',
        },
        reasoning_param_style: {
          type: 'string',
          enum: VALID_REASONING_STYLES,
        },
        endpoint_id: {
          type: 'string',
          description: 'Identifier for save_endpoint, switch_endpoint, or remove_endpoint.',
        },
        endpoint_name: {
          type: 'string',
          description: 'Human-readable display name for save_endpoint.',
        },
        activate: {
          type: 'boolean',
          default: true,
          description: 'For save_endpoint: whether to immediately switch active endpoint to it.',
        },
        verify_connectivity: {
          type: 'boolean',
          default: true,
          description: 'When updating base_url or default_model, query /v1/models to validate connectivity and check model availability.',
        },
        default_max_steps: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'Default max steps per delegated coding task (default 40; automatically raises max_steps_hard_limit if needed).',
        },
        max_steps_hard_limit: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'Hard upper limit for max_steps and default_max_steps (default 100, up to 200).',
        },
        max_batch_concurrency: { type: 'integer', minimum: CONFIG_LIMITS.maxBatchConcurrency.min, maximum: CONFIG_LIMITS.maxBatchConcurrency.max },
        allow_shell_commands: { type: 'boolean' },
        adaptive_timeout: {
          type: 'boolean',
          description: 'When true, automatically scales request_timeout_ms and task_timeout_ms by reasoning effort multiplier.',
        },
        request_timeout_ms: { type: 'integer', minimum: CONFIG_LIMITS.requestTimeoutMs.min, maximum: CONFIG_LIMITS.requestTimeoutMs.max },
        task_timeout_ms: { type: 'integer', minimum: CONFIG_LIMITS.taskTimeoutMs.min, maximum: CONFIG_LIMITS.taskTimeoutMs.max },
        command_timeout_ms: { type: 'integer', minimum: CONFIG_LIMITS.commandTimeoutMs.min, maximum: CONFIG_LIMITS.commandTimeoutMs.max },
        models_timeout_ms: { type: 'integer', minimum: CONFIG_LIMITS.modelsTimeoutMs.min, maximum: CONFIG_LIMITS.modelsTimeoutMs.max },
        probe_timeout_ms: { type: 'integer', minimum: CONFIG_LIMITS.probeTimeoutMs.min, maximum: CONFIG_LIMITS.probeTimeoutMs.max },
        grep_timeout_ms: { type: 'integer', minimum: CONFIG_LIMITS.grepTimeoutMs.min, maximum: CONFIG_LIMITS.grepTimeoutMs.max },
        progress_heartbeat_ms: {
          type: 'integer',
          minimum: CONFIG_LIMITS.progressHeartbeatMs.min,
          maximum: CONFIG_LIMITS.progressHeartbeatMs.max,
          description: 'MCP notifications/progress heartbeat interval in ms when _meta.progressToken is supplied (0 disables periodic heartbeat).',
        },
        max_output_tokens: {
          type: 'integer',
          minimum: CONFIG_LIMITS.maxOutputTokens.min,
          maximum: CONFIG_LIMITS.maxOutputTokens.max,
          description: 'Default max_tokens for LLM completions (0 = omit / use gateway default).',
        },
        max_tool_output_chars: { type: 'integer', minimum: CONFIG_LIMITS.maxToolOutputChars.min, maximum: CONFIG_LIMITS.maxToolOutputChars.max },
        max_returned_diff_chars: { type: 'integer', minimum: CONFIG_LIMITS.maxReturnedDiffChars.min, maximum: CONFIG_LIMITS.maxReturnedDiffChars.max },
        max_ask_files_total_bytes: { type: 'integer', minimum: CONFIG_LIMITS.maxAskFilesTotalBytes.min, maximum: CONFIG_LIMITS.maxAskFilesTotalBytes.max },
        max_read_lines: { type: 'integer', minimum: CONFIG_LIMITS.maxReadLines.min, maximum: CONFIG_LIMITS.maxReadLines.max },
        max_read_bytes: { type: 'integer', minimum: CONFIG_LIMITS.maxReadBytes.min, maximum: CONFIG_LIMITS.maxReadBytes.max },
        max_grep_matches: { type: 'integer', minimum: CONFIG_LIMITS.maxGrepMatches.min, maximum: CONFIG_LIMITS.maxGrepMatches.max },
        max_list_entries: { type: 'integer', minimum: CONFIG_LIMITS.maxListEntries.min, maximum: CONFIG_LIMITS.maxListEntries.max },
        max_verify_output_tail_chars: { type: 'integer', minimum: CONFIG_LIMITS.maxVerifyOutputTailChars.min, maximum: CONFIG_LIMITS.maxVerifyOutputTailChars.max },
        max_summary_chars: { type: 'integer', minimum: CONFIG_LIMITS.maxSummaryChars.min, maximum: CONFIG_LIMITS.maxSummaryChars.max },
        max_consecutive_verify_failures: { type: 'integer', minimum: CONFIG_LIMITS.maxConsecutiveVerifyFailures.min, maximum: CONFIG_LIMITS.maxConsecutiveVerifyFailures.max },
        max_repeated_tool_calls: { type: 'integer', minimum: CONFIG_LIMITS.maxRepeatedToolCalls.min, maximum: CONFIG_LIMITS.maxRepeatedToolCalls.max },
        log_level: { type: 'string', enum: VALID_LOG_LEVELS },
      },
    },
  },
];

function isBinaryBuffer(buf) {
  const len = Math.min(buf.length, 4096);
  for (let i = 0; i < len; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function loadFilesForAsk(filePaths, workspaceDir, maxTotalBytes) {
  const loaded = [];
  const sections = [];
  let totalBytes = 0;

  for (const rawPath of filePaths) {
    if (typeof rawPath !== 'string' || !rawPath.trim()) continue;
    let absPath;
    let displayPath;
    if (workspaceDir && workspaceDir.trim()) {
      const resolved = resolveSafePath(workspaceDir, rawPath, { mustExist: true, allowRoot: false });
      absPath = resolved.absPath;
      displayPath = resolved.relPath;
    } else {
      absPath = path.resolve(rawPath.trim());
      if (!fs.existsSync(absPath)) {
        throw new Error(`File not found: "${rawPath}"`);
      }
      displayPath = rawPath.trim();
    }

    const stat = fs.statSync(absPath);
    if (!stat.isFile()) {
      throw new Error(`Path is not a file: "${displayPath}"`);
    }

    const remaining = maxTotalBytes - totalBytes;
    if (remaining <= 0) {
      loaded.push({ path: displayPath, bytes_read: 0, truncated: true, skipped: true });
      continue;
    }

    const buf = fs.readFileSync(absPath);
    if (isBinaryBuffer(buf)) {
      loaded.push({ path: displayPath, bytes_read: 0, binary: true, skipped: true });
      continue;
    }

    let text;
    let truncated = false;
    if (buf.length > remaining) {
      text = buf.subarray(0, remaining).toString('utf8');
      truncated = true;
      totalBytes += remaining;
    } else {
      text = buf.toString('utf8');
      totalBytes += buf.length;
    }

    loaded.push({
      path: displayPath,
      bytes_read: Buffer.byteLength(text, 'utf8'),
      total_bytes: buf.length,
      truncated,
    });
    sections.push(
      `--- BEGIN FILE: ${displayPath}${truncated ? ` (truncated to ${remaining} bytes of ${buf.length})` : ''} ---\n${text}\n--- END FILE: ${displayPath} ---`
    );
  }

  return { loaded, combinedText: sections.join('\n\n'), totalBytes };
}

async function handleLocalModelAsk(args, config, configPath) {
  if (typeof args.prompt !== 'string' || !args.prompt.trim()) {
    throw new Error('prompt is required and must be a non-empty string.');
  }

  const startedAt = Date.now();
  const effectiveBaseUrl = normalizeBaseUrl(args.base_url || config.baseUrl);
  const effectiveApiKey = args.api_key !== undefined ? String(args.api_key) : config.apiKey;
  const effectiveModel = resolveModelForRole(config, { model: args.model, role: 'ask' });
  const effectiveFallbacks = args.model ? [] : (config.fallbackModels || []);
  const effectiveReasoning = args.reasoning_effort || config.defaultReasoningEffort;

  let fileInfo = { loaded: [], combinedText: '', totalBytes: 0 };
  if (Array.isArray(args.file_paths) && args.file_paths.length > 0) {
    fileInfo = loadFilesForAsk(args.file_paths, args.workspace_dir, config.maxAskFilesTotalBytes);
  }

  const messages = [];
  if (typeof args.system_prompt === 'string' && args.system_prompt.trim()) {
    messages.push({ role: 'system', content: args.system_prompt.trim() });
  }
  const userContent = fileInfo.combinedText
    ? `${fileInfo.combinedText}\n\n## Instruction\n${args.prompt.trim()}`
    : args.prompt.trim();
  messages.push({ role: 'user', content: userContent });

  const effectiveTimeouts = resolveEffectiveTimeouts(config, {
    reasoningEffort: effectiveReasoning,
    requestTimeoutMs: args.request_timeout_ms,
  });
  const rawMaxOut = (args.max_output_tokens !== undefined && args.max_output_tokens !== null && args.max_output_tokens !== '' && typeof args.max_output_tokens !== 'boolean')
    ? args.max_output_tokens
    : config.maxOutputTokens;
  const effectiveMaxOutputTokens = Number.isFinite(Number(rawMaxOut)) && Number(rawMaxOut) > 0
    ? Math.min(CONFIG_LIMITS.maxOutputTokens.max, Math.round(Number(rawMaxOut)))
    : 0;

  const resp = await chatCompletion({
    baseUrl: effectiveBaseUrl,
    apiKey: effectiveApiKey,
    model: effectiveModel,
    fallbackModels: effectiveFallbacks,
    messages,
    reasoningEffort: effectiveReasoning,
    reasoningParamStyle: config.reasoningParamStyle,
    responseFormat: args.response_format_json ? { type: 'json_object' } : undefined,
    ...(effectiveMaxOutputTokens > 0 ? { maxTokens: effectiveMaxOutputTokens } : {}),
    timeoutMs: effectiveTimeouts.requestTimeoutMs,
  });

  const durationMs = Date.now() - startedAt;
  appendTaskHistory({
    task_id: `ask-${Date.now()}`,
    type: 'ask',
    status: 'completed',
    model_used: resp.modelUsed,
    endpoint_used: resp.baseUrl,
    task_preview: args.prompt.trim().slice(0, 140),
    files_changed_count: 0,
    steps_used: 1,
    duration_ms: durationMs,
    prompt_tokens: resp.usage.prompt_tokens,
    completion_tokens: resp.usage.completion_tokens,
  }, configPath);

  return {
    answer: String(resp.message?.content ?? '').trim(),
    model_used: resp.modelUsed,
    endpoint_used: resp.baseUrl,
    files_loaded: fileInfo.loaded,
    metrics: {
      duration_ms: durationMs,
      prompt_tokens: resp.usage.prompt_tokens,
      completion_tokens: resp.usage.completion_tokens,
    },
  };
}

async function handleListLocalModels(args, config) {
  const targetUrl = normalizeBaseUrl(args.base_url || config.baseUrl);
  const targetKey = args.api_key !== undefined ? String(args.api_key) : config.apiKey;
  const { baseUrl, models } = await listModels({
    baseUrl: targetUrl,
    apiKey: targetKey,
    timeoutMs: config.modelsTimeoutMs || DEFAULT_CONFIG.modelsTimeoutMs,
  });

  let filtered = models;
  if (typeof args.filter === 'string' && args.filter.trim()) {
    const q = args.filter.trim().toLowerCase();
    filtered = filtered.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        m.display_name.toLowerCase().includes(q) ||
        m.owned_by.toLowerCase().includes(q)
    );
  }
  if (args.only_tool_capable) {
    filtered = filtered.filter((m) => m.tool_call);
  }

  const fallbackSet = new Set(config.fallbackModels || []);
  const enriched = filtered.map((m) => ({
    ...m,
    is_default: m.id === config.defaultModel && baseUrl === config.baseUrl,
    is_fallback: fallbackSet.has(m.id),
    assigned_roles: Object.entries(config.roleModels || {})
      .filter(([, val]) => val === m.id)
      .map(([role]) => role),
  }));

  return {
    base_url: baseUrl,
    total: enriched.length,
    models: enriched,
    active_config: {
      baseUrl: config.baseUrl,
      activeEndpointId: config.activeEndpointId,
      defaultModel: config.defaultModel,
      fallbackModels: config.fallbackModels,
      roleModels: config.roleModels,
      defaultReasoningEffort: config.defaultReasoningEffort,
      endpoints: sanitizeConfigForDisplay(config).endpoints,
    },
  };
}

async function handleConfigureLocalWorker(args, config, configPath) {
  const mutatingKeys = [
    'base_url',
    'api_key',
    'default_model',
    'fallback_models',
    'role_models',
    'default_reasoning_effort',
    'reasoning_param_style',
    'default_max_steps',
    'max_steps_hard_limit',
    'max_batch_concurrency',
    'allow_shell_commands',
    'adaptive_timeout',
    'request_timeout_ms',
    'task_timeout_ms',
    'command_timeout_ms',
    'models_timeout_ms',
    'probe_timeout_ms',
    'grep_timeout_ms',
    'progress_heartbeat_ms',
    'max_output_tokens',
    'max_tool_output_chars',
    'max_returned_diff_chars',
    'max_ask_files_total_bytes',
    'max_read_lines',
    'max_read_bytes',
    'max_grep_matches',
    'max_list_entries',
    'max_verify_output_tail_chars',
    'max_summary_chars',
    'max_consecutive_verify_failures',
    'max_repeated_tool_calls',
    'log_level',
  ];
  const hasMutation = mutatingKeys.some((k) => args[k] !== undefined);
  const action = args.action || (hasMutation ? 'update' : 'get');

  if (action === 'get') {
    return {
      action: 'get',
      config_path: getConfigPath(configPath),
      config: sanitizeConfigForDisplay(config),
    };
  }

  if (action === 'probe_model') {
    const targetUrl = normalizeBaseUrl(args.base_url || config.baseUrl);
    const targetKey = args.api_key !== undefined ? String(args.api_key) : config.apiKey;
    const targetModel = (typeof args.default_model === 'string' && args.default_model.trim())
      ? args.default_model.trim()
      : config.defaultModel;
    const probe = await probeModel({
      baseUrl: targetUrl,
      apiKey: targetKey,
      model: targetModel,
      reasoningEffort: args.default_reasoning_effort || 'none',
      reasoningParamStyle: args.reasoning_param_style || config.reasoningParamStyle,
      timeoutMs: config.probeTimeoutMs || DEFAULT_CONFIG.probeTimeoutMs,
    });
    return { action: 'probe_model', probe };
  }

  let updated;
  if (action === 'save_endpoint') {
    if (!args.base_url) throw new Error('base_url is required for action="save_endpoint".');
    updated = upsertEndpoint(
      {
        id: args.endpoint_id,
        name: args.endpoint_name,
        baseUrl: args.base_url,
        apiKey: args.api_key,
        defaultModel: args.default_model,
      },
      { activate: args.activate !== false },
      configPath
    );
    clearReasoningStyleCache();
  } else if (action === 'switch_endpoint') {
    if (!args.endpoint_id) throw new Error('endpoint_id is required for action="switch_endpoint".');
    const exists = (config.endpoints || []).some((ep) => ep.id === args.endpoint_id);
    if (!exists) {
      throw new Error(`Endpoint "${args.endpoint_id}" not found. Saved endpoints: ${(config.endpoints || []).map((e) => e.id).join(', ')}`);
    }
    updated = updateConfig({ activeEndpointId: args.endpoint_id }, configPath);
    clearReasoningStyleCache();
  } else if (action === 'remove_endpoint') {
    if (!args.endpoint_id) throw new Error('endpoint_id is required for action="remove_endpoint".');
    updated = removeEndpoint(args.endpoint_id, configPath);
    clearReasoningStyleCache();
  } else {
    // update or select_model
    const patch = {};
    if (args.base_url !== undefined) patch.baseUrl = args.base_url;
    if (args.api_key !== undefined) patch.apiKey = args.api_key;
    if (args.default_model !== undefined) patch.defaultModel = args.default_model;
    if (args.fallback_models !== undefined) patch.fallbackModels = args.fallback_models;
    if (args.role_models !== undefined) patch.roleModels = args.role_models;
    if (args.default_reasoning_effort !== undefined) patch.defaultReasoningEffort = args.default_reasoning_effort;
    if (args.reasoning_param_style !== undefined) patch.reasoningParamStyle = args.reasoning_param_style;
    if (args.default_max_steps !== undefined) patch.defaultMaxSteps = args.default_max_steps;
    if (args.max_steps_hard_limit !== undefined) patch.maxStepsHardLimit = args.max_steps_hard_limit;
    if (args.max_batch_concurrency !== undefined) patch.maxBatchConcurrency = args.max_batch_concurrency;
    if (args.allow_shell_commands !== undefined) patch.allowShellCommands = args.allow_shell_commands;
    if (args.adaptive_timeout !== undefined) patch.adaptiveTimeout = args.adaptive_timeout;
    if (args.request_timeout_ms !== undefined) patch.requestTimeoutMs = args.request_timeout_ms;
    if (args.task_timeout_ms !== undefined) patch.taskTimeoutMs = args.task_timeout_ms;
    if (args.command_timeout_ms !== undefined) patch.commandTimeoutMs = args.command_timeout_ms;
    if (args.models_timeout_ms !== undefined) patch.modelsTimeoutMs = args.models_timeout_ms;
    if (args.probe_timeout_ms !== undefined) patch.probeTimeoutMs = args.probe_timeout_ms;
    if (args.grep_timeout_ms !== undefined) patch.grepTimeoutMs = args.grep_timeout_ms;
    if (args.progress_heartbeat_ms !== undefined) patch.progressHeartbeatMs = args.progress_heartbeat_ms;
    if (args.max_output_tokens !== undefined) patch.maxOutputTokens = args.max_output_tokens;
    if (args.max_tool_output_chars !== undefined) patch.maxToolOutputChars = args.max_tool_output_chars;
    if (args.max_returned_diff_chars !== undefined) patch.maxReturnedDiffChars = args.max_returned_diff_chars;
    if (args.max_ask_files_total_bytes !== undefined) patch.maxAskFilesTotalBytes = args.max_ask_files_total_bytes;
    if (args.max_read_lines !== undefined) patch.maxReadLines = args.max_read_lines;
    if (args.max_read_bytes !== undefined) patch.maxReadBytes = args.max_read_bytes;
    if (args.max_grep_matches !== undefined) patch.maxGrepMatches = args.max_grep_matches;
    if (args.max_list_entries !== undefined) patch.maxListEntries = args.max_list_entries;
    if (args.max_verify_output_tail_chars !== undefined) patch.maxVerifyOutputTailChars = args.max_verify_output_tail_chars;
    if (args.max_summary_chars !== undefined) patch.maxSummaryChars = args.max_summary_chars;
    if (args.max_consecutive_verify_failures !== undefined) patch.maxConsecutiveVerifyFailures = args.max_consecutive_verify_failures;
    if (args.max_repeated_tool_calls !== undefined) patch.maxRepeatedToolCalls = args.max_repeated_tool_calls;
    if (args.log_level !== undefined) patch.logLevel = args.log_level;

    updated = updateConfig(patch, configPath);
    if (args.base_url !== undefined || args.reasoning_param_style !== undefined) {
      clearReasoningStyleCache();
    }
  }

  const out = {
    action,
    saved: true,
    config_path: getConfigPath(configPath),
    config: sanitizeConfigForDisplay(updated),
  };

  const shouldVerify = args.verify_connectivity !== false && action !== 'remove_endpoint';
  if (shouldVerify) {
    try {
      const discovered = await listModels({
        baseUrl: updated.baseUrl,
        apiKey: updated.apiKey,
        timeoutMs: updated.modelsTimeoutMs || DEFAULT_CONFIG.modelsTimeoutMs,
      });
      const ids = discovered.models.map((m) => m.id);
      const modelMatched = ids.includes(updated.defaultModel);
      out.connectivity = {
        ok: true,
        base_url: discovered.baseUrl,
        models_count: ids.length,
        default_model_available: modelMatched,
        available_models: ids,
      };
      if (!modelMatched && ids.length > 0) {
        out.warning = `Selected default_model "${updated.defaultModel}" was not found in ${discovered.baseUrl}/models. Available models: ${ids.join(', ')}`;
      }
    } catch (err) {
      out.connectivity = {
        ok: false,
        base_url: updated.baseUrl,
        error: err.message,
      };
    }
  }

  return out;
}

export async function dispatchToolCall(name, args = {}, { configPath, onProgress } = {}) {
  const config = loadConfig(configPath);
  const safeArgs = args && typeof args === 'object' ? args : {};

  switch (name) {
    case 'delegate_coding_task':
      return await runCodingTask({
        task: safeArgs.task,
        workspaceDir: safeArgs.workspace_dir,
        targetFiles: safeArgs.target_files || [],
        constraints: safeArgs.constraints || [],
        verifyCmd: safeArgs.verify_cmd || '',
        allowCommands: safeArgs.allow_commands !== undefined ? Boolean(safeArgs.allow_commands) : true,
        model: safeArgs.model,
        baseUrl: safeArgs.base_url,
        apiKey: safeArgs.api_key,
        reasoningEffort: safeArgs.reasoning_effort,
        maxSteps: safeArgs.max_steps,
        requestTimeoutMs: safeArgs.request_timeout_ms,
        taskTimeoutMs: safeArgs.task_timeout_ms,
        maxOutputTokens: safeArgs.max_output_tokens,
        role: 'coding',
        config,
        configPath,
        onProgress,
      });

    case 'delegate_batch_tasks':
      return await runBatchTasks({
        workspaceDir: safeArgs.workspace_dir,
        tasks: safeArgs.tasks,
        maxConcurrency: safeArgs.max_concurrency,
        baseUrl: safeArgs.base_url,
        apiKey: safeArgs.api_key,
        model: safeArgs.model,
        config,
        configPath,
      });

    case 'local_model_ask':
      return await handleLocalModelAsk(safeArgs, config, configPath);

    case 'list_local_models':
      return await handleListLocalModels(safeArgs, config);

    case 'configure_local_worker':
      return await handleConfigureLocalWorker(safeArgs, config, configPath);

    default: {
      const err = new Error(`Unknown tool: "${name}"`);
      err.code = 'UNKNOWN_TOOL';
      throw err;
    }
  }
}

export async function handleJsonRpcMessage(msg, { configPath, sendNotification } = {}) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    if (msg && Object.prototype.hasOwnProperty.call(msg, 'id')) {
      return {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        error: { code: -32600, message: 'Invalid Request' },
      };
    }
    return null;
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
  const id = msg.id;
  const method = msg.method;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};

  // Notifications must not emit a response
  if (!hasId) {
    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return null;
    }
    return null;
  }

  try {
    if (method === 'initialize') {
      const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : SUPPORTED_PROTOCOL_VERSIONS[1];
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: {},
          },
          serverInfo: SERVER_INFO,
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };
    }

    if (method === 'tools/call') {
      const toolName = params.name;
      if (typeof toolName !== 'string' || !toolName) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ error: 'Missing required parameter: name' }) }],
            isError: true,
          },
        };
      }
      // Progress notifications are emitted ONLY when the client explicitly supplies a progressToken,
      // so MCP Stdio stdout is never polluted for clients that do not opt in.
      const progressToken = params._meta?.progressToken;
      const progressEnabled =
        progressToken !== undefined && progressToken !== null && typeof sendNotification === 'function';
      let lastProgress = { progress: 0, total: 0, message: `Running ${toolName}...` };
      const emitProgress = (payload) => {
        try {
          sendNotification({
            jsonrpc: '2.0',
            method: 'notifications/progress',
            params: {
              progressToken,
              progress: payload.progress,
              total: payload.total,
              message: payload.message,
            },
          });
        } catch {
          // Progress reporting must never break the JSON-RPC response path
        }
      };
      const onProgress = progressEnabled
        ? (update = {}) => {
            lastProgress = {
              progress: Number.isFinite(Number(update.progress)) ? Number(update.progress) : lastProgress.progress,
              total: Number.isFinite(Number(update.total)) ? Number(update.total) : lastProgress.total,
              message: typeof update.message === 'string' && update.message ? update.message : lastProgress.message,
            };
            emitProgress(lastProgress);
          }
        : undefined;

      let heartbeatTimer = null;
      try {
        if (onProgress) {
          const heartbeatCfg = loadConfig(configPath);
          const heartbeatMs = heartbeatCfg.progressHeartbeatMs;
          if (heartbeatMs > 0) {
            heartbeatTimer = setInterval(() => {
              emitProgress({
                progress: lastProgress.progress,
                total: lastProgress.total,
                message: `Still working: ${lastProgress.message}`,
              });
            }, heartbeatMs);
            heartbeatTimer.unref?.();
          }
        }
        const resultObj = await dispatchToolCall(toolName, params.arguments || {}, { configPath, onProgress });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(resultObj, null, 2) }],
            isError: false,
          },
        };
      } catch (err) {
        logWorker('warn', `Tool "${toolName}" returned error: ${err.message}`, null, configPath);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    error: err.message,
                    code: err.code || 'TOOL_ERROR',
                  },
                  null,
                  2
                ),
              },
            ],
            isError: true,
          },
        };
      } finally {
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
      }
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  } catch (err) {
    logWorker('error', `Unhandled JSON-RPC error on ${method}: ${err.message}`, null, configPath);
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err.message || 'Internal error' },
    };
  }
}

export function startStdioServer({ input = process.stdin, output = process.stdout, configPath } = {}) {
  let buffer = '';

  const writeMessage = (obj) => {
    if (!obj) return;
    try {
      output.write(JSON.stringify(obj) + '\n');
    } catch (err) {
      if (err?.code !== 'EPIPE') {
        logWorker('error', `Failed writing MCP response: ${err.message}`, null, configPath);
      }
    }
  };

  output.on?.('error', (err) => {
    if (err?.code === 'EPIPE') process.exit(0);
  });
  process.stderr.on?.('error', (err) => {
    if (err?.code === 'EPIPE') process.exit(0);
  });

  const processLine = async (rawLine) => {
    const line = rawLine.trim();
    if (!line) return;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch (err) {
      writeMessage({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: `Parse error: ${err.message}` },
      });
      return;
    }

    const response = await handleJsonRpcMessage(parsed, { configPath, sendNotification: writeMessage });
    if (response) writeMessage(response);
  };

  input.setEncoding?.('utf8');
  input.on('data', (chunk) => {
    buffer += chunk;
    let nlIdx;
    while ((nlIdx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nlIdx);
      buffer = buffer.slice(nlIdx + 1);
      void processLine(line);
    }
  });

  input.on('end', () => {
    if (buffer.trim()) {
      void processLine(buffer);
      buffer = '';
    }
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
  process.on('uncaughtException', (err) => {
    if (err?.code === 'EPIPE') process.exit(0);
    logWorker('error', `Uncaught exception: ${err.stack || err.message}`);
  });
  process.on('unhandledRejection', (reason) => {
    logWorker('error', `Unhandled rejection: ${reason?.stack || String(reason)}`);
  });
  startStdioServer();
}
