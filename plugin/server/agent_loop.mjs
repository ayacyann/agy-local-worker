import crypto from 'node:crypto';
import {
  appendTaskHistory,
  CONFIG_LIMITS,
  DEFAULT_CONFIG,
  logWorker,
  normalizeBaseUrl,
  resolveEffectiveTimeouts,
  resolveModelForRole,
} from './config.mjs';
import { createDiffCollector } from './diff_collector.mjs';
import { clampMaxSteps, resolveWorkspaceRoot } from './guardrails.mjs';
import { chatCompletion } from './llm_client.mjs';
import { buildWorkerToolDefinitions, createWorkerToolExecutor } from './tools.mjs';

const SYSTEM_PROMPT = `You are a precision local coding worker delegated by an architect model.
Follow these strict operating rules:
1. Respect every constraint provided in the task brief; never violate architectural contracts or modify unrelated files.
2. Before modifying any file, inspect the relevant code with read_file, list_dir, or grep_search.
3. Prefer minimal, surgical edit_file replacements over full-file write_file overwrites whenever editing an existing file.
4. If a verify_cmd is provided and shell commands are allowed, you MUST run verify_cmd via run_command after finishing your edits, and fix any failures before finishing.
5. Never invent paths or guess command outputs. If blocked by missing info or sandbox rules, clearly explain the blocker and stop.
6. When done, respond with a concise Chinese summary (<= 500 characters) covering: what was implemented/changed, verification result, and any remaining caveats or blockers.`;

function buildUserPrompt({ task, targetFiles, constraints, verifyCmd, allowCommands }) {
  const parts = ['## Task Specification', task.trim()];
  if (Array.isArray(targetFiles) && targetFiles.length > 0) {
    parts.push('', '## Suggested Target Files', ...targetFiles.map((f) => `- ${f}`));
  }
  if (Array.isArray(constraints) && constraints.length > 0) {
    parts.push('', '## Hard Constraints (MUST OBEY)', ...constraints.map((c) => `- ${c}`));
  }
  if (verifyCmd && verifyCmd.trim()) {
    parts.push(
      '',
      '## Required Verification Command',
      allowCommands
        ? `Run \`${verifyCmd.trim()}\` via run_command after your changes and ensure it exits with code 0.`
        : `Verify command \`${verifyCmd.trim()}\` was listed, but shell commands are disabled for this task.`
    );
  }
  return parts.join('\n');
}

function normalizeCmdForMatch(cmd) {
  return String(cmd || '').trim().replace(/\s+/g, ' ');
}

function isVerifyCommandMatch(executedCmd, verifyCmd) {
  if (!verifyCmd) return false;
  const a = normalizeCmdForMatch(executedCmd);
  const b = normalizeCmdForMatch(verifyCmd);
  return a === b || a.includes(b);
}

function tailChars(text, maxLen = 2000) {
  const s = String(text || '');
  if (s.length <= maxLen) return s;
  return `... [truncated ${s.length - maxLen} chars]\n${s.slice(s.length - maxLen)}`;
}

function trimSummary(text, maxLen = 1200) {
  const s = String(text || '').trim();
  if (!s) return '任务执行结束（模型未输出总结文本）。';
  return s.length <= maxLen ? s : `${s.slice(0, maxLen - 3)}...`;
}

