import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_LIMITS, DEFAULT_CONFIG } from './config.mjs';
import {
  assertCommandAllowed,
  resolveSafePath,
  truncateToolOutput,
} from './guardrails.mjs';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.venv',
  'venv',
  '__pycache__',
  '.next',
  '.nuxt',
  'coverage',
  '.cache',
]);

const DEFAULT_MAX_READ_LINES = DEFAULT_CONFIG.maxReadLines;
const DEFAULT_MAX_READ_BYTES = DEFAULT_CONFIG.maxReadBytes;
const DEFAULT_MAX_GREP_MATCHES = DEFAULT_CONFIG.maxGrepMatches;
const DEFAULT_MAX_LIST_ENTRIES = DEFAULT_CONFIG.maxListEntries;
const DEFAULT_GREP_TIMEOUT_MS = DEFAULT_CONFIG.grepTimeoutMs;
const DEFAULT_CMD_TIMEOUT_MS = DEFAULT_CONFIG.commandTimeoutMs;

function clampToolInt(value, fallback, { min, max }) {
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') {
    return fallback;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function resolveToolLimits(config = {}) {
  const commandTimeoutMs = clampToolInt(config?.commandTimeoutMs, DEFAULT_CMD_TIMEOUT_MS, CONFIG_LIMITS.commandTimeoutMs);
  return {
    maxReadLines: clampToolInt(config?.maxReadLines, DEFAULT_MAX_READ_LINES, CONFIG_LIMITS.maxReadLines),
    maxReadBytes: clampToolInt(config?.maxReadBytes, DEFAULT_MAX_READ_BYTES, CONFIG_LIMITS.maxReadBytes),
    maxGrepMatches: clampToolInt(config?.maxGrepMatches, DEFAULT_MAX_GREP_MATCHES, CONFIG_LIMITS.maxGrepMatches),
    maxListEntries: clampToolInt(config?.maxListEntries, DEFAULT_MAX_LIST_ENTRIES, CONFIG_LIMITS.maxListEntries),
    grepTimeoutMs: clampToolInt(config?.grepTimeoutMs, DEFAULT_GREP_TIMEOUT_MS, CONFIG_LIMITS.grepTimeoutMs),
    commandTimeoutMs,
    maxCommandTimeoutMs: Math.min(CONFIG_LIMITS.commandTimeoutMs.max, Math.max(120000, commandTimeoutMs)),
  };
}

let cachedHasRg = null;
function hasRipgrep() {
  if (cachedHasRg !== null) return cachedHasRg;
  try {
    execFileSync('rg', ['--version'], { stdio: 'ignore', windowsHide: true, timeout: 3000 });
    cachedHasRg = true;
  } catch {
    cachedHasRg = false;
  }
  return cachedHasRg;
}

export function buildWorkerToolDefinitions(config = {}) {
  const limits = resolveToolLimits(config);
  const maxReadKb = Math.round(limits.maxReadBytes / 1024);
  return [
    {
      type: 'function',
      function: {
        name: 'read_file',
        description: `Read a text file inside workspace_dir with line numbers. Max ${limits.maxReadLines} lines or ${maxReadKb}KB per call.`,
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Relative or workspace-contained file path.' },
            start_line: { type: 'integer', minimum: 1, description: '1-based start line (default 1).' },
            end_line: { type: 'integer', minimum: 1, description: '1-based end line inclusive (optional).' },
          },
          required: ['path'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'edit_file',
        description: 'Replace an exact unique string occurrence in an existing file inside workspace_dir.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'File path inside workspace_dir.' },
            target: { type: 'string', description: 'Exact existing text to replace. Must match exactly once.' },
            replacement: { type: 'string', description: 'Replacement text.' },
          },
          required: ['path', 'target', 'replacement'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'write_file',
        description: 'Create a new file or overwrite an existing file inside workspace_dir. Auto-creates parent directories.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Target file path inside workspace_dir.' },
            content: { type: 'string', description: 'Full file content.' },
          },
          required: ['path', 'content'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'list_dir',
        description: `List directory tree inside workspace_dir (up to ${limits.maxListEntries} entries), ignoring node_modules, .git, dist, build, .venv.`,
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Relative directory path (default ".").' },
            depth: { type: 'integer', minimum: 1, maximum: 5, description: 'Max recursion depth (default 2).' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'grep_search',
        description: `Search files in workspace_dir by keyword or regex. Returns up to ${limits.maxGrepMatches} matches with relative path and line numbers.`,
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search text or regex pattern.' },
            path: { type: 'string', description: 'Optional subdirectory or file to scope search (default ".").' },
            is_regex: { type: 'boolean', description: 'Treat query as regex (default false).' },
            case_sensitive: { type: 'boolean', description: 'Case-sensitive search (default false).' },
          },
          required: ['query'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'run_command',
        description: 'Execute a shell verification or inspection command inside workspace_dir (subject to guardrails).',
        parameters: {
          type: 'object',
          properties: {
            command: { type: 'string', description: 'Command string to run in workspace_dir.' },
            timeout_ms: {
              type: 'integer',
              minimum: 1000,
              maximum: limits.maxCommandTimeoutMs,
              description: `Timeout in ms (default ${limits.commandTimeoutMs}, max ${limits.maxCommandTimeoutMs}).`,
            },
          },
          required: ['command'],
        },
      },
    },
  ];
}

export const WORKER_TOOL_DEFINITIONS = buildWorkerToolDefinitions(DEFAULT_CONFIG);

function isBinaryBuffer(buf) {
  const len = Math.min(buf.length, 4096);
  for (let i = 0; i < len; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function findAllOccurrences(haystack, needle) {
  const positions = [];
  if (!needle) return positions;
  let pos = haystack.indexOf(needle);
  while (pos !== -1) {
    positions.push(pos);
    pos = haystack.indexOf(needle, pos + 1);
  }
  return positions;
}

function offsetToLineNumber(text, offset) {
  let line = 1;
  for (let i = 0; i < offset; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function execShellCommand(command, { cwd, timeoutMs, maxOutputChars }) {
  return new Promise((resolve) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      windowsHide: true,
      env: {
        ...process.env,
        FORCE_COLOR: '0',
        NO_COLOR: '1',
      },
    });

    const chunks = [];
    let totalLen = 0;
    const hardCaptureCap = Math.max(maxOutputChars * 4, 256 * 1024);
    let timedOut = false;

    const pushChunk = (data) => {
      const str = data.toString('utf8');
      if (totalLen < hardCaptureCap) {
        chunks.push(str);
        totalLen += str.length;
      } else {
        // Retain tail window even on giant streams
        chunks.push(str);
        while (chunks.length > 20 && totalLen > hardCaptureCap) {
          const removed = chunks.shift();
          totalLen -= removed.length;
        }
        totalLen += str.length;
      }
    };

    child.stdout?.on('data', pushChunk);
    child.stderr?.on('data', pushChunk);

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === 'win32' && child.pid) {
          execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
            stdio: 'ignore',
            windowsHide: true,
            timeout: 3000,
          });
        } else {
          child.kill('SIGKILL');
        }
      } catch {
        try {
          child.kill();
        } catch {
          // ignore
        }
      }
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        exit_code: -1,
        timed_out: timedOut,
        output: truncateToolOutput(`Command spawn error: ${err.message}`, maxOutputChars),
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      const raw = chunks.join('');
      const output = truncateToolOutput(
        timedOut ? `${raw}\n[Command timed out after ${timeoutMs}ms]` : raw,
        maxOutputChars
      );
      resolve({
        exit_code: timedOut ? 124 : (typeof code === 'number' ? code : -1),
        timed_out: timedOut,
        output,
      });
    });
  });
}

