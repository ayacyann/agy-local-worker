import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createDiffCollector } from '../plugin/server/diff_collector.mjs';

function git(args, cwd) {
  execFileSync('git', args, { cwd, stdio: 'pipe', windowsHide: true });
}

describe('diff_collector', () => {
  let rootTemp;

  before(() => {
    rootTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-lw-diff-'));
  });

  after(() => {
    fs.rmSync(rootTemp, { recursive: true, force: true });
  });

  it('isolates only worker edits in a Git repo and ignores pre-existing dirty/untracked files', () => {
    const repo = path.join(rootTemp, 'git-repo');
    fs.mkdirSync(repo, { recursive: true });
    git(['init'], repo);
    git(['config', 'user.email', 'test@example.com'], repo);
    git(['config', 'user.name', 'Test User'], repo);

    fs.writeFileSync(path.join(repo, 'unrelated.txt'), 'original line\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'target.js'), 'export function add(a, b) {\n  return a + b;\n}\n', 'utf8');
    git(['add', '.'], repo);
    git(['commit', '-m', 'init'], repo);

    // Pre-existing user dirty edits and untracked file
    fs.writeFileSync(path.join(repo, 'unrelated.txt'), 'user uncommitted change\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'user-scratch.txt'), 'do not include me\n', 'utf8');

    const collector = createDiffCollector(repo, { maxReturnedDiffChars: 12000, taskId: 'git-test' });
    const base = collector.captureBaseline();
    assert.equal(base.isGitRepo, true);

    // Worker modifies target.js and creates created.js
    const targetPath = path.join(repo, 'target.js');
    collector.recordBeforeWrite(targetPath);
    fs.writeFileSync(targetPath, 'export function add(a, b) {\n  return Number(a) + Number(b);\n}\n', 'utf8');

    const createdPath = path.join(repo, 'created.js');
    collector.recordBeforeWrite(createdPath);
    fs.writeFileSync(createdPath, 'export const PI = 3.14;\n', 'utf8');

    const report = collector.collect();
    assert.equal(report.is_git, true);
    const paths = report.files_changed.map((f) => f.path).sort();
    assert.deepEqual(paths, ['created.js', 'target.js']);
    assert.ok(!report.diff.includes('unrelated.txt'));
    assert.ok(!report.diff.includes('user-scratch.txt'));
    assert.ok(report.diff.includes('Number(a) + Number(b)'));
    assert.ok(report.diff.includes('export const PI = 3.14;'));
    assert.equal(report.full_diff_path, undefined);
  });

  it('generates standard unified diff in a non-Git directory', () => {
    const dir = path.join(rootTemp, 'non-git');
    fs.mkdirSync(dir, { recursive: true });
    const fileA = path.join(dir, 'calc.mjs');
    fs.writeFileSync(fileA, 'line1\nline2\nline3\nline4\nline5\n', 'utf8');

    const collector = createDiffCollector(dir, { maxReturnedDiffChars: 12000, taskId: 'nongit-test' });
    const base = collector.captureBaseline();
    assert.equal(base.isGitRepo, false);

    collector.recordBeforeWrite(fileA);
    fs.writeFileSync(fileA, 'line1\nline2\nline3_modified\nline4\nline5\nline6_added\n', 'utf8');

    const report = collector.collect();
    assert.equal(report.is_git, false);
    assert.equal(report.files_changed.length, 1);
    assert.equal(report.files_changed[0].path, 'calc.mjs');
    assert.equal(report.files_changed[0].change, 'modified');
    assert.equal(report.files_changed[0].added, 2);
    assert.equal(report.files_changed[0].deleted, 1);
    assert.ok(report.diff.includes('@@ '));
    assert.ok(report.diff.includes('-line3'));
    assert.ok(report.diff.includes('+line3_modified'));
    assert.ok(report.diff.includes('+line6_added'));
  });

  it('truncates diffs exceeding 12KB and writes full diff to temp file', () => {
    const dir = path.join(rootTemp, 'big-diff');
    fs.mkdirSync(dir, { recursive: true });
    const bigFile = path.join(dir, 'large.txt');

    const collector = createDiffCollector(dir, { maxReturnedDiffChars: 12000, taskId: 'big-diff-test' });
    collector.captureBaseline();
    collector.recordBeforeWrite(bigFile);

    const lines = [];
    for (let i = 1; i <= 500; i++) {
      lines.push(`line_${i}_${'A'.repeat(40)}`);
    }
    fs.writeFileSync(bigFile, lines.join('\n') + '\n', 'utf8');

    const report = collector.collect();
    assert.ok(report.full_diff_path, 'Expected full_diff_path when diff > 12000 chars');
    assert.ok(fs.existsSync(report.full_diff_path), 'Expected temp diff file to exist');
    assert.ok(report.diff.length <= 12000);
    assert.ok(report.diff.includes('large.txt'));

    const fullOnDisk = fs.readFileSync(report.full_diff_path, 'utf8');
    assert.ok(fullOnDisk.length > 20000);
    assert.ok(fullOnDisk.includes('line_500_'));

    // Cleanup temp diff file
    fs.unlinkSync(report.full_diff_path);
  });
});
