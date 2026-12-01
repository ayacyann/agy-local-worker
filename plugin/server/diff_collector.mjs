import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveWorkspaceRoot } from './guardrails.mjs';

const IS_WINDOWS = process.platform === 'win32';
const BINARY_SENTINEL = Symbol('BINARY_FILE');

function isLikelyBinary(buf) {
  const sampleLen = Math.min(buf.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function readSnapshot(absPath) {
  if (!fs.existsSync(absPath)) return null;
  const stat = fs.statSync(absPath);
  if (!stat.isFile()) return null;
  const buf = fs.readFileSync(absPath);
  if (isLikelyBinary(buf)) return BINARY_SENTINEL;
  return buf.toString('utf8');
}

function splitLines(text) {
  if (text === null || text === undefined || text === '') return [];
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

function computeLineOps(oldLines, newLines) {
  // Trim common prefix and suffix to keep DP matrix tiny on real edits
  let prefix = 0;
  const minLen = Math.min(oldLines.length, newLines.length);
  while (prefix < minLen && oldLines[prefix] === newLines[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const ops = [];
  for (let i = 0; i < prefix; i++) {
    ops.push({ type: 'equal', line: oldLines[i] });
  }

  const midOld = oldLines.slice(prefix, oldLines.length - suffix);
  const midNew = newLines.slice(prefix, newLines.length - suffix);

  if (midOld.length === 0 && midNew.length === 0) {
    // identical
  } else if (midOld.length === 0) {
    for (const line of midNew) ops.push({ type: 'add', line });
  } else if (midNew.length === 0) {
    for (const line of midOld) ops.push({ type: 'del', line });
  } else if (midOld.length * midNew.length <= 2_000_000) {
    const m = midOld.length;
    const n = midNew.length;
    const dp = new Int32Array((m + 1) * (n + 1));
    const width = n + 1;
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midOld[i] === midNew[j]) {
          dp[i * width + j] = dp[(i + 1) * width + (j + 1)] + 1;
        } else {
          const a = dp[(i + 1) * width + j];
          const b = dp[i * width + (j + 1)];
          dp[i * width + j] = a >= b ? a : b;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midOld[i] === midNew[j]) {
        ops.push({ type: 'equal', line: midOld[i] });
        i++;
        j++;
      } else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
        ops.push({ type: 'del', line: midOld[i] });
        i++;
      } else {
        ops.push({ type: 'add', line: midNew[j] });
        j++;
      }
    }
    while (i < m) ops.push({ type: 'del', line: midOld[i++] });
    while (j < n) ops.push({ type: 'add', line: midNew[j++] });
  } else {
    // Bounded fallback for gigantic diffs
    for (const line of midOld) ops.push({ type: 'del', line });
    for (const line of midNew) ops.push({ type: 'add', line });
  }

  for (let i = oldLines.length - suffix; i < oldLines.length; i++) {
    ops.push({ type: 'equal', line: oldLines[i] });
  }

  return ops;
}

export function buildUnifiedDiff(relPath, beforeContent, afterContent, contextLines = 3) {
  const safeRel = relPath.replace(/\\/g, '/');

  if (beforeContent === BINARY_SENTINEL || afterContent === BINARY_SENTINEL) {
    return {
      diff: `diff --git a/${safeRel} b/${safeRel}\nBinary files differ\n`,
      added: 0,
      deleted: 0,
      change: beforeContent === null ? 'created' : afterContent === null ? 'deleted' : 'modified',
    };
  }

  if (beforeContent === afterContent) {
    return { diff: '', added: 0, deleted: 0, change: 'unchanged' };
  }

  const isCreated = beforeContent === null;
  const isDeleted = afterContent === null;
  const oldLines = isCreated ? [] : splitLines(beforeContent);
  const newLines = isDeleted ? [] : splitLines(afterContent);

  const ops = computeLineOps(oldLines, newLines);
  let added = 0;
  let deleted = 0;
  for (const op of ops) {
    if (op.type === 'add') added++;
    else if (op.type === 'del') deleted++;
  }

  if (added === 0 && deleted === 0) {
    return { diff: '', added: 0, deleted: 0, change: 'unchanged' };
  }

  // Group change regions with surrounding context
  const changeIndices = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].type !== 'equal') changeIndices.push(i);
  }

  const ranges = [];
  for (const idx of changeIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(ops.length - 1, idx + contextLines);
    if (ranges.length > 0 && start <= ranges[ranges.length - 1].end + 1) {
      ranges[ranges.length - 1].end = Math.max(ranges[ranges.length - 1].end, end);
    } else {
      ranges.push({ start, end });
    }
  }

  // Precompute 1-based line numbers before each op
  const oldPosBefore = new Array(ops.length + 1);
  const newPosBefore = new Array(ops.length + 1);
  let oldCursor = 1;
  let newCursor = 1;
  for (let i = 0; i < ops.length; i++) {
    oldPosBefore[i] = oldCursor;
    newPosBefore[i] = newCursor;
    if (ops[i].type === 'equal') {
      oldCursor++;
      newCursor++;
    } else if (ops[i].type === 'del') {
      oldCursor++;
    } else if (ops[i].type === 'add') {
      newCursor++;
    }
  }
  oldPosBefore[ops.length] = oldCursor;
  newPosBefore[ops.length] = newCursor;

  const headerOld = isCreated ? '/dev/null' : `a/${safeRel}`;
  const headerNew = isDeleted ? '/dev/null' : `b/${safeRel}`;
  const out = [`diff --git a/${safeRel} b/${safeRel}`, `--- ${headerOld}`, `+++ ${headerNew}`];

  for (const range of ranges) {
    let oldCount = 0;
    let newCount = 0;
    const hunkLines = [];
    for (let i = range.start; i <= range.end; i++) {
      const op = ops[i];
      if (op.type === 'equal') {
        oldCount++;
        newCount++;
        hunkLines.push(` ${op.line}`);
      } else if (op.type === 'del') {
        oldCount++;
        hunkLines.push(`-${op.line}`);
      } else if (op.type === 'add') {
        newCount++;
        hunkLines.push(`+${op.line}`);
      }
    }
    const oldStart = oldCount === 0 ? Math.max(0, oldPosBefore[range.start] - 1) : oldPosBefore[range.start];
    const newStart = newCount === 0 ? Math.max(0, newPosBefore[range.start] - 1) : newPosBefore[range.start];
    out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
    out.push(...hunkLines);
  }

  return {
    diff: out.join('\n') + '\n',
    added,
    deleted,
    change: isCreated ? 'created' : isDeleted ? 'deleted' : 'modified',
  };
}

