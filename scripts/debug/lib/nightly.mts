import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const NIGHTLY_SCHEMA = 'so-nightly/1';
export const TREND_SCHEMA = 'so-nightly-trend/1';
export const TREND_CAP = 120;
export const OWNER_IDLE_MS = 10 * 60 * 1000;

export type RowVerdict = 'GREEN' | 'RED' | 'INCOMPLETE' | 'NOT-RUNNABLE' | 'MIXED';

export interface NightlyListRow { id: string; kind: 'scenario' | 'script'; target: string; model: string; controller?: boolean; gpu?: boolean; note?: string }
export interface RunRow { id: string; run: number; status: string; ms: number; failures: string[]; dir: string | null }
export interface RowResult { id: string; kind: string; target: string; verdict: RowVerdict; runs: Array<{ run: number; status: string; ms: number }>; failures: string[]; dirs: string[] }
export interface LiveSuiteResult { ok: boolean | null; code: number; total: number | null; passed: number | null; tiers: Record<string, { passed: number; scored: number; ok: boolean }>; dir: string | null }
export interface Comparison { against: string | null; regressions: string[]; fixed: string[]; newRows: string[]; kpiFlags: string[] }

export interface NightlyResults {
  schema: string;
  id: string;
  ran: boolean;
  dryRun?: boolean;
  reason: string | null;
  startedAt: string;
  endedAt: string | null;
  list: string;
  lane: number;
  pod: number;
  build: { commit: string | null; bundle: string | null; worktree: string } | null;
  preflight: Record<string, unknown>;
  rows: RowResult[];
  liveSuite: LiveSuiteResult | null;
  kpi: { replies: number; generations: number; rates: Record<string, number | null>; journalUnique: number | null } | null;
  comparison: Comparison | null;
  ownerSettingsChanged: boolean | null;
  archive: string | null;
  notes: string[];
}

export interface TrendNight { id: string; at: string; commit: string | null; ran: boolean; reason: string | null; green: number; red: number; other: number; rows: Record<string, RowVerdict>; regressions: string[]; kpi: Record<string, number | null> | null; liveSuite: Record<string, number> | null }
export interface Trend { schema: string; nights: TrendNight[] }

export const adolionSeedArgs = (script: string, lane: number, worktree: string) => [script, 'seed', String(lane), '--resume', '--bundle', worktree];

export function rowVerdict(statuses: string[]): RowVerdict {
  if (!statuses.length) return 'INCOMPLETE';
  if (statuses.every((status) => status === 'GREEN')) return 'GREEN';
  if (statuses.every((status) => status === 'NOT-RUNNABLE')) return 'NOT-RUNNABLE';
  if (statuses.some((status) => status === 'RED')) return statuses.some((status) => status === 'GREEN') ? 'MIXED' : 'RED';
  return 'INCOMPLETE';
}

export function foldRows(rows: NightlyListRow[], runs: RunRow[]): RowResult[] {
  return rows.map((row) => {
    const own = runs.filter((run) => run.id === row.id).sort((left, right) => left.run - right.run);
    return {
      id: row.id, kind: row.kind, target: row.target, verdict: rowVerdict(own.map((run) => run.status)),
      runs: own.map((run) => ({ run: run.run, status: run.status, ms: run.ms })),
      failures: [...new Set(own.flatMap((run) => run.failures))].slice(0, 6),
      dirs: own.map((run) => run.dir).filter((dir): dir is string => Boolean(dir)),
    };
  });
}

const isRed = (verdict: RowVerdict | undefined) => verdict === 'RED' || verdict === 'MIXED';

export function compareNights(current: Pick<NightlyResults, 'rows' | 'liveSuite'>, previous: Pick<NightlyResults, 'id' | 'rows' | 'liveSuite'> | null, kpiFlags: string[] = []): Comparison {
  if (!previous) return { against: null, regressions: [], fixed: [], newRows: current.rows.map((row) => row.id), kpiFlags };
  const before = new Map(previous.rows.map((row) => [row.id, row.verdict]));
  const regressions: string[] = [];
  const fixed: string[] = [];
  const newRows: string[] = [];
  for (const row of current.rows) {
    const was = before.get(row.id);
    if (was === undefined) newRows.push(row.id);
    else if (was === 'GREEN' && isRed(row.verdict)) regressions.push(`${row.id}: GREEN -> ${row.verdict}`);
    else if (isRed(was) && row.verdict === 'GREEN') fixed.push(`${row.id}: ${was} -> GREEN`);
  }
  if (current.liveSuite && previous.liveSuite) {
    for (const [tier, now] of Object.entries(current.liveSuite.tiers)) {
      const then = previous.liveSuite.tiers[tier];
      if (then?.ok && !now.ok) regressions.push(`live suite ${tier}: ${then.passed}/${then.scored} -> ${now.passed}/${now.scored} (below floor)`);
    }
  }
  return { against: previous.id, regressions, fixed, newRows, kpiFlags };
}

