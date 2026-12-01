import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { updateConfig } from '../plugin/server/config.mjs';
import { dispatchToolCall } from '../plugin/server/index.mjs';

const LIVE_URL = process.env.AGY_LOCAL_WORKER_E2E_URL || 'http://127.0.0.1:3425/v1';
const LIVE_MODEL = process.env.AGY_LOCAL_WORKER_E2E_MODEL || 'workbuddy/deepseek-v4.1-flash';

async function isGatewayUp() {
  try {
    const res = await fetch(`${LIVE_URL.replace(/\/+$/, '')}/models`, {
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

describe('E2E live gateway (127.0.0.1:3425 workbuddy/deepseek-v4.1-flash)', () => {
  let tmpDir;
  let workspaceDir;
  let cfgPath;
  let gatewayOnline = false;

  before(async () => {
    gatewayOnline = await isGatewayUp();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lw-e2e-'));
    workspaceDir = path.join(tmpDir, 'project');
    cfgPath = path.join(tmpDir, 'config.json');
    fs.mkdirSync(path.join(workspaceDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(workspaceDir, 'test'), { recursive: true });

    fs.writeFileSync(
      path.join(workspaceDir, 'src', 'math.mjs'),
      'export function add(a, b) {\n  return a + b;\n}\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(workspaceDir, 'sample.log'),
      'INFO boot ok\nINFO loading config\nERROR ECONNREFUSED 10.0.0.8:5432 database unreachable\nINFO shutdown\n',
      'utf8'
    );

    updateConfig(
      {
        baseUrl: LIVE_URL,
        defaultModel: LIVE_MODEL,
        defaultReasoningEffort: 'low',
        defaultMaxSteps: 12,
      },
      cfgPath
    );
  });

  after(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('lists live models from configured gateway URL', async (t) => {
    if (!gatewayOnline) {
      t.skip(`Gateway ${LIVE_URL} is offline`);
      return;
    }
    const res = await dispatchToolCall('list_local_models', {}, { configPath: cfgPath });
    assert.equal(res.base_url, LIVE_URL);
    assert.ok(res.total >= 1, 'Expected at least 1 model from gateway');
    assert.ok(
      res.models.some((m) => m.id === LIVE_MODEL),
      `Expected ${LIVE_MODEL} in live models: ${res.models.map((m) => m.id).join(', ')}`
    );
  });

  it('reads disk file directly inside local_model_ask without passing file body from caller', async (t) => {
    if (!gatewayOnline) {
      t.skip(`Gateway ${LIVE_URL} is offline`);
      return;
    }
    const res = await dispatchToolCall(
      'local_model_ask',
      {
        workspace_dir: workspaceDir,
        file_paths: ['sample.log'],
        prompt: 'Extract the exact error code and host:port from the log in one short sentence.',
        reasoning_effort: 'none',
      },
      { configPath: cfgPath }
    );
    assert.equal(res.files_loaded.length, 1);
    assert.ok(res.answer.includes('ECONNREFUSED') || res.answer.includes('5432'), `Unexpected answer: ${res.answer}`);
    assert.ok(res.metrics.prompt_tokens > 0);
  });

  it('delegates a real coding + unit-test task, verifies pass, and returns structured diff & token stats', async (t) => {
    if (!gatewayOnline) {
      t.skip(`Gateway ${LIVE_URL} is offline`);
      return;
    }

    const result = await dispatchToolCall(
      'delegate_coding_task',
      {
        workspace_dir: workspaceDir,
        task: [
          'In src/math.mjs, keep existing export add(a, b) unchanged and add a new exported function clamp(value, min, max):',
          '- Throws RangeError if min > max.',
          '- Returns min if value < min, max if value > max, otherwise value.',
          'Then create test/math.test.mjs using node:test and node:assert/strict testing add() and clamp() (normal range, below min, above max, and min > max RangeError).',
          'Run the verify_cmd to confirm all tests pass.',
        ].join('\n'),
        target_files: ['src/math.mjs', 'test/math.test.mjs'],
        constraints: [
          'Do not modify existing add(a, b) behavior.',
          'Use pure ESM (.mjs) with zero external dependencies.',
        ],
        verify_cmd: 'node --test test/math.test.mjs',
        model: LIVE_MODEL,
        reasoning_effort: 'low',
        max_steps: 12,
      },
      { configPath: cfgPath }
    );

    assert.equal(result.status, 'completed', `Unexpected result: ${JSON.stringify(result, null, 2)}`);
    assert.equal(result.verification.ran, true);
    assert.equal(result.verification.exit_code, 0);
    assert.ok(result.files_changed.length >= 2, `Expected >=2 changed files, got ${JSON.stringify(result.files_changed)}`);
    assert.ok(result.diff.includes('clamp'), 'Expected diff to include clamp implementation');
    assert.ok(result.metrics.steps_used >= 2);
    assert.ok(result.metrics.prompt_tokens > 0);
    assert.ok(result.metrics.completion_tokens > 0);

    // Independently run the test suite produced by the local model
    const testOut = execFileSync(process.execPath, ['--test', 'test/math.test.mjs'], {
      cwd: workspaceDir,
      encoding: 'utf8',
      windowsHide: true,
    });
    assert.ok(testOut.includes('pass') || !testOut.includes('fail'));
  });
});