function runGit(args, cwd) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return null;
  }
}

function normalizeKey(p) {
  const s = p.replace(/\\/g, '/');
  return IS_WINDOWS ? s.toLowerCase() : s;
}

function countDiffLines(diffText) {
  let added = 0;
  let deleted = 0;
  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) added++;
    else if (line.startsWith('-')) deleted++;
  }
  return { added, deleted };
}

export function createDiffCollector(workspaceDir, { maxReturnedDiffChars = 12000, taskId } = {}) {
  const workspaceRoot = resolveWorkspaceRoot(workspaceDir);
  const id = taskId || `task-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  let isGitRepo = false;
  let gitTopLevel = null;
  const baselineDirtyKeys = new Set();
  const baselineUntrackedKeys = new Set();

  // Map<normalizedRelPath, { absPath, relPath, before }>
  const touched = new Map();

  function captureBaseline() {
    const inside = runGit(['rev-parse', '--is-inside-work-tree'], workspaceRoot);
    if (inside && inside.trim() === 'true') {
      const top = runGit(['rev-parse', '--show-toplevel'], workspaceRoot);
      if (top && top.trim()) {
        isGitRepo = true;
        try {
          gitTopLevel = fs.realpathSync(top.trim());
        } catch {
          gitTopLevel = path.resolve(top.trim());
        }
        const statusOut = runGit(['status', '--porcelain', '--untracked-files=all'], gitTopLevel);
        if (statusOut) {
          for (const line of statusOut.split(/\r?\n/)) {
            if (line.length < 4) continue;
            const code = line.slice(0, 2);
            let filePart = line.slice(3).trim();
            // Handle renamed entries "old -> new" and quoted git paths
            if (filePart.includes(' -> ')) {
              filePart = filePart.split(' -> ').pop().trim();
            }
            if (filePart.startsWith('"') && filePart.endsWith('"')) {
              filePart = filePart.slice(1, -1);
            }
            const key = normalizeKey(filePart);
            baselineDirtyKeys.add(key);
            if (code === '??') {
              baselineUntrackedKeys.add(key);
            }
          }
        }
      }
    }
    return { isGitRepo, gitTopLevel, baselineDirtyCount: baselineDirtyKeys.size };
  }

  function recordBeforeWrite(absPath) {
    const resolved = path.resolve(absPath);
    const relPath = path.relative(workspaceRoot, resolved).replace(/\\/g, '/');
    const key = normalizeKey(relPath);
    if (!touched.has(key)) {
      touched.set(key, {
        absPath: resolved,
        relPath,
        before: readSnapshot(resolved),
      });
    }
  }

  function hasTouchedFiles() {
    return touched.size > 0;
  }

  function collect() {
    const filesChanged = [];
    const diffChunks = [];

    for (const entry of touched.values()) {
      const after = readSnapshot(entry.absPath);
      const before = entry.before;

      if (before === after) continue;

      let usedGitDiff = false;
      if (isGitRepo && gitTopLevel && before !== null && after !== null) {
        const gitRel = path.relative(gitTopLevel, entry.absPath).replace(/\\/g, '/');
        const gitKey = normalizeKey(gitRel);
        // Use native `git diff` ONLY when the file was tracked and clean before worker started
        if (!baselineDirtyKeys.has(gitKey) && !baselineUntrackedKeys.has(gitKey)) {
          const gitDiff = runGit(['diff', '--no-ext-diff', '--', gitRel], gitTopLevel);
          if (gitDiff && gitDiff.trim()) {
            const { added, deleted } = countDiffLines(gitDiff);
            filesChanged.push({
              path: entry.relPath,
              change: 'modified',
              added,
              deleted,
            });
            diffChunks.push(gitDiff.endsWith('\n') ? gitDiff : gitDiff + '\n');
            usedGitDiff = true;
          }
        }
      }

      if (!usedGitDiff) {
        const built = buildUnifiedDiff(entry.relPath, before, after, 3);
        if (built.change !== 'unchanged' && built.diff) {
          filesChanged.push({
            path: entry.relPath,
            change: built.change,
            added: built.added,
            deleted: built.deleted,
          });
          diffChunks.push(built.diff);
        }
      }
    }

    const fullDiff = diffChunks.join('\n').trim();
    const limit = Math.max(1000, Number(maxReturnedDiffChars) || 12000);

    if (fullDiff.length <= limit) {
      return {
        is_git: isGitRepo,
        files_changed: filesChanged,
        diff: fullDiff,
      };
    }

    // Write full diff to temp file and return compact summary + leading hunks
    const diffsDir = path.join(os.tmpdir(), 'agy-local-worker-diffs');
    fs.mkdirSync(diffsDir, { recursive: true });
    const fullDiffPath = path.join(diffsDir, `${id}.diff`);
    fs.writeFileSync(fullDiffPath, fullDiff + '\n', 'utf8');

    const statHeader = [
      `# Diff truncated (${fullDiff.length} chars > limit ${limit} chars)`,
      '# Changed files summary:',
      ...filesChanged.map((f) => `  - [${f.change}] ${f.path} (+${f.added} / -${f.deleted})`),
      `# Full diff saved at: ${fullDiffPath}`,
      '',
    ].join('\n');

    const footer = `\n... [truncated; see full diff at ${fullDiffPath}]`;
    const budget = Math.max(400, limit - statHeader.length - footer.length);
    const truncated = `${statHeader}${fullDiff.slice(0, budget)}${footer}`;

    return {
      is_git: isGitRepo,
      files_changed: filesChanged,
      diff: truncated,
      full_diff_path: fullDiffPath,
    };
  }

  return {
    workspaceRoot,
    captureBaseline,
    recordBeforeWrite,
    hasTouchedFiles,
    collect,
  };
}
