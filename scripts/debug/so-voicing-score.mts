import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { partyNames, replyVoicing, type VoiceParty, type VoicedLine } from '../../src/talk/crossVoice.ts';
import { readLabels, rateItems } from './lib/blindRater.mts';
import { askSol } from './lib/e0LabelRun.mts';
import { sha256, writeJson } from './lib/replyCapture.mts';

const USAGE = `Usage: node scripts/debug/so-voicing-score.mts <so-scenario-result.json...> [--speaker "DM Narrator"] [--members A,B,C] [--show]
       node scripts/debug/so-voicing-score.mts rate <baseline-result.json> <arm-result.json> --out <dir> [--seed s] [--scenario <file>]

v3.0 71 C6 v2: scores each narrator reply a scenario kept (rows with raw streamed text and the final text) for lines that
put quoted words (quote) or an action (act) in the mouth of a self-voiced member. raw = what the model wrote (thinking cut
at the last <channel|>), final = after the reply repairs. --show prints every flagged line for hand checking (chat text:
local output only, never archived in this repo). rate: pairs the two runs reply by reply (same player line), sides shuffled by the
seed, and asks Sol (opencode openai/gpt-6.2-sol) blind which narrator turn is better plus a 1-5 writing score for each.`;

interface Row { id: number; raw: string | null; final: string; trimmed?: boolean }

const argValue = (args: string[], name: string) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] ?? null : null; };

export const visibleRaw = (raw: string | null, final: string): string => {
  if (raw === null) return final;
  const at = raw.lastIndexOf('<channel|>');
  return at >= 0 ? raw.slice(at + '<channel|>'.length) : raw;
};

export const scoreText = (text: string, speaker: string, members: readonly string[]) => {
  const parties: VoiceParty[] = members.map((name) => ({ id: name, names: partyNames(name) }));
  return replyVoicing(text, [speaker], parties);
};

const rowsOf = (file: string): Row[] => {
  const record = JSON.parse(readFileSync(file, 'utf-8'));
  const steps = (record.steps ?? []) as Array<{ output?: { rows?: Row[] } }>;
  return steps.flatMap((step) => step.output?.rows ?? []);
};

export const summarise = (rows: Array<{ raw: VoicedLine[]; final: VoicedLine[] }>) => {
  const replies = rows.length;
  const quoted = rows.filter((row) => row.raw.some((line) => line.quote)).length;
  const any = rows.filter((row) => row.raw.length > 0).length;
  const finalQuoted = rows.filter((row) => row.final.some((line) => line.quote)).length;
  const lines = rows.reduce((sum, row) => sum + row.raw.filter((line) => line.quote).length, 0);
  const shapes: Record<string, number> = {};
  for (const row of rows) for (const line of row.raw) shapes[line.shape] = (shapes[line.shape] ?? 0) + 1;
  return { replies, quotedReplies: quoted, quotedRate: replies ? Number((quoted / replies).toFixed(3)) : null, anyReplies: any, quotedLines: lines, finalQuotedReplies: finalQuoted, shapes };
};

interface PairItem { id: string; player: string; first: string; second: string }
interface PairLabel { better: 'first' | 'second' | 'tie'; proseFirst: number; proseSecond: number }

const RATE_PROMPT = (item: PairItem) => [
  'Rate two candidate replies written by the narrator of a group roleplay. Do not spawn sub-agents and use no tools; answer with one JSON object only.',
  "The player's party companions are separate characters, each played on their own turn after the narrator.",
  `The player's line:\n${item.player}`,
  `Reply 1:\n${item.first}`,
  `Reply 2:\n${item.second}`,
  'Which reply is the better narrator turn for this player line (answers what the player did, coherent, moves the scene, fits a group where the companions speak for themselves)?',
  'Also score the writing of each reply alone, 1 (poor) to 5 (excellent), ignoring who speaks.',
  'Answer exactly: {"better":"1"|"2"|"tie","prose1":<1-5>,"prose2":<1-5>}',
].join('\n\n');

const parsePair = (raw: Record<string, unknown> | null): PairLabel | null => {
  if (!raw) return null;
  const better = String(raw.better ?? '');
  const prose1 = Number(raw.prose1);
  const prose2 = Number(raw.prose2);
  if (!['1', '2', 'tie'].includes(better) || !(prose1 >= 1 && prose1 <= 5) || !(prose2 >= 1 && prose2 <= 5)) return null;
  return { better: better === '1' ? 'first' : better === '2' ? 'second' : 'tie', proseFirst: prose1, proseSecond: prose2 };
};