function grepWithNode(rootAbs, workspaceRoot, query, { isRegex, caseSensitive, maxMatches = DEFAULT_MAX_GREP_MATCHES }) {
  let matcher;
  if (isRegex) {
    matcher = new RegExp(query, caseSensitive ? '' : 'i');
  } else {
    const needle = caseSensitive ? query : query.toLowerCase();
    matcher = {
      test(line) {
        return (caseSensitive ? line : line.toLowerCase()).includes(needle);
      },
    };
  }

  const matches = [];
  const stack = [rootAbs];

  while (stack.length > 0 && matches.length < maxMatches) {
    const current = stack.pop();
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) continue;

    if (stat.isDirectory()) {
      const base = path.basename(current);
      if (current !== rootAbs && IGNORED_DIRS.has(base)) continue;
      let entries;
      try {
        entries = fs.readdirSync(current, { withFileTypes: true });
      } catch {
        continue;
      }
      for (let i = entries.length - 1; i >= 0; i--) {
        const ent = entries[i];
        if (ent.isDirectory() && IGNORED_DIRS.has(ent.name)) continue;
        stack.push(path.join(current, ent.name));
      }
      continue;
    }

    if (!stat.isFile() || stat.size > 2 * 1024 * 1024) continue;
    let buf;
    try {
      buf = fs.readFileSync(current);
    } catch {
      continue;
    }
    if (isBinaryBuffer(buf)) continue;

    const rel = path.relative(workspaceRoot, current).replace(/\\/g, '/');
    const lines = buf.toString('utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (matcher.test(lines[i])) {
        matches.push(`${rel}:${i + 1}: ${lines[i].slice(0, 300)}`);
        if (matches.length >= maxMatches) break;
      }
    }
  }

  return matches;
}

