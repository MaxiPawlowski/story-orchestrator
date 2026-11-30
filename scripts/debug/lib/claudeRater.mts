import { spawn } from 'node:child_process';
import type { RaterRunner } from './promptBatchRater.mts';

export const DEFAULT_CLAUDE = 'claude';
export const CLAUDE_RATER_ENV = Object.freeze({
  CLAUDE_CODE_NO_MODEL_FALLBACK: '1',
  CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK: '1',
  CLAUDE_CODE_DISABLE_LEGACY_MODEL_REMAP: '1',
  DISABLE_AUTOUPDATER: '1',
});

export const canonicalModel = (id: string) => String(id ?? '').toLowerCase().replace(/\[[^\]]*\]$/, '').replace(/-\d{8}$/, '').trim();

export function refuseClaudeModel(model: string): void {
  if (!/^claude-opus-/i.test(model)) throw new Error(`refused: ${model}; the second rater is a Claude Opus model`);
}

export function claudeRaterArgv(model: string, systemFile: string): string[] {
  return ['-p', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence',
    '--disable-slash-commands', '--system-prompt-file', systemFile, '--input-format', 'text', '--model', model];
}

export function claudeResult(stdout: string, model: string): { text: string; served: string[] } | { problem: string } {
  let parsed: any;
  try { parsed = JSON.parse(stdout.trim()); } catch { return { problem: 'claude output is not one JSON object' }; }
  if (!parsed || parsed.is_error === true) return { problem: `claude reported an error: ${String(parsed?.result ?? parsed?.subtype ?? '').slice(0, 300)}` };
  if (typeof parsed.result !== 'string') return { problem: 'claude output has no result text' };
  const served = Object.keys(parsed.modelUsage ?? {});
  if (!served.some((id) => canonicalModel(id) === canonicalModel(model))) return { problem: `claude answered from ${served.join(', ') || 'an unknown model'}, not ${model}; discarded` };
  return { text: parsed.result, served };
}

export function claudeRunner(exe: string, model: string, home: string, systemFile: string, readFileText: (path: string) => Promise<string>, timeoutMs = 600_000): RaterRunner {
  refuseClaudeModel(model);
  return async (promptFile) => {
    const prompt = await readFileText(promptFile);
    return new Promise((done) => {
      const child = spawn(exe, claudeRaterArgv(model, systemFile), { cwd: home, env: { ...process.env, ...CLAUDE_RATER_ENV }, windowsHide: true });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => child.kill(), timeoutMs);
      child.stdout.on('data', (chunk) => { stdout += chunk; });
      child.stderr.on('data', (chunk) => { stderr += chunk; });
      child.on('error', (error) => { clearTimeout(timer); done({ code: 1, text: '', stderr: error.message }); });
      child.on('close', (code) => {
        clearTimeout(timer);
        const result = claudeResult(stdout, model);
        if ('problem' in result) done({ code: code || 1, text: '', stderr: `${result.problem}${stderr ? ` | ${stderr.trim().slice(-300)}` : ''}` });
        else done({ code: code ?? 0, text: result.text, stderr });
      });
      child.stdin.end(prompt);
    });
  };
}
