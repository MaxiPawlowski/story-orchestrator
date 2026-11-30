import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalModel, claudeRaterArgv, claudeResult, refuseClaudeModel } from './claudeRater.mts';

test('claude rater argv: print mode, no tools, no MCP, no settings, no session, the system file, the model', () => {
  const argv = claudeRaterArgv('claude-opus-5-5', 'sys.txt');
  assert.equal(argv[0], '-p');
  assert.deepEqual(argv.slice(argv.indexOf('--tools'), argv.indexOf('--tools') + 2), ['--tools', '']);
  for (const flag of ['--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands']) assert.ok(argv.includes(flag), flag);
  assert.deepEqual(argv.slice(argv.indexOf('--setting-sources'), argv.indexOf('--setting-sources') + 2), ['--setting-sources', '']);
  assert.equal(argv[argv.indexOf('--system-prompt-file') + 1], 'sys.txt');
  assert.equal(argv[argv.indexOf('--model') + 1], 'claude-opus-5-5');
  assert.equal(argv[argv.indexOf('--output-format') + 1], 'json');
});

test('claude rater: only an Opus model; the answer must come from the requested model', () => {
  assert.throws(() => refuseClaudeModel('claude-sonnet-5'), /Claude Opus/);
  refuseClaudeModel('claude-opus-5-5');
  assert.equal(canonicalModel('claude-opus-5-5-20261101'), 'claude-opus-5-5');
  assert.equal(canonicalModel('Claude-Opus-5-5[1m]'), 'claude-opus-5-5');
  const ok = JSON.stringify({ type: 'result', is_error: false, result: '{"items":{}}', modelUsage: { 'claude-opus-5-5': {}, 'claude-haiku-4-5': {} } });
  assert.deepEqual(claudeResult(ok, 'claude-opus-5-5'), { text: '{"items":{}}', served: ['claude-opus-5-5', 'claude-haiku-4-5'] });
  const other = JSON.stringify({ is_error: false, result: 'x', modelUsage: { 'claude-sonnet-5': {} } });
  assert.match((claudeResult(other, 'claude-opus-5-5') as { problem: string }).problem, /not claude-opus-5-5; discarded/);
  assert.match((claudeResult(JSON.stringify({ is_error: true, result: 'limit' }), 'claude-opus-5-5') as { problem: string }).problem, /error: limit/);
  assert.deepEqual(claudeResult('not json', 'claude-opus-5-5'), { problem: 'claude output is not one JSON object' });
  assert.deepEqual(claudeResult(JSON.stringify({ is_error: false }), 'claude-opus-5-5'), { problem: 'claude output has no result text' });
});