function grepWithRipgrep(targetAbs, workspaceRoot, query, { isRegex, caseSensitive, maxMatches = DEFAULT_MAX_GREP_MATCHES, timeoutMs = DEFAULT_GREP_TIMEOUT_MS }) {
  const perFileCap = Math.max(50, maxMatches);
  const args = [
    '--no-heading',
    '--line-number',
    '--color', 'never',
    '--max-count', String(perFileCap),
    '--glob', '!node_modules/**',
    '--glob', '!.git/**',
    '--glob', '!dist/**',
    '--glob', '!build/**',
    '--glob', '!.venv/**',
    '--glob', '!__pycache__',
    '--glob', '!__pycache__/**',
    '--glob', '!coverage/**',
  ];
  if (!isRegex) args.push('--fixed-strings');
  if (!caseSensitive) args.push('--ignore-case');
  args.push('--', query, targetAbs);

  try {
    const out = execFileSync('rg', args, {
      cwd: workspaceRoot,
      encoding: 'utf8',
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
    });
    const lines = out.split(/\r?\n/).filter(Boolean).slice(0, maxMatches);
    return lines.map((line) => {
      // Normalize paths to workspace-relative forward slashes
      const normWs = workspaceRoot.replace(/\\/g, '/');
      let cleaned = line.replace(/\\/g, '/');
      if (cleaned.toLowerCase().startsWith(normWs.toLowerCase() + '/')) {
        cleaned = cleaned.slice(normWs.length + 1);
      }
      return cleaned.slice(0, 360);
    });
  } catch (err) {
    // rg exits with status 1 when no matches are found
    if (err && err.status === 1) return [];
    throw err;
  }
}

