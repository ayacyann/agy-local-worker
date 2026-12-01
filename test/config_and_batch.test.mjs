import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  DEFAULT_CONFIG,
  clearConfigCache,
  loadConfig,
  normalizeBaseUrl,
  resolveModelForRole,
  updateConfig,
} from '../plugin/server/config.mjs';
import { clearReasoningStyleCache, chatCompletion } from '../plugin/server/llm_client.mjs';
import { runCodingTask } from '../plugin/server/agent_loop.mjs';
import { planBatchExecution, runBatchTasks } from '../plugin/server/batch_runner.mjs';
import { dispatchToolCall } from '../plugin/server/index.mjs';
import { createPanelController, startStandaloneServer } from '../plugin/sidecars/local_worker_ui/server.mjs';

function createMockGateway(handler) {
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw.trim() ? JSON.parse(raw) : null;
    try {
      await handler(req, res, body);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: err.message } }));
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}/v1`,
        rawHostPort: `127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

describe('configurable URL/model selection, reasoning adaptation, batch conflicts & circuit breakers', () => {
  let tmpDir;
  let cfgPath;
  let workspaceDir;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lw-int-'));
    cfgPath = path.join(tmpDir, 'config.json');
    workspaceDir = path.join(tmpDir, 'ws');
    fs.mkdirSync(workspaceDir, { recursive: true });
    fs.writeFileSync(path.join(workspaceDir, 'a.txt'), 'A\n', 'utf8');
    fs.writeFileSync(path.join(workspaceDir, 'b.txt'), 'B\n', 'utf8');
    fs.writeFileSync(path.join(workspaceDir, 'c.txt'), 'C\n', 'utf8');
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('normalizes flexible URL/port formats and hot-reloads config changes', () => {
    assert.equal(normalizeBaseUrl('127.0.0.1:3425'), 'http://127.0.0.1:3425/v1');
    assert.equal(normalizeBaseUrl('http://127.0.0.1:11434/'), 'http://127.0.0.1:11434/v1');
    assert.equal(normalizeBaseUrl('https://my.proxy:8443/openai/v1/'), 'https://my.proxy:8443/openai/v1');

    updateConfig(
      {
        baseUrl: 'http://127.0.0.1:9001',
        defaultModel: 'local/alpha',
        roleModels: { coding: 'local/coder', ask: 'local/reader' },
      },
      cfgPath
    );
    const cfg1 = loadConfig(cfgPath);
    assert.equal(cfg1.baseUrl, 'http://127.0.0.1:9001/v1');
    assert.equal(resolveModelForRole(cfg1, { role: 'coding' }), 'local/coder');
    assert.equal(resolveModelForRole(cfg1, { role: 'batch' }), 'local/alpha');
    assert.equal(resolveModelForRole(cfg1, { role: 'ask' }), 'local/reader');
    assert.equal(resolveModelForRole(cfg1, { model: 'override/x', role: 'coding' }), 'override/x');
  });

  it('pulls multiple models from a configurable URL and switches active worker via MCP tool & sidecar panel', async () => {
    const gw = await createMockGateway((req, res) => {
      if (req.method === 'GET' && req.url === '/v1/models') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: [
              { id: 'mock/fast-flash', display_name: 'Fast Flash', context_window: 1000000, tool_call: true, reasoning_levels: ['none', 'low'] },
              { id: 'mock/deep-coder', display_name: 'Deep Coder', context_window: 256000, tool_call: true, reasoning_levels: ['low', 'high'] },
              { id: 'mock/text-only', display_name: 'Text Only', context_window: 128000, tool_call: false },
            ],
          })
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    try {
      // 1. Discover models from an arbitrary host:port
      const listed = await dispatchToolCall(
        'list_local_models',
        { base_url: gw.rawHostPort, only_tool_capable: true },
        { configPath: cfgPath }
      );
      assert.equal(listed.base_url, gw.baseUrl);
      assert.equal(listed.total, 2);
      assert.deepEqual(listed.models.map((m) => m.id), ['mock/fast-flash', 'mock/deep-coder']);

      // 2. Configure URL + choose pulled model as active subagent via MCP tool
      const configured = await dispatchToolCall(
        'configure_local_worker',
        {
          action: 'save_endpoint',
          endpoint_id: 'mock-gw',
          endpoint_name: 'Mock Local Gateway',
          base_url: gw.rawHostPort,
          default_model: 'mock/deep-coder',
          verify_connectivity: true,
        },
        { configPath: cfgPath }
      );
      assert.equal(configured.connectivity.ok, true);
      assert.equal(configured.connectivity.default_model_available, true);
      assert.equal(configured.config.defaultModel, 'mock/deep-coder');

      // 3. Verify Sidecar panel API works against the same config & gateway
      const controller = createPanelController({ configPath: cfgPath });
      const uiServer = await startStandaloneServer({ port: 0, controller });
      try {
        const uiPort = uiServer.address().port;
        const htmlRes = await fetch(`http://127.0.0.1:${uiPort}/`);
        assert.equal(htmlRes.status, 200);
        const html = await htmlRes.text();
        assert.ok(html.includes('Local Model Worker'));

        const modelsRes = await fetch(`http://127.0.0.1:${uiPort}/api/models`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const modelsJson = await modelsRes.json();
        assert.equal(modelsJson.models.length, 3);

        const updRes = await fetch(`http://127.0.0.1:${uiPort}/api/config/update`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ defaultModel: 'mock/fast-flash' }),
        });
        const updJson = await updRes.json();
        assert.equal(updJson.config.defaultModel, 'mock/fast-flash');
      } finally {
        await new Promise((r) => uiServer.close(() => r()));
      }
    } finally {
      await gw.close();
    }
  });

  it('auto-downgrades reasoningParamStyle from reasoning_effort to nested reasoning and caches it', async () => {
    clearReasoningStyleCache();
    const seenBodies = [];
    const gw = await createMockGateway((req, res, body) => {
      seenBodies.push(body);
      if ('reasoning_effort' in body) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Unknown parameter: reasoning_effort' } }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: body.model,
          choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'OK' } }],
          usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
        })
      );
    });

    try {
      const r1 = await chatCompletion({
        baseUrl: gw.baseUrl,
        model: 'test/nested-only',
        messages: [{ role: 'user', content: 'hi' }],
        reasoningEffort: 'low',
        reasoningParamStyle: 'auto',
      });
      assert.equal(r1.message.content, 'OK');
      assert.equal(seenBodies.length, 2);
      assert.equal(seenBodies[0].reasoning_effort, 'low');
      assert.deepEqual(seenBodies[1].reasoning, { effort: 'low' });

      // Second call uses cached nested style directly (1 request only)
      await chatCompletion({
        baseUrl: gw.baseUrl,
        model: 'test/nested-only',
        messages: [{ role: 'user', content: 'hi again' }],
        reasoningEffort: 'high',
        reasoningParamStyle: 'auto',
      });
      assert.equal(seenBodies.length, 3);
      assert.deepEqual(seenBodies[2].reasoning, { effort: 'high' });
    } finally {
      await gw.close();
    }
  });

  it('downgrades conflicting batch target_files to serial while keeping independent tasks parallel', async () => {
    const plan = planBatchExecution(workspaceDir, [
      { id: 't1', task: 'edit a', target_files: ['a.txt'] },
      { id: 't2', task: 'also edit a', target_files: ['./a.txt'] },
      { id: 't3', task: 'edit b', target_files: ['b.txt'] },
    ]);
    assert.equal(plan.conflictDowngrades.length, 1);
    assert.deepEqual(plan.conflictDowngrades[0].task_ids, ['t1', 't2']);

    let activeOnA = 0;
    let maxOverlapOnA = 0;
    const gw = await createMockGateway(async (req, res, body) => {
      const userPrompt = body.messages[1]?.content || '';
      const isA = userPrompt.includes('a.txt');
      if (isA) {
        activeOnA++;
        maxOverlapOnA = Math.max(maxOverlapOnA, activeOnA);
      }
      await new Promise((r) => setTimeout(r, 80));
      if (isA) activeOnA--;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: body.model,
          choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '完成' } }],
          usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 },
        })
      );
    });

    try {
      clearConfigCache(cfgPath);
      const cfg = updateConfig({ baseUrl: gw.baseUrl, defaultModel: 'mock/batch' }, cfgPath);
      const batch = await runBatchTasks({
        workspaceDir,
        tasks: [
          { id: 't1', task: 'task 1 on a.txt', target_files: ['a.txt'] },
          { id: 't2', task: 'task 2 on a.txt', target_files: ['a.txt'] },
          { id: 't3', task: 'task 3 on b.txt', target_files: ['b.txt'] },
        ],
        maxConcurrency: 3,
        config: cfg,
        configPath: cfgPath,
      });

      assert.equal(batch.status, 'completed');
      assert.equal(batch.conflict_downgrades.length, 1);
      assert.equal(maxOverlapOnA, 1, 'Conflicting tasks on a.txt must never execute concurrently');
    } finally {
      await gw.close();
    }
  });

  it('trips verify-failure and duplicate-tool-call circuit breakers cleanly', async () => {
    let verifyCallNum = 0;
    const gwVerify = await createMockGateway((req, res, body) => {
      verifyCallNum++;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: body.model,
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: `call_v_${verifyCallNum}`,
                    type: 'function',
                    function: {
                      name: 'run_command',
                      arguments: JSON.stringify({ command: 'node -e "process.exit(1)"' }),
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
        })
      );
    });

    let dupCallNum = 0;
    const gwDup = await createMockGateway((req, res, body) => {
      dupCallNum++;
      const hasTools = Array.isArray(body.tools) && body.tools.length > 0;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (!hasTools) {
        res.end(
          JSON.stringify({
            model: body.model,
            choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '卡住，已退出。' } }],
            usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
          })
        );
        return;
      }
      res.end(
        JSON.stringify({
          model: body.model,
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: `call_dup_${dupCallNum}`,
                    type: 'function',
                    function: {
                      name: 'read_file',
                      arguments: JSON.stringify({ path: 'a.txt' }),
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
        })
      );
    });

    try {
      const cfg1 = updateConfig({ baseUrl: gwVerify.baseUrl, defaultModel: 'mock/v', maxConsecutiveVerifyFailures: 2 }, cfgPath);
      const resVerify = await runCodingTask({
        task: 'Run failing verify',
        workspaceDir,
        verifyCmd: 'node -e "process.exit(1)"',
        config: cfg1,
        configPath: cfgPath,
      });
      assert.equal(resVerify.status, 'verify_failed');
      assert.equal(resVerify.verification.ran, true);
      assert.equal(resVerify.verification.exit_code, 1);
      assert.equal(verifyCallNum, 2);

      const cfg2 = updateConfig({ baseUrl: gwDup.baseUrl, defaultModel: 'mock/dup' }, cfgPath);
      const resDup = await runCodingTask({
        task: 'Read a.txt forever',
        workspaceDir,
        config: cfg2,
        configPath: cfgPath,
      });
      assert.equal(resDup.status, 'blocked');
      assert.ok(resDup.blockers.some((b) => b.includes('3 consecutive rounds')));
    } finally {
      await gwVerify.close();
      await gwDup.close();
    }
  });

  it('defaults reasoning effort to "low" and inherits configured defaultReasoningEffort when omitted', async () => {
    // (a) default config values + fresh loadConfig on a non-existent path
    assert.equal(DEFAULT_CONFIG.defaultReasoningEffort, 'low');
    assert.equal(DEFAULT_CONFIG.defaultMaxSteps, 40);
    assert.equal(DEFAULT_CONFIG.maxStepsHardLimit, 100);
    assert.equal(DEFAULT_CONFIG.requestTimeoutMs, 180000);
    assert.equal(DEFAULT_CONFIG.taskTimeoutMs, 600000);
    const reasoningCfgPath = path.join(tmpDir, 'reasoning-default-config.json');
    assert.equal(fs.existsSync(reasoningCfgPath), false);
    clearConfigCache(reasoningCfgPath);
    const freshCfg = loadConfig(reasoningCfgPath);
    assert.equal(freshCfg.defaultReasoningEffort, 'low');
    assert.equal(freshCfg.defaultMaxSteps, 40);
    assert.equal(freshCfg.maxStepsHardLimit, 100);

    const seenBodies = [];
    const gw = await createMockGateway((req, res, body) => {
      seenBodies.push(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: body.model,
          choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'OK' } }],
          usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
        })
      );
    });

    try {
      updateConfig({ baseUrl: gw.baseUrl, defaultModel: 'mock/reasoning' }, reasoningCfgPath);

      // (b) omitted reasoning_effort inherits config default ("low")
      const askRes = await dispatchToolCall('local_model_ask', { prompt: 'ping' }, { configPath: reasoningCfgPath });
      assert.equal(askRes.answer, 'OK');
      assert.equal(seenBodies.at(-1).reasoning_effort, 'low');

      const delegateRes = await dispatchToolCall(
        'delegate_coding_task',
        { task: 'do nothing', workspace_dir: workspaceDir, target_files: ['a.txt'] },
        { configPath: reasoningCfgPath }
      );
      assert.equal(delegateRes.status, 'completed');
      assert.equal(seenBodies.at(-1).reasoning_effort, 'low');

      // Backward compatibility: an explicit reasoning_effort is still honored
      await dispatchToolCall(
        'local_model_ask',
        { prompt: 'ping with override', reasoning_effort: 'high' },
        { configPath: reasoningCfgPath }
      );
      assert.equal(seenBodies.at(-1).reasoning_effort, 'high');

      // (c) configure_local_worker hot-reloads the inherited default
      const configured = await dispatchToolCall(
        'configure_local_worker',
        { default_reasoning_effort: 'high', verify_connectivity: false },
        { configPath: reasoningCfgPath }
      );
      assert.equal(configured.config.defaultReasoningEffort, 'high');

      const askHigh = await dispatchToolCall('local_model_ask', { prompt: 'ping again' }, { configPath: reasoningCfgPath });
      assert.equal(askHigh.answer, 'OK');
      assert.equal(seenBodies.at(-1).reasoning_effort, 'high');

      const delegateHigh = await dispatchToolCall(
        'delegate_coding_task',
        { task: 'do nothing again', workspace_dir: workspaceDir, target_files: ['a.txt'] },
        { configPath: reasoningCfgPath }
      );
      assert.equal(delegateHigh.status, 'completed');
      assert.equal(seenBodies.at(-1).reasoning_effort, 'high');
    } finally {
      await gw.close();
    }
  });

  it('auto-bumps maxStepsHardLimit when default_max_steps exceeds older cap and supports tuning timeouts up to extended bounds', async () => {
    const tuningCfgPath = path.join(tmpDir, 'tuning-steps-config.json');
    updateConfig(
      {
        defaultMaxSteps: 20,
        maxStepsHardLimit: 40,
      },
      tuningCfgPath
    );

    const raised = await dispatchToolCall(
      'configure_local_worker',
      { default_max_steps: 60, verify_connectivity: false },
      { configPath: tuningCfgPath }
    );
    assert.equal(raised.config.defaultMaxSteps, 60);
    assert.equal(raised.config.maxStepsHardLimit, 60);

    const extended = await dispatchToolCall(
      'configure_local_worker',
      {
        max_steps_hard_limit: 150,
        default_max_steps: 80,
        request_timeout_ms: 240000,
        task_timeout_ms: 900000,
        verify_connectivity: false,
      },
      { configPath: tuningCfgPath }
    );
    assert.equal(extended.config.maxStepsHardLimit, 150);
    assert.equal(extended.config.defaultMaxSteps, 80);
    assert.equal(extended.config.requestTimeoutMs, 240000);
    assert.equal(extended.config.taskTimeoutMs, 900000);

    const clamped = await dispatchToolCall(
      'configure_local_worker',
      { max_steps_hard_limit: 999, default_max_steps: 999, verify_connectivity: false },
      { configPath: tuningCfgPath }
    );
    assert.equal(clamped.config.maxStepsHardLimit, 200);
    assert.equal(clamped.config.defaultMaxSteps, 200);
  });
});
