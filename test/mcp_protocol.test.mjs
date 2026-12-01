import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = path.resolve(__dirname, '..', 'plugin', 'server', 'index.mjs');

function runMcpSession(requests, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_PATH], {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });

    for (const req of requests) {
      child.stdin.write(typeof req === 'string' ? req : JSON.stringify(req) + '\n');
    }
    child.stdin.end();
  });
}

describe('MCP Stdio JSON-RPC 2.0 protocol', () => {
  let tmpDir;
  let cfgPath;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lw-mcp-'));
    cfgPath = path.join(tmpDir, 'config.json');
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('completes initialize, notifications/initialized, ping, and tools/list with zero stdout pollution', async () => {
    const { code, stdout } = await runMcpSession(
      [
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'test-client', version: '1.0.0' },
          },
        },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 2, method: 'ping', params: {} },
        { jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} },
      ],
      { AGY_LOCAL_WORKER_CONFIG: cfgPath }
    );

    assert.equal(code, 0);
    const lines = stdout.split(/\r?\n/).filter(Boolean);
    assert.equal(lines.length, 3, `Expected exactly 3 JSON-RPC lines on stdout, got: ${stdout}`);

    const responses = lines.map((l) => JSON.parse(l));
    const byId = new Map(responses.map((r) => [r.id, r]));

    assert.equal(byId.get(1).result.protocolVersion, '2025-03-26');
    assert.equal(byId.get(1).result.serverInfo.name, 'agy-local-worker');
    assert.deepEqual(byId.get(1).result.capabilities, { tools: {} });
    assert.deepEqual(byId.get(2).result, {});

    const toolNames = byId.get(3).result.tools.map((t) => t.name).sort();
    assert.deepEqual(toolNames, [
      'configure_local_worker',
      'delegate_batch_tasks',
      'delegate_coding_task',
      'list_local_models',
      'local_model_ask',
    ]);
  });

  it('returns structured isError responses for invalid args and unknown tools without crashing', async () => {
    const { code, stdout } = await runMcpSession(
      [
        {
          jsonrpc: '2.0',
          id: 10,
          method: 'tools/call',
          params: { name: 'delegate_coding_task', arguments: { task: '', workspace_dir: '' } },
        },
        {
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: { name: 'non_existent_tool', arguments: {} },
        },
        {
          jsonrpc: '2.0',
          id: 12,
          method: 'configure_local_worker',
        },
        {
          jsonrpc: '2.0',
          id: 13,
          method: 'tools/call',
          params: {
            name: 'configure_local_worker',
            arguments: {
              action: 'update',
              base_url: '127.0.0.1:11434',
              default_model: 'qwen3:8b',
              role_models: { ask: 'deepseek-r1:14b' },
              verify_connectivity: false,
            },
          },
        },
        {
          jsonrpc: '2.0',
          id: 14,
          method: 'tools/call',
          params: { name: 'configure_local_worker', arguments: { action: 'get' } },
        },
      ],
      { AGY_LOCAL_WORKER_CONFIG: cfgPath }
    );

    assert.equal(code, 0);
    const lines = stdout.split(/\r?\n/).filter(Boolean);
    assert.equal(lines.length, 5);
    const byId = new Map(lines.map((l) => {
      const parsed = JSON.parse(l);
      return [parsed.id, parsed];
    }));

    assert.equal(byId.get(10).result.isError, true);
    assert.equal(byId.get(11).result.isError, true);
    assert.equal(byId.get(12).error.code, -32601);

    const updatedPayload = JSON.parse(byId.get(13).result.content[0].text);
    assert.equal(byId.get(13).result.isError, false);
    assert.equal(updatedPayload.config.baseUrl, 'http://127.0.0.1:11434/v1');
    assert.equal(updatedPayload.config.defaultModel, 'qwen3:8b');
    assert.equal(updatedPayload.config.roleModels.ask, 'deepseek-r1:14b');

    const fetchedPayload = JSON.parse(byId.get(14).result.content[0].text);
    assert.equal(fetchedPayload.config.baseUrl, 'http://127.0.0.1:11434/v1');
    assert.equal(fetchedPayload.config.defaultModel, 'qwen3:8b');
  });

  it('keeps stdout strictly notification-free when _meta.progressToken is absent and accepts progressToken cleanly', async () => {
    const { code, stdout } = await runMcpSession(
      [
        {
          jsonrpc: '2.0',
          id: 21,
          method: 'tools/call',
          params: { name: 'configure_local_worker', arguments: { action: 'get' } },
        },
        {
          jsonrpc: '2.0',
          id: 22,
          method: 'tools/call',
          params: {
            name: 'configure_local_worker',
            arguments: { action: 'get' },
            _meta: { progressToken: 'tok-22' },
          },
        },
      ],
      { AGY_LOCAL_WORKER_CONFIG: cfgPath }
    );

    assert.equal(code, 0);
    const lines = stdout.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    assert.equal(lines.length, 2);
    assert.equal(lines[0].id, 21);
    assert.equal(lines[0].result.isError, false);
    assert.equal(lines[1].id, 22);
    assert.equal(lines[1].result.isError, false);
  });
});