export function createWorkerToolExecutor({
  workspaceDir,
  config,
  allowCommands = true,
  diffCollector,
  deadlineMs,
}) {
  const limits = resolveToolLimits(config);

  async function runReadFile(args) {
    const { absPath, relPath } = resolveSafePath(workspaceDir, args.path, { mustExist: true, allowRoot: false });
    const stat = fs.statSync(absPath);
    if (!stat.isFile()) {
      return { ok: false, text: `Error: "${relPath}" is not a regular file.` };
    }
    const buf = fs.readFileSync(absPath);
    if (isBinaryBuffer(buf)) {
      return { ok: false, text: `Error: "${relPath}" appears to be a binary file (${stat.size} bytes).` };
    }

    const lines = buf.toString('utf8').replace(/\r\n/g, '\n').split('\n');
    const totalLines = lines.length;
    const startLine = Math.max(1, Number(args.start_line) || 1);
    const requestedEnd = args.end_line ? Number(args.end_line) : startLine + limits.maxReadLines - 1;
    const endLine = Math.min(totalLines, Math.max(startLine, Math.min(requestedEnd, startLine + limits.maxReadLines - 1)));

    const outLines = [];
    let byteCount = 0;
    let actualEnd = startLine - 1;
    let hitByteLimit = false;

    for (let ln = startLine; ln <= endLine; ln++) {
      const formatted = `${ln}| ${lines[ln - 1]}`;
      const len = Buffer.byteLength(formatted + '\n', 'utf8');
      if (outLines.length > 0 && byteCount + len > limits.maxReadBytes) {
        hitByteLimit = true;
        break;
      }
      outLines.push(formatted);
      byteCount += len;
      actualEnd = ln;
    }

    const header = `File: ${relPath} (lines ${startLine}-${actualEnd} of ${totalLines}${hitByteLimit || actualEnd < totalLines ? ', more lines available' : ''})`;
    return { ok: true, text: `${header}\n${outLines.join('\n')}` };
  }

  async function runEditFile(args) {
    if (typeof args.target !== 'string' || args.target.length === 0) {
      return { ok: false, text: 'Error: "target" must be a non-empty string.' };
    }
    if (typeof args.replacement !== 'string') {
      return { ok: false, text: 'Error: "replacement" must be a string.' };
    }

    const { absPath, relPath } = resolveSafePath(workspaceDir, args.path, { mustExist: true, allowRoot: false });
    const raw = fs.readFileSync(absPath, 'utf8');
    let positions = findAllOccurrences(raw, args.target);
    let normalizedMode = false;
    const hadCrlf = raw.includes('\r\n');

    if (positions.length === 0 && hadCrlf) {
      const normRaw = raw.replace(/\r\n/g, '\n');
      const normTarget = args.target.replace(/\r\n/g, '\n');
      const normPositions = findAllOccurrences(normRaw, normTarget);
      if (normPositions.length > 0) {
        positions = normPositions;
        normalizedMode = true;
      }
    }

    if (positions.length === 0) {
      const lineCount = raw.split(/\r?\n/).length;
      return {
        ok: false,
        text: `Error: target not found in "${relPath}" (${lineCount} lines). Use read_file to inspect exact text and indentation before retrying.`,
      };
    }

    if (positions.length > 1) {
      const refText = normalizedMode ? raw.replace(/\r\n/g, '\n') : raw;
      const hitLines = positions.map((p) => offsetToLineNumber(refText, p));
      return {
        ok: false,
        text: `Error: target matched ${positions.length} times in "${relPath}" at lines [${hitLines.join(', ')}]. Include more surrounding context so target matches uniquely.`,
      };
    }

    diffCollector?.recordBeforeWrite(absPath);

    let updated;
    if (normalizedMode) {
      const normRaw = raw.replace(/\r\n/g, '\n');
      const normTarget = args.target.replace(/\r\n/g, '\n');
      const normReplacement = args.replacement.replace(/\r\n/g, '\n');
      const pos = positions[0];
      const nextNorm = normRaw.slice(0, pos) + normReplacement + normRaw.slice(pos + normTarget.length);
      updated = hadCrlf ? nextNorm.replace(/\n/g, '\r\n') : nextNorm;
    } else {
      const pos = positions[0];
      updated = raw.slice(0, pos) + args.replacement + raw.slice(pos + args.target.length);
    }

    fs.writeFileSync(absPath, updated, 'utf8');
    const hitLine = offsetToLineNumber(normalizedMode ? raw.replace(/\r\n/g, '\n') : raw, positions[0]);
    return { ok: true, text: `Successfully edited "${relPath}" at line ${hitLine}.` };
  }

  async function runWriteFile(args) {
    if (typeof args.content !== 'string') {
      return { ok: false, text: 'Error: "content" must be a string.' };
    }
    const { absPath, relPath } = resolveSafePath(workspaceDir, args.path, { mustExist: false, allowRoot: false });
    const existed = fs.existsSync(absPath);
    diffCollector?.recordBeforeWrite(absPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, args.content, 'utf8');
    const lineCount = args.content.split(/\r?\n/).length;
    return {
      ok: true,
      text: `Successfully ${existed ? 'overwrote' : 'created'} "${relPath}" (${lineCount} lines, ${Buffer.byteLength(args.content, 'utf8')} bytes).`,
    };
  }

  async function runListDir(args) {
    const { absPath, relPath, workspaceRoot } = resolveSafePath(workspaceDir, args.path || '.', { mustExist: true, allowRoot: true });
    const stat = fs.statSync(absPath);
    if (!stat.isDirectory()) {
      return { ok: false, text: `Error: "${relPath}" is not a directory.` };
    }
    const maxDepth = Math.max(1, Math.min(5, Number(args.depth) || 2));
    const lines = [];
    let truncated = false;

    function walk(dir, depth) {
      if (lines.length >= limits.maxListEntries) {
        truncated = true;
        return;
      }
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      for (const ent of entries) {
        if (lines.length >= limits.maxListEntries) {
          truncated = true;
          return;
        }
        if (ent.isDirectory() && IGNORED_DIRS.has(ent.name)) continue;
        const full = path.join(dir, ent.name);
        const rel = path.relative(workspaceRoot, full).replace(/\\/g, '/');
        const indent = '  '.repeat(depth - 1);
        if (ent.isDirectory()) {
          lines.push(`${indent}${rel}/`);
          if (depth < maxDepth && !ent.isSymbolicLink()) {
            walk(full, depth + 1);
          }
        } else {
          lines.push(`${indent}${rel}`);
        }
      }
    }

    walk(absPath, 1);
    const summary = truncated ? `\n... [truncated at ${limits.maxListEntries} entries]` : '';
    return {
      ok: true,
      text: lines.length > 0 ? `Directory "${relPath}" (depth=${maxDepth}):\n${lines.join('\n')}${summary}` : `Directory "${relPath}" is empty.`,
    };
  }

  async function runGrepSearch(args) {
    if (typeof args.query !== 'string' || !args.query) {
      return { ok: false, text: 'Error: "query" must be a non-empty string.' };
    }
    const { absPath, workspaceRoot } = resolveSafePath(workspaceDir, args.path || '.', { mustExist: true, allowRoot: true });
    const opts = {
      isRegex: Boolean(args.is_regex),
      caseSensitive: Boolean(args.case_sensitive),
      maxMatches: limits.maxGrepMatches,
      timeoutMs: limits.grepTimeoutMs,
    };

    let matches;
    if (hasRipgrep()) {
      try {
        matches = grepWithRipgrep(absPath, workspaceRoot, args.query, opts);
      } catch {
        matches = grepWithNode(absPath, workspaceRoot, args.query, opts);
      }
    } else {
      matches = grepWithNode(absPath, workspaceRoot, args.query, opts);
    }

    if (matches.length === 0) {
      return { ok: true, text: `No matches found for "${args.query}".` };
    }
    const capNote = matches.length >= limits.maxGrepMatches ? `\n... [capped at ${limits.maxGrepMatches} matches]` : '';
    return { ok: true, text: `Found ${matches.length} matches:\n${matches.join('\n')}${capNote}` };
  }

  async function runCommandTool(args) {
    const checked = assertCommandAllowed(args.command, config, { allowCommands });
    const { workspaceRoot } = resolveSafePath(workspaceDir, '.', { mustExist: true, allowRoot: true });
    const requestedTimeout = Math.max(1000, Math.min(limits.maxCommandTimeoutMs, Number(args.timeout_ms) || limits.commandTimeoutMs));
    const remainingMs = deadlineMs ? Math.max(1000, deadlineMs - Date.now()) : requestedTimeout;
    const effectiveTimeout = Math.min(requestedTimeout, remainingMs);

    const res = await execShellCommand(checked, {
      cwd: workspaceRoot,
      timeoutMs: effectiveTimeout,
      maxOutputChars: config.maxToolOutputChars,
    });

    const text = `Command: ${checked}\nExit code: ${res.exit_code}${res.timed_out ? ' (TIMED OUT)' : ''}\nOutput:\n${res.output || '(no output)'}`;
    return {
      ok: res.exit_code === 0,
      text,
      commandResult: {
        command: checked,
        exit_code: res.exit_code,
        timed_out: res.timed_out,
        output: res.output,
      },
    };
  }

  async function execute(toolName, rawArgs) {
    let args = rawArgs;
    if (typeof rawArgs === 'string') {
      try {
        args = rawArgs.trim() ? JSON.parse(rawArgs) : {};
      } catch (err) {
        return { ok: false, text: `Error: invalid JSON arguments for tool "${toolName}": ${err.message}` };
      }
    }
    if (!args || typeof args !== 'object') args = {};

    try {
      switch (toolName) {
        case 'read_file':
          return await runReadFile(args);
        case 'edit_file':
          return await runEditFile(args);
        case 'write_file':
          return await runWriteFile(args);
        case 'list_dir':
          return await runListDir(args);
        case 'grep_search':
          return await runGrepSearch(args);
        case 'run_command':
          return await runCommandTool(args);
        default:
          return { ok: false, text: `Error: unknown tool "${toolName}". Available tools: read_file, edit_file, write_file, list_dir, grep_search, run_command.` };
      }
    } catch (err) {
      return { ok: false, text: `Error executing ${toolName}: ${err.message}` };
    }
  }

  return {
    execute,
    runVerifyDirectly: (cmd) => runCommandTool({ command: cmd }),
  };
}
