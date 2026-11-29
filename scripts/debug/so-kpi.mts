import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadJournal } from './lib/journalLoad.mts';
import { guardrailKpis, kpiJumps, renderKpi, replyRoutes, type KpiReport } from './lib/guardrailKpi.mts';
import { compositionReport, renderComposition, type CompositionReport } from './lib/promptComposition.mts';

const USAGE = `Usage: node scripts/debug/so-kpi.mts <journal.jsonl|session dir> [--json] [--baseline <prev.json>] [--no-payloads]

v3.0 73 W-B (plan 72 G7): guardrail KPIs from a journal tail, offline. Reads the journal through the shared loader
(scripts/debug/lib/journalLoad.mts: duplicate rows dropped) and reports, per chat, per reply route and overall:
replies (committed boundaries) and per 100 replies the cross-voice trims (all three cuts), cross-voice kept, own-name
repairs, thought-leak repairs, empty/thought-only replies, refusals, failed replies, note echoes, question trims and polish
calls; judge latency p50/p95 per use (answered, uncached calls) and side model-call latency p50/p95 per role/pass.
The reply route (model, api, sampler fingerprint) comes from streamed requests in payloads.jsonl[.gz] beside the journal;
without it the route is unknown. Counts only; never prints chat text.
v3.0 73 W-F (plan 72 G4): payload rows armed by this harness carry a prompt composition (tokens per injected block,
story lore, memory mirror, other World Info and the rest); the report adds block share, growth (first vs last third of
generations) and a term-overlap precision estimate per block (which blocks the reply used).

  --json         print the report as JSON (save it to use as a later --baseline)
  --baseline     compare with an earlier --json report; jumps are listed and the exit code is 1
  --no-payloads  skip payloads.jsonl (no reply route)`;

const argValue = (args: string[], flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] ?? null : null;
};

export async function readPayloadRows(path: string): Promise<Array<Record<string, any>>> {
  const input = path.endsWith('.gz') ? createReadStream(path).pipe(createGunzip()) : createReadStream(path);
  const rows: Array<Record<string, any>> = [];
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    const composed = line.includes('"composition":{');
    const reply = line.includes('"kind":"reply"');
    if (!composed && !reply && !line.includes('"stream":true') && !line.includes('\\"stream\\":true')) continue;
    try {
      const row = JSON.parse(line);
      rows.push({ kind: row.kind, chatId: row.chatId, url: row.url, parsedBody: row.parsedBody, ...(composed ? { index: row.index, composition: row.composition, draftMemberName: row.draftMemberName ?? null, body: row.parsedBody ? undefined : row.body } : {}), ...(reply ? { forIndex: row.forIndex, text: row.text } : {}) });
    } catch {}
  }
  return rows;
}

export function inputPaths(target: string) {
  const dir = existsSync(target) && statSync(target).isDirectory() ? target : dirname(target);
  const journal = dir === target ? join(dir, 'journal.jsonl') : target;
  const payloads = [join(dir, 'payloads.jsonl'), join(dir, 'payloads.jsonl.gz')].find((path) => existsSync(path)) ?? null;
  return { journal, payloads };
}

export async function kpiReport(target: string, { payloads = true } = {}): Promise<KpiReport & { composition?: CompositionReport }> {
  const paths = inputPaths(target);
  if (!existsSync(paths.journal)) throw new Error(`no journal at ${paths.journal}`);
  const load = loadJournal(paths.journal);
  const rows = load.rows.filter((row) => row.value && !row.value.unparsed).map((row) => row.value);
  const payloadRows = payloads && paths.payloads ? await readPayloadRows(paths.payloads) : [];
  const routes = payloadRows.length ? replyRoutes(payloadRows) : new Map<string, string>();
  return {
    ...guardrailKpis(rows, routes),
    ...(payloadRows.length ? { composition: compositionReport(payloadRows) } : {}),
    source: { journal: paths.journal, total: load.total, unique: load.unique, duplicates: load.duplicates, malformed: load.malformed, payloads: payloads ? paths.payloads : null },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const target = args.find((arg, index) => !arg.startsWith('--') && args[index - 1] !== '--baseline');
  if (!target || args.includes('--help') || args.includes('-h')) {
    console.log(USAGE);
    process.exit(target ? 0 : 1);
  }
  try {
    const report = await kpiReport(resolve(target), { payloads: !args.includes('--no-payloads') });
    const baselinePath = argValue(args, '--baseline');
    if (baselinePath) report.flags = kpiJumps(report, JSON.parse(readFileSync(resolve(baselinePath), 'utf-8')) as KpiReport);
    console.log(args.includes('--json') ? JSON.stringify(report, null, 1) : `${renderKpi(report)}${report.composition ? `\n${renderComposition(report.composition)}` : ''}`);
    if (report.flags?.length) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