export function previousNight(nightlyRoot: string, currentId: string): NightlyResults | null {
  if (!existsSync(nightlyRoot)) return null;
  const nights = readdirSync(nightlyRoot)
    .filter((name) => name !== currentId && existsSync(join(nightlyRoot, name, 'results.json')))
    .map((name) => { try { return JSON.parse(readFileSync(join(nightlyRoot, name, 'results.json'), 'utf-8')) as NightlyResults; } catch { return null; } })
    .filter((night): night is NightlyResults => Boolean(night?.ran) && !night?.dryRun)
    .sort((left, right) => left.startedAt.localeCompare(right.startedAt));
  return nights.at(-1) ?? null;
}

export function nightId(now: Date, taken: (id: string) => boolean): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const minute = `${day}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return !taken(day) ? day : !taken(minute) ? minute : `${minute}${pad(now.getSeconds())}`;
}

export function trendNight(results: NightlyResults): TrendNight {
  const rows = Object.fromEntries(results.rows.map((row) => [row.id, row.verdict]));
  const green = results.rows.filter((row) => row.verdict === 'GREEN').length;
  const red = results.rows.filter((row) => isRed(row.verdict)).length;
  return {
    id: results.id, at: results.startedAt, commit: results.build?.commit ?? null, ran: results.ran, reason: results.reason,
    green, red, other: results.rows.length - green - red, rows, regressions: results.comparison?.regressions ?? [],
    kpi: results.kpi ? { replies: results.kpi.replies, ...results.kpi.rates } : null,
    liveSuite: results.liveSuite ? Object.fromEntries(Object.entries(results.liveSuite.tiers).map(([tier, row]) => [tier, row.scored ? Math.round((row.passed / row.scored) * 1000) / 1000 : 0])) : null,
  };
}

export function appendTrend(trend: Trend | null, results: NightlyResults): Trend {
  const nights = (trend?.nights ?? []).filter((night) => night.id !== results.id);
  return { schema: TREND_SCHEMA, nights: [...nights, trendNight(results)].slice(-TREND_CAP) };
}

export interface OwnerSignals { controller: Record<string, any> | null; newestChatMs: number | null; now: number }

export function ownerPlaying({ controller, newestChatMs, now }: OwnerSignals): string | null {
  if (controller) {
    if (controller.text?.pid) return `the local controller has a text model loaded (pid ${controller.text.pid})`;
    if (Number(controller.activeText) > 0 || Number(controller.waitingText) > 0) return `the local controller has text requests (active ${controller.activeText}, waiting ${controller.waitingText})`;
  }
  if (newestChatMs !== null && now - newestChatMs < OWNER_IDLE_MS) return `an owner ST chat was saved ${Math.round((now - newestChatMs) / 1000)} s ago (under ${OWNER_IDLE_MS / 60000} min)`;
  return null;
}

export function newestMtime(dirs: string[], depth = 2): number | null {
  let newest: number | null = null;
  const visit = (dir: string, left: number) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const path = resolve(dir, name);
      let info;
      try { info = statSync(path); } catch { continue; }
      if (info.isDirectory()) { if (left > 0) visit(path, left - 1); continue; }
      if (/\.jsonl$/.test(name) && (newest === null || info.mtimeMs > newest)) newest = info.mtimeMs;
    }
  };
  for (const dir of dirs) visit(dir, depth);
  return newest;
}

export const withoutStamps = (output: string) => output.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /gm, '');

export function liveSuiteFromOutput(raw: string, code: number, dir: string | null): LiveSuiteResult {
  const output = `\n${withoutStamps(raw).replace(/\r\n/g, '\n')}`;
  const start = output.lastIndexOf('\n{\n');
  let parsed: Record<string, any> | null = null;
  if (start >= 0) {
    const end = output.indexOf('\n}', start);
    try { parsed = JSON.parse(output.slice(start + 1, end >= 0 ? end + 2 : undefined)); } catch { parsed = null; }
  }
  const tiers = Object.fromEntries(Object.entries((parsed?.tiers ?? {}) as Record<string, any>).map(([tier, row]) => [tier, { passed: Number(row?.passed ?? 0), scored: Number(row?.scored ?? 0), ok: Boolean(row?.ok) }]));
  return { ok: parsed ? Boolean(parsed.ok) : null, code, total: parsed?.total ?? null, passed: parsed?.passed ?? null, tiers, dir };
}

const mins = (ms: number) => `${Math.round(ms / 6000) / 10} min`;

export function renderDigest(results: NightlyResults): string {
  const lines = [`# Nightly batch ${results.id}${results.dryRun ? ' (dry run)' : ''}`, ''];
  if (!results.ran) {
    lines.push(`**${results.dryRun ? 'Dry run' : 'Not run'}**: ${results.reason ?? 'unknown'}`, '');
  }
  lines.push(`- started ${results.startedAt}${results.endedAt ? `, ended ${results.endedAt}` : ''}`);
  lines.push(`- list ${results.list}; lane ${results.lane}, pod ${results.pod}`);
  if (results.build) lines.push(`- build master ${results.build.commit?.slice(0, 9) ?? '?'}, bundle ${results.build.bundle?.slice(0, 8) ?? '?'} (${results.build.worktree})`);
  const comparison = results.comparison;
  if (results.ran) {
    const green = results.rows.filter((row) => row.verdict === 'GREEN').length;
    lines.push(`- rows: ${green} of ${results.rows.length} green`, '');
    lines.push('## Regressions', '');
    if (!comparison?.against) lines.push('- no earlier night to compare with (first run)');
    else if (!comparison.regressions.length && !comparison.kpiFlags.length) lines.push(`- none against ${comparison.against}`);
    for (const line of comparison?.regressions ?? []) lines.push(`- **${line}**`);
    for (const line of comparison?.kpiFlags ?? []) lines.push(`- KPI jump: ${line}`);
    if (comparison?.fixed.length) lines.push('', `Fixed since ${comparison.against}: ${comparison.fixed.join('; ')}`);
    if (comparison?.newRows.length && comparison.against) lines.push('', `New rows (no earlier verdict): ${comparison.newRows.join(', ')}`);
    lines.push('', '## Rows', '', '| row | verdict | runs | time |', '|---|---|---|---|');
    for (const row of results.rows) lines.push(`| ${row.id} | ${row.verdict} | ${row.runs.map((run) => run.status).join(' ') || '-'} | ${mins(row.runs.reduce((sum, run) => sum + run.ms, 0))} |`);
    const failing = results.rows.filter((row) => row.verdict !== 'GREEN' && row.failures.length);
    if (failing.length) {
      lines.push('', '## Failures (first lines)', '');
      for (const row of failing) lines.push(`- ${row.id}: ${row.failures.join(' / ').slice(0, 400)}`);
    }
    if (results.liveSuite) {
      lines.push('', `## Live suite: ${results.liveSuite.ok === null ? 'no report' : results.liveSuite.ok ? 'ok' : 'NOT ok'} (exit ${results.liveSuite.code})`, '');
      for (const [tier, row] of Object.entries(results.liveSuite.tiers)) lines.push(`- ${tier}: ${row.passed}/${row.scored}${row.ok ? '' : ' (below floor)'}`);
    }
    if (results.kpi) {
      lines.push('', `## Guardrail KPIs (so-kpi, ${results.kpi.replies} replies, ${results.kpi.generations} loud generations)`, '');
      lines.push(Object.entries(results.kpi.rates).map(([rate, value]) => `${rate} ${value ?? '-'}`).join(' · '));
    }
  }
  if (results.ownerSettingsChanged) lines.push('', '- note: the owner ST settings.json changed during the run (the owner\'s own use can do this; the nightly never writes it)');
  if (results.archive) lines.push(`- archive: ${results.archive}`);
  for (const note of results.notes) lines.push(`- ${note}`);
  lines.push('');
  return lines.join('\n');
}
