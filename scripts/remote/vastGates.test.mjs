import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOX_SCRIPT, exitFromLog, finalLines, knownCommits, parseArgs, parseTarget, runId, splitSteps, sshArgs } from './vast-gates.mjs';

test('args: own flags before --, gates args after', () => {
  const opts = parseArgs(['--worktree', 'C:/dev/so-x', '--target', 'root@h:22', '--', '--no-storybook', '--jobs=3']);
  assert.equal(opts.worktree, 'C:/dev/so-x');
  assert.equal(opts.target, 'root@h:22');
  assert.deepEqual(opts.gates, ['--no-storybook', '--jobs=3']);
  assert.equal(parseArgs(['--attach', 'abc']).attach, 'abc');
  assert.deepEqual(parseArgs(['--', '--attach', 'x']).attach, undefined);
});

test('target: user@host:port only', () => {
  assert.deepEqual(parseTarget('root@ssh5.vast.ai:27628\n'), { user: 'root', host: 'ssh5.vast.ai', port: 27628 });
  assert.equal(parseTarget('ssh5.vast.ai:27628'), null);
  assert.equal(parseTarget(undefined), null);
});

test('ssh: key, port, batch mode, one remote command', () => {
  const args = sshArgs({ user: 'root', host: 'h', port: 2222 }, 'k', 'bash x');
  assert.deepEqual(args.slice(0, 4), ['-i', 'k', '-p', '2222']);
  assert.ok(args.includes('BatchMode=yes'));
  assert.deepEqual(args.slice(-2), ['root@h', 'bash x']);
});

test('negatives: box tips this checkout also holds, deduped', () => {
  const a = 'a'.repeat(40);
  const b = 'b'.repeat(40);
  assert.deepEqual(knownCommits(`${a}\n${b}\n${a}\nHAVE-SNAPSHOT\n`, (sha) => sha === a), [a]);
});

test('log: exit marker and the final gates block', () => {
  const log = 'x\ngates: RED at test (exit 1) after 5s\n  FAIL test (5s, started at 0s)\nSO_VAST_GATES_EXIT=1\n';
  assert.equal(exitFromLog(log), 1);
  assert.equal(exitFromLog('gates: all green\n'), null);
  assert.deepEqual(finalLines(log), ['gates: RED at test (exit 1) after 5s', '  FAIL test (5s, started at 0s)']);
});

test('run id: sortable stamp plus a suffix, safe in a path and a ref', () => {
  assert.match(runId(new Date('2026-11-28T16:00:01.500Z'), 0.123456), /^20261128T160001-[0-9a-z]+$/);
});

test('box script: LF only (bash on the box)', () => {
  assert.equal(readFileSync(BOX_SCRIPT, 'utf8').includes('\r'), false);
});

test('split: test:debug with its build and test:plugin run here, the box skips them', () => {
  assert.deepEqual(splitSteps(['--jobs=4']), { local: ['build', 'test:debug', 'test:plugin'], remote: ['--jobs=4', '--skip=test:debug,test:plugin'] });
  assert.deepEqual(splitSteps(['--skip=test:debug']), { local: ['test:plugin'], remote: ['--skip=test:debug', '--skip=test:plugin'] });
  assert.deepEqual(splitSteps(['--skip=test:debug,test:plugin']), { local: [], remote: ['--skip=test:debug,test:plugin'] });
  assert.deepEqual(splitSteps([], true), { local: [], remote: [] });
});