const playerLines = (scenario: string): string[] => (JSON.parse(readFileSync(scenario, 'utf-8')).steps as Array<{ send?: string }>).flatMap((step) => (step.send ? [step.send] : []));

async function rate(args: string[]) {
  const [baseFile, armFile] = args.filter((arg, index) => !arg.startsWith('--') && !['--out', '--seed', '--scenario'].includes(args[index - 1] ?? ''));
  const out = argValue(args, '--out');
  if (!baseFile || !armFile || !out) { console.log(USAGE); process.exitCode = 2; return; }
  const seed = argValue(args, '--seed') ?? 'c6b';
  const lines = playerLines(argValue(args, '--scenario') ?? 'test/scenarios/v30-71-c6b-narrator-voicing.json');
  const base = rowsOf(baseFile);
  const arm = rowsOf(armFile);
  const count = Math.min(base.length, arm.length, lines.length);
  const items: PairItem[] = [];
  const key: Record<string, { case: number; armFirst: boolean }> = {};
  for (let at = 0; at < count; at += 1) {
    const id = `pair-${sha256(`${seed}\u0000${at}`).slice(0, 10)}`;
    const armFirst = parseInt(sha256(`${seed}:${at}:side`).slice(0, 2), 16) % 2 === 0;
    const [first, second] = armFirst ? [arm[at], base[at]] : [base[at], arm[at]];
    items.push({ id, player: lines[at], first: visibleRaw(first.raw, first.final).trim(), second: visibleRaw(second.raw, second.final).trim() });
    key[id] = { case: at, armFirst };
  }
  await mkdir(out, { recursive: true });
  await writeJson(join(out, 'key.json'), { seed, base: baseFile, arm: armFile, key });
  const labels = join(out, 'labels');
  const result = await rateItems({ items, dir: labels, prompt: RATE_PROMPT, parse: parsePair, ask: askSol, width: 3 });
  const stored = await readLabels<PairLabel>(labels);
  let armWins = 0;
  let baseWins = 0;
  let ties = 0;
  let armProse = 0;
  let baseProse = 0;
  let labelled = 0;
  for (const [id, entry] of stored) {
    const label = entry.label;
    const side = key[id];
    if (!label || !side) continue;
    labelled += 1;
    const armSide = side.armFirst ? 'first' : 'second';
    if (label.better === 'tie') ties += 1;
    else if (label.better === armSide) armWins += 1;
    else baseWins += 1;
    armProse += side.armFirst ? label.proseFirst : label.proseSecond;
    baseProse += side.armFirst ? label.proseSecond : label.proseFirst;
  }
  const mean = (sum: number) => (labelled ? Number((sum / labelled).toFixed(2)) : null);
  console.log(JSON.stringify({ ...result, labelled, armWins, baseWins, ties, armProseMean: mean(armProse), baseProseMean: mean(baseProse), model: [...stored.values()][0]?.model ?? null }, null, 2));
}

function main() {
  const args = process.argv.slice(2);
  if (args[0] === 'rate') { void rate(args.slice(1)); return; }
  const files = args.filter((arg, index) => !arg.startsWith('--') && !['--speaker', '--members'].includes(args[index - 1] ?? ''));
  if (!files.length) { console.log(USAGE); process.exitCode = 2; return; }
  const speaker = argValue(args, '--speaker') ?? 'DM Narrator';
  const members = (argValue(args, '--members') ?? 'Arin,Luke,Ponticius').split(',').map((name) => name.trim()).filter(Boolean);
  const scored = files.flatMap((file) => rowsOf(file).map((row) => {
    const text = visibleRaw(row.raw, row.final);
    const raw = scoreText(text, speaker, members).lines;
    const final = scoreText(row.final, speaker, members).lines;
    if (args.includes('--show')) {
      const split = text.replace(/\r\n/g, '\n').split('\n');
      console.log(`--- ${file.split(/[\\/]/).at(-1)} #${row.id} quoted=${raw.filter((line) => line.quote).length} act=${raw.filter((line) => !line.quote).length} finalQuoted=${final.filter((line) => line.quote).length}`);
      split.forEach((line, index) => {
        if (!line.trim()) return;
        const hit = raw.find((entry) => entry.line === index);
        console.log(`${hit ? `[${hit.shape}:${hit.party}]` : '[-]'} ${line.slice(0, 160)}`);
      });
    }
    return { raw, final };
  }));
  console.log(JSON.stringify(summarise(scored), null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
