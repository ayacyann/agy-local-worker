import fs from 'node:fs';
import path from 'node:path';

const IS_WINDOWS = process.platform === 'win32';

function normalizeForComparison(p) {
  const resolved = path.resolve(p);
  return IS_WINDOWS ? resolved.toLowerCase() : resolved;
}

export function isSubpath(parentReal, childReal) {
  const parentCmp = normalizeForComparison(parentReal);
  const childCmp = normalizeForComparison(childReal);
  const rel = path.relative(parentCmp, childCmp);
  if (rel === '') return true;
  if (rel.startsWith('..')) return false;
  if (path.isAbsolute(rel)) return false;
  return true;
}

export function resolveWorkspaceRoot(workspaceDir) {
  if (typeof workspaceDir !== 'string' || !workspaceDir.trim()) {
    throw new Error('workspace_dir is required and must be a non-empty string.');
  }
  const abs = path.resolve(workspaceDir);
  let stat;
  try {
    stat = fs.statSync(abs);
  } catch {
    throw new Error(`workspace_dir does not exist: ${workspaceDir}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`workspace_dir is not a directory: ${workspaceDir}`);
  }
  return fs.realpathSync(abs);
}

/**
 * Resolve a target path inside workspaceDir, preventing both lexical traversal (../)
 * and symlink/junction escapes (both for existing paths and not-yet-created paths).
 */
export function resolveSafePath(workspaceDir, targetPath, { mustExist = false, allowRoot = true } = {}) {
  const wsReal = resolveWorkspaceRoot(workspaceDir);
  if (typeof targetPath !== 'string' || !targetPath.trim()) {
    if (allowRoot) {
      return { absPath: wsReal, relPath: '.', workspaceRoot: wsReal };
    }
    throw new Error('Path must be a non-empty string.');
  }

  const trimmed = targetPath.trim();
  const candidate = path.isAbsolute(trimmed)
    ? path.resolve(trimmed)
    : path.resolve(wsReal, trimmed);

  // 1. Lexical containment check (blocks ../ and cross-drive absolute paths)
  if (!isSubpath(wsReal, candidate)) {
    throw new Error(`Path escapes workspace sandbox: "${targetPath}"`);
  }

  // 2. Symlink / junction escape check
  if (fs.existsSync(candidate)) {
    const realTarget = fs.realpathSync(candidate);
    if (!isSubpath(wsReal, realTarget)) {
      throw new Error(`Symlink escapes workspace sandbox: "${targetPath}" -> "${realTarget}"`);
    }
    const relPath = path.relative(wsReal, realTarget).replace(/\\/g, '/') || '.';
    return { absPath: realTarget, relPath, workspaceRoot: wsReal };
  }

  if (mustExist) {
    throw new Error(`Path does not exist inside workspace: "${targetPath}"`);
  }

  // Walk up to nearest existing ancestor and verify its realpath stays inside wsReal
  let cursor = path.dirname(candidate);
  const trailingSegments = [path.basename(candidate)];
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    trailingSegments.unshift(path.basename(cursor));
    cursor = parent;
  }

  if (fs.existsSync(cursor)) {
    const realAncestor = fs.realpathSync(cursor);
    if (!isSubpath(wsReal, realAncestor)) {
      throw new Error(`Parent symlink escapes workspace sandbox: "${targetPath}" -> "${realAncestor}"`);
    }
    const resolvedNew = path.join(realAncestor, ...trailingSegments);
    if (!isSubpath(wsReal, resolvedNew)) {
      throw new Error(`Resolved path escapes workspace sandbox: "${targetPath}"`);
    }
    const relPath = path.relative(wsReal, resolvedNew).replace(/\\/g, '/') || '.';
    return { absPath: resolvedNew, relPath, workspaceRoot: wsReal };
  }

  throw new Error(`Unable to resolve path safely inside workspace: "${targetPath}"`);
}

export function assertCommandAllowed(command, config, { allowCommands = true } = {}) {
  if (!config?.allowShellCommands) {
    throw new Error('Shell commands are disabled in agy-local-worker configuration (allowShellCommands=false).');
  }
  if (!allowCommands) {
    throw new Error('Shell commands are disabled for this task (allow_commands=false).');
  }
  if (typeof command !== 'string' || !command.trim()) {
    throw new Error('Command must be a non-empty string.');
  }

  const trimmed = command.trim();
  const patterns = Array.isArray(config?.blockedCommandPatterns) ? config.blockedCommandPatterns : [];

  for (const rawPattern of patterns) {
    let regex;
    try {
      regex = new RegExp(rawPattern, 'i');
    } catch {
      continue;
    }
    if (regex.test(trimmed)) {
      throw new Error(`Blocked dangerous command matching policy pattern /${rawPattern}/i: "${trimmed}"`);
    }
  }
  return trimmed;
}

export function clampMaxSteps(requestedSteps, config) {
  const hardLimit = Math.max(1, Number(config?.maxStepsHardLimit) || 100);
  const defaultSteps = Math.max(1, Math.min(hardLimit, Number(config?.defaultMaxSteps) || 40));
  if (requestedSteps === undefined || requestedSteps === null) return defaultSteps;
  const n = Number(requestedSteps);
  if (!Number.isFinite(n)) return defaultSteps;
  return Math.max(1, Math.min(hardLimit, Math.round(n)));
}

export function clampBatchConcurrency(requestedConcurrency, config) {
  const cfgDefault = Math.max(1, Math.min(5, Number(config?.maxBatchConcurrency) || 2));
  if (requestedConcurrency === undefined || requestedConcurrency === null) return cfgDefault;
  const n = Number(requestedConcurrency);
  if (!Number.isFinite(n)) return cfgDefault;
  return Math.max(1, Math.min(5, Math.round(n)));
}

export function truncateToolOutput(text, maxChars = 12000) {
  const str = typeof text === 'string' ? text : String(text ?? '');
  const limit = Math.max(500, Number(maxChars) || 12000);
  if (str.length <= limit) return str;

  const headLen = limit >= 3000 ? 2000 : Math.floor(limit * 0.2);
  const tailLen = Math.max(200, limit - headLen - 64);
  const omitted = str.length - headLen - tailLen;
  return `${str.slice(0, headLen)}\n... [truncated ${omitted} chars] ...\n${str.slice(str.length - tailLen)}`;
}
