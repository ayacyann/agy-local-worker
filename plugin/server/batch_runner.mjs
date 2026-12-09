import path from 'node:path';
import { runCodingTask } from './agent_loop.mjs';
import { clampBatchConcurrency, resolveWorkspaceRoot } from './guardrails.mjs';

const IS_WINDOWS = process.platform === 'win32';

function normalizeTargetFile(workspaceRoot, filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return null;
  const trimmed = filePath.trim();
  const abs = path.isAbsolute(trimmed)
    ? path.resolve(trimmed)
    : path.resolve(workspaceRoot, trimmed);
  const rel = path.relative(workspaceRoot, abs).replace(/\\/g, '/').replace(/^\.\//, '');
  return IS_WINDOWS ? rel.toLowerCase() : rel;
}

function pathsOverlap(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a === '.' || b === '.') return true;
  return a.startsWith(b + '/') || b.startsWith(a + '/');
}

export function planBatchExecution(workspaceDir, tasks) {
  const workspaceRoot = resolveWorkspaceRoot(workspaceDir);
  const normalizedTasks = tasks.map((t, index) => ({
    index,
    id: (typeof t.id === 'string' && t.id.trim()) ? t.id.trim() : `task-${index + 1}`,
    spec: t,
    files: Array.isArray(t.target_files)
      ? t.target_files.map((f) => normalizeTargetFile(workspaceRoot, f)).filter(Boolean)
      : [],
  }));

  // Union-Find to group tasks with overlapping target_files into serial chains
  const parent = normalizedTasks.map((_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const pairOverlaps = new Map(); // rootIndex -> Set<file>

  for (let i = 0; i < normalizedTasks.length; i++) {
    for (let j = i + 1; j < normalizedTasks.length; j++) {
      const overlapping = [];
      for (const fa of normalizedTasks[i].files) {
        for (const fb of normalizedTasks[j].files) {
          if (pathsOverlap(fa, fb)) {
            overlapping.push(fa === fb ? fa : `${fa} <-> ${fb}`);
          }
        }
      }
      if (overlapping.length > 0) {
        union(i, j);
        const key = `${i}:${j}`;
        pairOverlaps.set(key, overlapping);
      }
    }
  }

  const groupsByRoot = new Map();
  for (let i = 0; i < normalizedTasks.length; i++) {
    const root = find(i);
    if (!groupsByRoot.has(root)) groupsByRoot.set(root, []);
    groupsByRoot.get(root).push(normalizedTasks[i]);
  }

  const chains = [];
  const conflictDowngrades = [];

  for (const group of groupsByRoot.values()) {
    group.sort((a, b) => a.index - b.index);
    chains.push(group);
    if (group.length > 1) {
      const filesSet = new Set();
      for (let a = 0; a < group.length; a++) {
        for (let b = a + 1; b < group.length; b++) {
          const hits = pairOverlaps.get(`${group[a].index}:${group[b].index}`) || [];
          for (const h of hits) filesSet.add(h);
        }
      }
      conflictDowngrades.push({
        task_ids: group.map((g) => g.id),
        overlapping_files: [...filesSet],
        reason: 'Overlapping target_files detected; automatically downgraded to serial execution to prevent concurrent write conflicts.',
      });
    }
  }

  return { chains, conflictDowngrades };
}

export async function runBatchTasks({
  workspaceDir,
  tasks,
  maxConcurrency,
  baseUrl,
  apiKey,
  model,
  config,
  configPath,
}) {
  if (!Array.isArray(tasks) || tasks.length === 0) {
    throw new Error('tasks must be a non-empty array.');
  }

  const startedAt = Date.now();
  const effectiveConcurrency = clampBatchConcurrency(maxConcurrency, config);
  const { chains, conflictDowngrades } = planBatchExecution(workspaceDir, tasks);

  const resultsByIndex = new Array(tasks.length);
  let nextChainIdx = 0;

  async function runOneItem(item) {
    const t = item.spec;
    try {
      const res = await runCodingTask({
        task: t.task,
        workspaceDir,
        targetFiles: t.target_files || [],
        constraints: t.constraints || [],
        verifyCmd: t.verify_cmd || '',
        allowCommands: t.allow_commands !== undefined ? Boolean(t.allow_commands) : true,
        model: t.model || model,
        baseUrl: t.base_url || baseUrl,
        apiKey: t.api_key !== undefined ? t.api_key : apiKey,
        reasoningEffort: t.reasoning_effort,
        maxSteps: t.max_steps,
        requestTimeoutMs: t.request_timeout_ms,
        taskTimeoutMs: t.task_timeout_ms,
        maxOutputTokens: t.max_output_tokens,
        role: 'batch',
        config,
        configPath,
      });
      resultsByIndex[item.index] = { id: item.id, ...res };
    } catch (err) {
      resultsByIndex[item.index] = {
        id: item.id,
        status: 'blocked',
        model_used: t.model || model || config.defaultModel,
        endpoint_used: t.base_url || baseUrl || config.baseUrl,
        summary: `子任务执行异常：${err.message}`,
        files_changed: [],
        diff: '',
        verification: { command: t.verify_cmd || '', ran: false, exit_code: null, output_tail: '' },
        blockers: [err.message],
        metrics: { steps_used: 0, duration_ms: 0, prompt_tokens: 0, completion_tokens: 0 },
      };
    }
  }

  async function workerLoop() {
    while (true) {
      const idx = nextChainIdx++;
      if (idx >= chains.length) break;
      const chain = chains[idx];
      for (const item of chain) {
        await runOneItem(item);
      }
    }
  }

  const workerCount = Math.min(effectiveConcurrency, chains.length);
  await Promise.all(Array.from({ length: workerCount }, () => workerLoop()));

  const totals = {
    total_tasks: resultsByIndex.length,
    completed: 0,
    partial: 0,
    verify_failed: 0,
    blocked: 0,
    timeout: 0,
    duration_ms: Date.now() - startedAt,
    prompt_tokens: 0,
    completion_tokens: 0,
  };

  for (const r of resultsByIndex) {
    if (r.status in totals) totals[r.status]++;
    totals.prompt_tokens += r.metrics?.prompt_tokens || 0;
    totals.completion_tokens += r.metrics?.completion_tokens || 0;
  }

  return {
    status: totals.completed === totals.total_tasks ? 'completed' : totals.completed > 0 ? 'partial' : 'failed',
    max_concurrency_used: effectiveConcurrency,
    conflict_downgrades: conflictDowngrades,
    summary_metrics: totals,
    results: resultsByIndex,
  };
}