export async function runCodingTask({
  task,
  workspaceDir,
  targetFiles = [],
  constraints = [],
  verifyCmd = '',
  allowCommands = true,
  model,
  baseUrl,
  apiKey,
  reasoningEffort,
  maxSteps,
  requestTimeoutMs,
  taskTimeoutMs,
  maxOutputTokens,
  role = 'coding',
  config,
  configPath,
  onProgress,
}) {
  if (typeof task !== 'string' || !task.trim()) {
    throw new Error('task is required and must be a non-empty string.');
  }

  const startedAt = Date.now();
  const taskId = `worker-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const workspaceRoot = resolveWorkspaceRoot(workspaceDir);

  const effectiveBaseUrl = normalizeBaseUrl(baseUrl || config.baseUrl);
  const effectiveApiKey = apiKey !== undefined ? String(apiKey) : config.apiKey;
  const effectiveModel = resolveModelForRole(config, { model, role });
  const effectiveFallbacks = model ? [] : (config.fallbackModels || []);
  const effectiveReasoning = reasoningEffort || config.defaultReasoningEffort;
  const effectiveMaxSteps = clampMaxSteps(maxSteps, config);
  const effectiveAllowCommands = Boolean(allowCommands) && Boolean(config.allowShellCommands);
  const effectiveTimeouts = resolveEffectiveTimeouts(config, {
    reasoningEffort: effectiveReasoning,
    requestTimeoutMs,
    taskTimeoutMs,
  });
  const effectiveMaxOutputTokens = (() => {
    const raw = (maxOutputTokens !== undefined && maxOutputTokens !== null && maxOutputTokens !== '' && typeof maxOutputTokens !== 'boolean')
      ? maxOutputTokens
      : config.maxOutputTokens;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(CONFIG_LIMITS.maxOutputTokens.max, Math.round(n));
  })();
  const maxVerifyTailChars = Math.max(
    CONFIG_LIMITS.maxVerifyOutputTailChars.min,
    Math.min(CONFIG_LIMITS.maxVerifyOutputTailChars.max, Math.round(Number(config.maxVerifyOutputTailChars) || DEFAULT_CONFIG.maxVerifyOutputTailChars))
  );
  const maxSummaryChars = Math.max(
    CONFIG_LIMITS.maxSummaryChars.min,
    Math.min(CONFIG_LIMITS.maxSummaryChars.max, Math.round(Number(config.maxSummaryChars) || DEFAULT_CONFIG.maxSummaryChars))
  );
  const maxRepeatedCalls = Math.max(
    CONFIG_LIMITS.maxRepeatedToolCalls.min,
    Math.min(CONFIG_LIMITS.maxRepeatedToolCalls.max, Math.round(Number(config.maxRepeatedToolCalls) || DEFAULT_CONFIG.maxRepeatedToolCalls))
  );
  const deadlineMs = startedAt + effectiveTimeouts.taskTimeoutMs;

  const diffCollector = createDiffCollector(workspaceRoot, {
    maxReturnedDiffChars: config.maxReturnedDiffChars,
    taskId,
  });
  diffCollector.captureBaseline();

  const executor = createWorkerToolExecutor({
    workspaceDir: workspaceRoot,
    config,
    allowCommands: effectiveAllowCommands,
    diffCollector,
    deadlineMs,
  });

  const allToolDefs = buildWorkerToolDefinitions(config);
  const activeTools = effectiveAllowCommands
    ? allToolDefs
    : allToolDefs.filter((t) => t.function.name !== 'run_command');

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: buildUserPrompt({
        task,
        targetFiles,
        constraints,
        verifyCmd,
        allowCommands: effectiveAllowCommands,
      }),
    },
  ];

  const metrics = {
    steps_used: 0,
    duration_ms: 0,
    prompt_tokens: 0,
    completion_tokens: 0,
  };

  const verification = {
    command: verifyCmd ? verifyCmd.trim() : '',
    ran: false,
    exit_code: null,
    output_tail: '',
  };

  const blockers = [];
  let modelUsed = effectiveModel;
  let status = 'partial';
  let summary = '';
  let consecutiveVerifyFailures = 0;
  let lastToolSig = '';
  let repeatedToolSigCount = 0;
  let autoVerifyAttempted = false;

  const maxVerifyFailures = Math.max(1, Number(config.maxConsecutiveVerifyFailures) || 2);

  logWorker('info', `Starting coding task ${taskId}`, {
    model: effectiveModel,
    baseUrl: effectiveBaseUrl,
    workspaceRoot,
    maxSteps: effectiveMaxSteps,
    requestTimeoutMs: effectiveTimeouts.requestTimeoutMs,
    taskTimeoutMs: effectiveTimeouts.taskTimeoutMs,
    adaptiveMultiplier: effectiveTimeouts.multiplier,
  }, configPath);

  try {
    for (let step = 1; step <= effectiveMaxSteps; step++) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs <= 1000) {
        status = 'timeout';
        const adaptiveNote = effectiveTimeouts.adaptiveApplied ? ` (adaptive x${effectiveTimeouts.multiplier})` : '';
        blockers.push(`Task exceeded taskTimeoutMs (${effectiveTimeouts.taskTimeoutMs}ms${adaptiveNote}).`);
        break;
      }

      if (typeof onProgress === 'function') {
        try {
          onProgress({
            progress: step,
            total: effectiveMaxSteps,
            message: `Step ${step}/${effectiveMaxSteps}`,
          });
        } catch {
          // Progress reporting must never break the coding loop
        }
      }

      const callTimeoutMs = Math.min(effectiveTimeouts.requestTimeoutMs, remainingMs);
      let resp;
      try {
        resp = await chatCompletion({
          baseUrl: effectiveBaseUrl,
          apiKey: effectiveApiKey,
          model: effectiveModel,
          fallbackModels: effectiveFallbacks,
          messages,
          tools: activeTools,
          toolChoice: 'auto',
          reasoningEffort: effectiveReasoning,
          reasoningParamStyle: config.reasoningParamStyle,
          ...(effectiveMaxOutputTokens > 0 ? { maxTokens: effectiveMaxOutputTokens } : {}),
          timeoutMs: callTimeoutMs,
        });
      } catch (err) {
        if (Date.now() >= deadlineMs || err.name === 'TimeoutError' || err.name === 'AbortError') {
          status = 'timeout';
          blockers.push(`LLM request timed out: ${err.message}`);
        } else {
          status = 'blocked';
          blockers.push(`LLM request failed: ${err.message}`);
        }
        break;
      }

      if (resp.finishReason === 'length') {
        logWorker('warn', `Model response hit finish_reason="length" at step ${step}/${effectiveMaxSteps} for ${taskId} (maxOutputTokens=${effectiveMaxOutputTokens || 'gateway-default'})`, null, configPath);
      }

      metrics.steps_used = step;
      metrics.prompt_tokens += resp.usage.prompt_tokens;
      metrics.completion_tokens += resp.usage.completion_tokens;
      modelUsed = resp.modelUsed || modelUsed;

      const assistantMsg = resp.message;
      const toolCalls = Array.isArray(assistantMsg.tool_calls) ? assistantMsg.tool_calls : [];

      if (toolCalls.length === 0) {
        summary = assistantMsg.content || '';

        // If verify_cmd was required and files were modified, ensure verification actually ran
        if (
          verifyCmd &&
          verifyCmd.trim() &&
          effectiveAllowCommands &&
          !verification.ran &&
          !autoVerifyAttempted &&
          diffCollector.hasTouchedFiles()
        ) {
          autoVerifyAttempted = true;
          const vRes = await executor.runVerifyDirectly(verifyCmd.trim());
          if (vRes.commandResult) {
            verification.ran = true;
            verification.exit_code = vRes.commandResult.exit_code;
            verification.output_tail = tailChars(vRes.commandResult.output, maxVerifyTailChars);
            if (vRes.commandResult.exit_code === 0) {
              status = 'completed';
              break;
            }
            consecutiveVerifyFailures++;
            if (consecutiveVerifyFailures >= maxVerifyFailures || step >= effectiveMaxSteps) {
              status = 'verify_failed';
              blockers.push(`Verification command "${verifyCmd.trim()}" failed with exit code ${vRes.commandResult.exit_code}.`);
              break;
            }
            // Feed failure back to local worker for self-repair
            messages.push({ role: 'assistant', content: summary });
            messages.push({
              role: 'user',
              content: `You finished without running the required verify_cmd. Running \`${verifyCmd.trim()}\` returned exit code ${vRes.commandResult.exit_code}:\n${verification.output_tail}\nPlease fix the issue and re-run \`${verifyCmd.trim()}\`.`,
            });
            continue;
          }
        }

        if (verification.ran && verification.exit_code !== 0) {
          status = 'verify_failed';
        } else {
          status = 'completed';
        }
        break;
      }

      // Duplicate tool-call loop circuit breaker (N consecutive identical rounds)
      const sig = JSON.stringify(
        toolCalls.map((tc) => [tc?.function?.name || '', tc?.function?.arguments || ''])
      );
      if (sig === lastToolSig) {
        repeatedToolSigCount++;
      } else {
        lastToolSig = sig;
        repeatedToolSigCount = 1;
      }

      if (repeatedToolSigCount >= maxRepeatedCalls) {
        status = 'blocked';
        blockers.push(`Circuit breaker triggered: model repeated identical tool call ${maxRepeatedCalls} consecutive rounds.`);
        messages.push({
          role: 'user',
          content: `You have repeated the exact same tool call ${maxRepeatedCalls} times in a row. Stop calling tools and provide a concise Chinese summary of what was completed and what blocked you.`,
        });
        try {
          const wrapUpCapMs = Math.max(30000, Number(config.probeTimeoutMs) || DEFAULT_CONFIG.probeTimeoutMs);
          const finalResp = await chatCompletion({
            baseUrl: effectiveBaseUrl,
            apiKey: effectiveApiKey,
            model: modelUsed,
            fallbackModels: [],
            messages,
            reasoningEffort: 'none',
            reasoningParamStyle: config.reasoningParamStyle,
            timeoutMs: Math.min(wrapUpCapMs, Math.max(5000, deadlineMs - Date.now())),
          });
          metrics.prompt_tokens += finalResp.usage.prompt_tokens;
          metrics.completion_tokens += finalResp.usage.completion_tokens;
          summary = finalResp.message?.content || summary;
        } catch {
          // keep fallback summary
        }
        break;
      }

      // Preserve reasoning_content if provided (required by some DeepSeek/thinking endpoints on multi-turn tool calls)
      const storedAssistant = {
        role: 'assistant',
        content: assistantMsg.content ?? null,
        tool_calls: toolCalls,
      };
      if (typeof assistantMsg.reasoning_content === 'string') {
        storedAssistant.reasoning_content = assistantMsg.reasoning_content;
      }
      messages.push(storedAssistant);

      let trippedVerifyBreaker = false;
      for (const tc of toolCalls) {
        const toolName = tc?.function?.name || '';
        const toolArgs = tc?.function?.arguments || '{}';
        const execResult = await executor.execute(toolName, toolArgs);

        messages.push({
          role: 'tool',
          tool_call_id: tc.id || `call_${step}`,
          content: execResult.text,
        });

        if (toolName === 'run_command' && execResult.commandResult) {
          const cr = execResult.commandResult;
          if (isVerifyCommandMatch(cr.command, verifyCmd)) {
            verification.ran = true;
            verification.exit_code = cr.exit_code;
            verification.output_tail = tailChars(cr.output, maxVerifyTailChars);
            if (cr.exit_code === 0) {
              consecutiveVerifyFailures = 0;
            } else {
              consecutiveVerifyFailures++;
              if (consecutiveVerifyFailures >= maxVerifyFailures) {
                status = 'verify_failed';
                blockers.push(
                  `Circuit breaker triggered: verify_cmd "${verifyCmd.trim()}" failed ${consecutiveVerifyFailures} consecutive times (last exit_code=${cr.exit_code}).`
                );
                trippedVerifyBreaker = true;
                break;
              }
            }
          }
        }
      }

      if (trippedVerifyBreaker) {
        break;
      }

      if (step === effectiveMaxSteps) {
        status = 'partial';
        blockers.push(`Reached max_steps limit (${effectiveMaxSteps}) before worker concluded.`);
      }
    }
  } finally {
    metrics.duration_ms = Date.now() - startedAt;
  }

  const diffReport = diffCollector.collect();
  if (!summary) {
    if (status === 'verify_failed') {
      summary = `本地模型已完成部分修改（${diffReport.files_changed.length} 个文件），但验证命令连续失败，已熔断交回主模型审查。`;
    } else if (status === 'timeout') {
      summary = `任务执行超时（已耗时 ${metrics.duration_ms}ms），已收集当前已产生的 ${diffReport.files_changed.length} 个文件变更。`;
    } else if (status === 'blocked') {
      summary = `本地模型受阻并中止执行：${blockers.join('；')}`;
    } else {
      summary = `达到最大步数（${effectiveMaxSteps}），当前已产生 ${diffReport.files_changed.length} 个文件变更。`;
    }
  }

  const result = {
    status,
    model_used: modelUsed,
    endpoint_used: effectiveBaseUrl,
    summary: trimSummary(summary, maxSummaryChars),
    files_changed: diffReport.files_changed,
    diff: diffReport.diff,
    ...(diffReport.full_diff_path ? { full_diff_path: diffReport.full_diff_path } : {}),
    verification,
    blockers,
    metrics,
  };

  appendTaskHistory({
    task_id: taskId,
    type: role,
    status: result.status,
    model_used: result.model_used,
    endpoint_used: result.endpoint_used,
    task_preview: task.trim().slice(0, 140),
    files_changed_count: result.files_changed.length,
    steps_used: result.metrics.steps_used,
    duration_ms: result.metrics.duration_ms,
    prompt_tokens: result.metrics.prompt_tokens,
    completion_tokens: result.metrics.completion_tokens,
  }, configPath);

  return result;
}
