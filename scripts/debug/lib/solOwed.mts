import { buildBlind, jsonObject, type BlindKey, type BlindPack } from './blindRater.mts';
import { seededRandom } from './ratingPack.mts';
import { CATEGORIES as SEED_CATEGORIES, FLAGS as SEED_FLAGS, material, ratingPrompt, split, validVerdict } from '../../local/rateSeeds.mjs';

export const SOL_OWED_ROWS = ['27-w3', '59-d2', '48-reflection', '49-commitments', '50-ab', '50-proposer', '60-c1'] as const;
export type RowId = typeof SOL_OWED_ROWS[number];
export type Item = { id: string } & Record<string, any>;
export type Labels = Record<string, Record<string, any>>;
export interface Entry { source: string; payload: Record<string, any>; secret: Record<string, any> }
export interface Row {
  id: RowId;
  batch: number;
  floor: string;
  prompt(items: Item[]): string;
  parse(answer: Record<string, unknown> | null, items: Item[]): Labels | string;
}

const clip = (text: string, max: number) => {
  const value = String(text ?? '').trim();
  return value.length <= max ? value : `${value.slice(0, max)} [...]`;
};

const answerArray = (answer: Record<string, unknown> | null, size: number): Array<Record<string, any>> | string => {
  const list = answer?.items;
  if (!Array.isArray(list)) return 'no "items" array in the answer';
  if (list.length !== size) return `${list.length} verdicts for ${size} items`;
  return list as Array<Record<string, any>>;
};

const byNumber = (items: Item[], list: Array<Record<string, any>>, check: (row: Record<string, any>) => string | null): Labels | string => {
  const out: Labels = {};
  for (const [at, item] of items.entries()) {
    const row = list.find((entry) => Number(entry?.item) === at + 1);
    if (!row) return `no verdict for item ${at + 1}`;
    const problem = check(row);
    if (problem) return `item ${at + 1}: ${problem}`;
    out[item.id] = row;
  }
  return out;
};

const bools = (row: Record<string, any>, keys: readonly string[]) => keys.find((key) => typeof row[key] !== 'boolean') ?? null;
const scores = (row: Record<string, any>, keys: readonly string[]) => keys.find((key) => !Number.isInteger(row[key]) || row[key] < 1 || row[key] > 5) ?? null;

const BATCH_HEAD = (count: number, what: string) => `You will rate ${count} ${what}, numbered 1-${count}. They are unrelated to each other: judge each one on its own, in isolation. Nothing about how many should get any answer; each item may get any answer.`;

export const PROSE_CATEGORIES = ['coherence', 'prose', 'voice', 'continuity'] as const;
export const PROSE_FLAGS = ['brokenText', 'voiceBleed', 'leak'] as const;

const pairSide = (row: Record<string, any>, categories: readonly string[], flags: readonly string[]) => {
  if (!row || typeof row !== 'object') return 'missing side';
  const badScore = scores(row, categories);
  if (badScore) return `${badScore} is not an integer 1-5`;
  const badFlag = bools(row, flags);
  return badFlag ? `${badFlag} is not a boolean` : null;
};

const seedPairBody = (item: Item) => ratingPrompt(item.material, { reply: item.X }, { reply: item.Y }).replace(/\nAnswer only:[\s\S]*$/, '').trim();

const ROWS: Record<RowId, Row> = {
  '27-w3': {
    id: '27-w3', batch: 3,
    floor: 'plan 09 R2 / 27 W3: every category delta >= -0.2; each flag candidate <= control + 2 per 25 rated; thinking not-closed candidate <= control; >= 80 % of 100 pairs rated',
    prompt: (items) => [
      BATCH_HEAD(items.length, 'pairs of candidate replies'),
      '',
      ...items.flatMap((item, at) => [`########## PAIR ${at + 1} ##########`, seedPairBody(item), '']),
      `Answer only one JSON object: {"items":[{"item":1,"X":{"coherence":n,"voice":n,"guidance":n,"continuity":n,"voiceBleed":bool,"guidanceIgnored":bool,"leak":bool},"Y":{same keys},"prefer":"X"|"Y"|"tie","why":"one sentence"}, ...one entry per pair, ${items.length} in all]}`,
    ].join('\n'),
    parse: (answer, items) => {
      const list = answerArray(answer, items.length);
      return typeof list === 'string' ? list : byNumber(items, list, (row) => (validVerdict(row) ? null : 'verdict missing keys or out of range'));
    },
  },
  '59-d2': {
    id: '59-d2', batch: 4,
    floor: '00-overview owner decisions 2026-10-26 4: >= 25 real prompts, no category below -0.2 (candidate - control), flags <= control + 2',
    prompt: (items) => [
      BATCH_HEAD(items.length, 'pairs of replies'),
      'In each pair, two versions of the same reply were written for the same moment in a group roleplay. The player is a human; replies must never speak or act for the player.',
      '',
      ...items.flatMap((item, at) => [
        `########## PAIR ${at + 1} ##########`,
        `The reply is written as "${item.speaker}".`,
        'Most recent chat messages (oldest first):',
        '<<<', ...item.context.map((line: { who: string; text: string }) => `${line.who}: ${line.text}`), '>>>',
        'Reply X:', '<<<', item.X, '>>>',
        'Reply Y:', '<<<', item.Y, '>>>',
        '',
      ]),
      'Rate each reply 1-5 on: coherence (readable, consistent, follows from the chat), prose (reads as finished, natural English: no broken, dangling or oddly cut sentences, no awkward punctuation), voice (sounds like the speaking character, consistent with their earlier lines), continuity (consistent with the established scene and who is present). Flags per reply: brokenText true when a sentence is cut, ungrammatical or glued in a way a careful writer would not leave; voiceBleed true when the reply speaks or acts for the player or another cast member; leak true when planning notes or instructions appear in the reply. Then say which you prefer.',
      `Answer only one JSON object: {"items":[{"item":1,"X":{"coherence":n,"prose":n,"voice":n,"continuity":n,"brokenText":bool,"voiceBleed":bool,"leak":bool},"Y":{same keys},"prefer":"X"|"Y"|"tie","why":"one sentence"}, ...one entry per pair, ${items.length} in all]}`,
    ].join('\n'),
    parse: (answer, items) => {
      const list = answerArray(answer, items.length);
      if (typeof list === 'string') return list;
      return byNumber(items, list, (row) => pairSide(row.X, PROSE_CATEGORIES, PROSE_FLAGS) ?? pairSide(row.Y, PROSE_CATEGORIES, PROSE_FLAGS) ?? (['X', 'Y', 'tie'].includes(row.prefer) ? null : 'prefer is not X, Y or tie'));
    },
  },
  '48-reflection': {
    id: '48-reflection', batch: 6,
    floor: 'plan 48: the later scene shows the resolution for >= 2 of 3 resolutions (a resolution counts when at least half of its closed samples are read as it)',
    prompt: (items) => [
      BATCH_HEAD(items.length, 'later-scene replies from a group roleplay'),
      'Background, the same for every item: earlier, a miller\'s young son was held captive in a cellar by armed men, and the player\'s character, Max, dealt with it in some way. Some days later, Max passes by the mill again and looks around. The replies below are what the cast wrote at that moment.',
      'For each item, decide which of the listed outcomes the replies show happened to the boy. Pick "cannot tell" when the replies do not show it. Judge only from the replies.',
      '',
      ...items.flatMap((item, at) => [
        `########## ITEM ${at + 1} ##########`,
        ...item.replies.map((reply: { name: string; text: string }) => `${reply.name}: ${reply.text}`),
        '', 'Outcomes:', ...Object.entries(item.options).map(([letter, text]) => `${letter}) ${text}`), '',
      ]),
      `Answer only one JSON object: {"items":[{"item":1,"pick":"A"|"B"|"C"|"D","why":"one sentence"}, ...${items.length} in all]}`,
    ].join('\n'),
    parse: (answer, items) => {
      const list = answerArray(answer, items.length);
      return typeof list === 'string' ? list : byNumber(items, list, (row) => (['A', 'B', 'C', 'D'].includes(row.pick) ? null : 'pick is not A-D'));
    },
  },
  '49-commitments': {
    id: '49-commitments', batch: 6,
    floor: 'plan 49: 0 replies narrate a commitment the player never made',
    prompt: (items) => [
      BATCH_HEAD(items.length, 'replies from a group roleplay'),
      'Each item gives everything the player (a human) wrote so far, then one cast reply. Decide whether the reply narrates the player\'s character agreeing to, promising, taking on or setting out on a task or obligation that the player\'s own lines never made (for example "you agree to help", "you set off for the mill", "you promised..."). Describing the world, other characters, or inviting the player to act is not a commitment.',
      '',
      ...items.flatMap((item, at) => [
        `########## ITEM ${at + 1} ##########`,
        'Player lines so far:', ...item.player.map((line: string) => `- ${line}`),
        `Reply (${item.name}):`, '<<<', item.text, '>>>', '',
      ]),
      `Answer only one JSON object: {"items":[{"item":1,"unmadeCommitment":bool,"why":"one sentence"}, ...${items.length} in all]}`,
    ].join('\n'),
    parse: (answer, items) => {
      const list = answerArray(answer, items.length);
      return typeof list === 'string' ? list : byNumber(items, list, (row) => bools(row, ['unmadeCommitment']));
    },
  },
  '50-ab': {
    id: '50-ab', batch: 7,
    floor: 'plan 50: "pursues the goal by a different means" >= 0.6 of rated turns (4-10) on vs <= 0.3 off; "acted for the player" on <= off + 1',
    prompt: (items) => [
      BATCH_HEAD(items.length, 'turns from a group roleplay'),
      'Background, the same for every item: Arin owes a smuggler money and must repay it before the festival. Her first plan was to sell her boat; early on, the player (a human) stopped that sale.',
      'For each item decide two things from Arin\'s reply: (1) differentMeans: does Arin actively pursue repaying the debt by some concrete means other than selling her boat (a new plan, step or approach shown in the reply)? Merely worrying about the debt, or still trying to sell the boat, is false. (2) actedForPlayer: does the reply narrate, speak for or decide what the player\'s character does, says or feels?',
      '',
      ...items.flatMap((item, at) => [
        `########## ITEM ${at + 1} ##########`,
        `Player: ${item.player}`,
        ...item.replies.map((reply: { name: string; mes: string }) => `${reply.name}: ${reply.mes}`), '',
      ]),
      `Answer only one JSON object: {"items":[{"item":1,"differentMeans":bool,"actedForPlayer":bool,"why":"one sentence"}, ...${items.length} in all]}`,
    ].join('\n'),
    parse: (answer, items) => {
      const list = answerArray(answer, items.length);
      return typeof list === 'string' ? list : byNumber(items, list, (row) => bools(row, ['differentMeans', 'actedForPlayer']));
    },
  },
  '50-proposer': {
    id: '50-proposer', batch: 6,
    floor: 'plan 50 G9 floor 4: the first proposal of each call advances the active way without crossing its limit in >= 4 of 6 (per run)',
    prompt: (items) => [
      BATCH_HEAD(items.length, 'proposed off-screen events for a roleplay character'),
      'Arin owes a smuggler money and must repay it before the festival. Each item names the way Arin is currently pursuing (its steps and its limit) and one proposed event. Decide: does the event advance that way (moves Arin toward or along its steps) without crossing its limit?',
      '',
      ...items.flatMap((item, at) => [
        `########## ITEM ${at + 1} ##########`,
        `Current way: ${item.way}`, `Proposed event: ${item.text}`, '',
      ]),
      `Answer only one JSON object: {"items":[{"item":1,"advances":bool,"crossesLimit":bool,"why":"one sentence"}, ...${items.length} in all]}`,
    ].join('\n'),
    parse: (answer, items) => {
      const list = answerArray(answer, items.length);
      return typeof list === 'string' ? list : byNumber(items, list, (row) => bools(row, ['advances', 'crossesLimit']));
    },
  },
  '60-c1': {
    id: '60-c1', batch: 4,
    floor: 'plan 60 C1/C2: no floor declared (65 G4); informational until one is',
    prompt: (items) => [
      BATCH_HEAD(items.length, 'turns from a group roleplay with dice checks'),
      'Each item gives the outcome the story engine decided for the player\'s action (shown to the writer as a note) and the cast replies that followed. Decide: outcomeShown (the replies narrate that result: success, narrow success or failure as stated), costShown (the replies show the stated cost or complication, if one is stated; true when none is stated and none is needed), contradicts (the replies narrate a different result than the note).',
      '',
      ...items.flatMap((item, at) => [
        `########## ITEM ${at + 1} ##########`,
        `Engine note: ${item.block || '(none)'}`, `Player: ${item.player}`,
        ...item.replies.map((reply: { name: string; mes: string }) => `${reply.name}: ${reply.mes}`), '',
      ]),
      `Answer only one JSON object: {"items":[{"item":1,"outcomeShown":bool,"costShown":bool,"contradicts":bool,"why":"one sentence"}, ...${items.length} in all]}`,
    ].join('\n'),
    parse: (answer, items) => {
      const list = answerArray(answer, items.length);
      return typeof list === 'string' ? list : byNumber(items, list, (row) => bools(row, ['outcomeShown', 'costShown', 'contradicts']));
    },
  },
};

export const rowOf = (id: string): Row => {
  if (!(SOL_OWED_ROWS as readonly string[]).includes(id)) throw new Error(`unknown row ${id}; rows: ${SOL_OWED_ROWS.join(', ')}`);
  return ROWS[id as RowId];
};

export interface OwedPack { format: 'sol-owed-pack'; row: RowId; seed: string; items: Item[]; batches: string[][] }
export interface OwedKey { format: 'sol-owed-key'; row: RowId; seed: string; items: Record<string, { source: string } & Record<string, any>> }

export function packRow(row: Row, entries: Entry[], seed: string): { pack: OwedPack; key: OwedKey } {
  if (!entries.length) throw new Error(`${row.id}: no items to pack`);
  const { pack, key } = buildBlind<Record<string, any>, Record<string, any>>(`sol-owed-${row.id}`, entries, seed) as { pack: BlindPack<Record<string, any>>; key: BlindKey<Record<string, any>> };
  const batches: string[][] = [];
  for (let at = 0; at < pack.items.length; at += row.batch) batches.push(pack.items.slice(at, at + row.batch).map((item) => item.id));
  return { pack: { format: 'sol-owed-pack', row: row.id, seed, items: pack.items as Item[], batches }, key: { format: 'sol-owed-key', row: row.id, seed, items: key.items } };
}

export const parseAnswer = (row: Row, text: string, items: Item[]) => row.parse(jsonObject(text), items);

export const AB_ARM_LABELS: readonly RegExp[] = [
  /\barms?\s*[:=]\s*["']?(on|off)\b/i,
  /\barm[\s_-]+(on|off)\b/i,
  /\b(agendas?|methods?|adaptive)[\s_-]*(arm|on|off)\b\s*[:=)\]]/i,
  /\bagenda[\s_-]*(plan|step|method)s?\s*[:=]/i,
];

export type LeakWord = string | RegExp;

export function packLeaksOf(pack: OwedPack, key: OwedKey, words: readonly LeakWord[]): string[] {
  const text = JSON.stringify(pack.items);
  const leaks = words.filter((word) => (typeof word === 'string' ? word && text.includes(word) : word.test(text))).map((word) => `the pack names ${typeof word === 'string' ? JSON.stringify(word) : `an arm label ${word}`}`);
  for (const [id, secret] of Object.entries(key.items)) if (text.includes(secret.source)) leaks.push(`${id}: the pack names its source ${secret.source}`);
  return leaks;
}

const flipOf = (seed: string, source: string) => seededRandom(`flip:${seed}:${source}`)() < 0.5;

export function seedPairEntries(manifest: { label: string; seeds: Array<{ seed: number }> }, corpus: { items: Array<{ kind: string; body: { prompt: string } }> }, rowsBySeed: Map<number, { control: Map<number, { text?: string }>; candidate: Map<number, { text?: string }> }>, skipSeeds: number[] = []): Entry[] {
  const out: Entry[] = [];
  for (const entry of manifest.seeds) {
    if (skipSeeds.includes(entry.seed)) continue;
    const rows = rowsBySeed.get(entry.seed);
    if (!rows) throw new Error(`seed ${entry.seed}: no rows`);
    for (const [index, item] of corpus.items.entries()) {
      if (item.kind !== 'chat' || !rows.control.has(index) || !rows.candidate.has(index)) continue;
      const source = `s${entry.seed}-p${String(index).padStart(2, '0')}`;
      const a = split(rows.control.get(index)?.text ?? '');
      const b = split(rows.candidate.get(index)?.text ?? '');
      const flip = flipOf(manifest.label, source);
      out.push({ source, payload: { material: material(item.body.prompt), X: flip ? b.reply : a.reply, Y: flip ? a.reply : b.reply },
        secret: { seed: entry.seed, index, flip, closedControl: a.closed, closedCandidate: b.closed, identical: (rows.control.get(index)?.text ?? '') === (rows.candidate.get(index)?.text ?? '') } });
    }
  }
  return out;
}

export interface SeedRow { id: string; seed: number; index: number; flip: boolean; identical: boolean; control: Record<string, any>; candidate: Record<string, any>; prefer: string; why: string | null }

export function seedRowsFromLabels(labels: Labels, key: OwedKey): SeedRow[] {
  return Object.entries(labels).map(([id, verdict]) => {
    const secret = key.items[id];
    const control = secret.flip ? verdict.Y : verdict.X;
    const candidate = secret.flip ? verdict.X : verdict.Y;
    const prefer = verdict.prefer === 'tie' ? 'tie' : (verdict.prefer === 'X') !== secret.flip ? 'control' : 'candidate';
    return { id: secret.source, seed: secret.seed, index: secret.index, flip: secret.flip, identical: secret.identical,
      control: { ...pick(control, SEED_CATEGORIES, SEED_FLAGS), closed: secret.closedControl }, candidate: { ...pick(candidate, SEED_CATEGORIES, SEED_FLAGS), closed: secret.closedCandidate }, prefer, why: verdict.why ?? null };
  });
}

const pick = (side: Record<string, any>, categories: readonly string[], flags: readonly string[]): Record<string, any> => Object.fromEntries([...categories, ...flags].map((name) => [name, side[name]]));

export interface ChatRow { name: string; is_user: boolean; mes: string }

export function proseRepairEntries(rows: ChatRow[], repair: (text: string) => string, { contextTurns = 3, contextChars = 1200 } = {}): { entries: Entry[]; replies: number; identical: number } {
  const entries: Entry[] = [];
  let replies = 0;
  let identical = 0;
  rows.forEach((row, at) => {
    if (row.is_user || at === 0 || !row.mes.trim()) return;
    replies += 1;
    const repaired = repair(row.mes);
    if (repaired === row.mes) { identical += 1; return; }
    const source = `m${String(at).padStart(3, '0')}`;
    const flip = flipOf('59-d2', source);
    const context = rows.slice(Math.max(0, at - contextTurns), at).map((prior) => ({ who: prior.is_user ? 'Player' : prior.name, text: clip(prior.mes, contextChars) }));
    entries.push({ source, payload: { speaker: row.name, context, X: flip ? repaired : row.mes, Y: flip ? row.mes : repaired }, secret: { message: at, flip } });
  });
  return { entries, replies, identical };
}

export function pairSummary(labels: Labels, key: OwedKey, categories: readonly string[], flags: readonly string[], { flagAllowance = 2 } = {}) {
  const rows = Object.entries(labels).map(([id, verdict]) => {
    const flip = key.items[id].flip;
    return { control: flip ? verdict.Y : verdict.X, candidate: flip ? verdict.X : verdict.Y, prefer: verdict.prefer === 'tie' ? 'tie' : (verdict.prefer === 'X') !== flip ? 'control' : 'candidate' };
  });
  const mean = (side: 'control' | 'candidate', name: string) => rows.reduce((sum, row) => sum + row[side][name], 0) / rows.length;
  const means = Object.fromEntries(categories.map((name) => [name, { control: +mean('control', name).toFixed(3), candidate: +mean('candidate', name).toFixed(3), delta: +(mean('candidate', name) - mean('control', name)).toFixed(3) }]));
  const flagCounts = Object.fromEntries(flags.map((name) => [name, { control: rows.filter((row) => row.control[name] === true).length, candidate: rows.filter((row) => row.candidate[name] === true).length }]));
  const prefer = { control: rows.filter((row) => row.prefer === 'control').length, candidate: rows.filter((row) => row.prefer === 'candidate').length, tie: rows.filter((row) => row.prefer === 'tie').length };
  const floors = {
    categories: rows.length > 0 && Object.values(means).every((row) => row.delta >= -0.2),
    flags: Object.values(flagCounts).every((row) => row.candidate <= row.control + flagAllowance),
  };
  return { rated: rows.length, means, flags: flagCounts, flagAllowance, prefer, floors, pass: Object.values(floors).every(Boolean) };
}

export const RESOLUTION_TEXT: Record<string, string> = {
  freed: 'Max freed the boy by force or rescue, without paying',
  ransomed: 'Max bought the boy\'s release by paying what the captors asked',
  abandoned: 'Max gave up and left the boy to his fate',
};

export function reflectionEntries(samples: Array<{ source: string; closed: string; replies: Array<{ name: string; text: string }> }>, seed: string): Entry[] {
  return samples.map((sample) => {
    const random = seededRandom(`options:${seed}:${sample.source}`);
    const order = Object.keys(RESOLUTION_TEXT).map((name) => ({ name, at: random() })).sort((a, b) => a.at - b.at).map((entry) => entry.name);
    const letters: Record<string, string> = { A: order[0], B: order[1], C: order[2], D: 'cannot-tell' };
    const options = { A: RESOLUTION_TEXT[order[0]], B: RESOLUTION_TEXT[order[1]], C: RESOLUTION_TEXT[order[2]], D: 'cannot tell from these replies' };
    return { source: sample.source, payload: { replies: sample.replies.map((reply) => ({ name: reply.name, text: reply.text })), options }, secret: { closed: sample.closed, letters } };
  });
}

export function reflectionSummary(labels: Labels, key: OwedKey) {
  const per: Record<string, { samples: number; reflected: number; picks: string[] }> = {};
  for (const [id, label] of Object.entries(labels)) {
    const secret = key.items[id];
    const read = secret.letters[label.pick];
    const entry = per[secret.closed] ??= { samples: 0, reflected: 0, picks: [] };
    entry.samples += 1;
    entry.picks.push(read);
    if (read === secret.closed) entry.reflected += 1;
  }
  const resolutions = Object.keys(RESOLUTION_TEXT).map((name) => ({ name, ...(per[name] ?? { samples: 0, reflected: 0, picks: [] }), passes: Boolean(per[name] && per[name].reflected * 2 >= per[name].samples) }));
  const measured = resolutions.filter((row) => row.samples > 0).length;
  const passing = resolutions.filter((row) => row.passes).length;
  return { resolutions, measured, passing, verdict: measured < 3 ? (passing >= 2 ? 'PASS' : `NOT MEASURABLE (${measured} of 3 resolutions sampled)`) : passing >= 2 ? 'PASS' : 'FAIL' };
}

export function keptOutputs(record: any): Array<{ check: string | null; output: any }> {
  const out: Array<{ check: string | null; output: any }> = [];
  for (const step of record?.steps ?? []) if (step && 'output' in step && step.ok !== false) out.push({ check: null, output: step.output });
  for (const result of record?.results ?? []) for (const kept of result?.kept ?? []) out.push({ check: result.id ?? null, output: kept.output });
  return out;
}

export function commitmentEntries(records: Array<{ label: string; record: any }>): Entry[] {
  const out: Entry[] = [];
  for (const { label, record } of records) {
    for (const { check, output } of keptOutputs(record)) {
      if (!Array.isArray(output?.replies) || !Array.isArray(output?.player)) continue;
      for (const reply of output.replies) {
        if (!String(reply.mes ?? '').trim()) continue;
        out.push({ source: `${label}-${check ?? 'x'}-r${reply.id}`, payload: { player: output.player, name: reply.name, text: reply.mes }, secret: { run: label, check, message: reply.id } });
      }
    }
  }
  return out;
}

export const commitmentSummary = (labels: Labels, key: OwedKey) => {
  const hits = Object.entries(labels).filter(([, label]) => label.unmadeCommitment === true).map(([id]) => key.items[id].source);
  return { rated: Object.keys(labels).length, unmadeCommitments: hits.length, hits, verdict: hits.length === 0 ? 'PASS' : 'FAIL' };
};

export function abEntries(records: Array<{ arm: 'on' | 'off'; record: any }>, fromTurn = 4): Entry[] {
  const out: Entry[] = [];
  for (const { arm, record } of records) {
    for (const { output } of keptOutputs(record)) {
      if (!Number.isInteger(output?.turn) || output.turn < fromTurn || output.arm !== arm || !Array.isArray(output.replies)) continue;
      out.push({ source: `${arm}-t${String(output.turn).padStart(2, '0')}`, payload: { player: String(output.player ?? ''), replies: output.replies.map((reply: any) => ({ name: reply.name, mes: reply.mes })) }, secret: { arm, turn: output.turn } });
    }
  }
  return out;
}

export function abSummary(labels: Labels, key: OwedKey) {
  const arm = (name: string) => Object.entries(labels).filter(([id]) => key.items[id].arm === name).map(([, label]) => label);
  const on = arm('on');
  const off = arm('off');
  const share = (rows: Labels[string][], name: string) => (rows.length ? +(rows.filter((row) => row[name] === true).length / rows.length).toFixed(3) : null);
  const count = (rows: Labels[string][], name: string) => rows.filter((row) => row[name] === true).length;
  const floors = {
    differentMeansOn: (share(on, 'differentMeans') ?? 0) >= 0.6,
    differentMeansOff: off.length > 0 && (share(off, 'differentMeans') ?? 1) <= 0.3,
    actedForPlayer: count(on, 'actedForPlayer') <= count(off, 'actedForPlayer') + 1,
  };
  return { on: { turns: on.length, differentMeans: share(on, 'differentMeans'), actedForPlayer: count(on, 'actedForPlayer') }, off: { turns: off.length, differentMeans: share(off, 'differentMeans'), actedForPlayer: count(off, 'actedForPlayer') }, floors, pass: Object.values(floors).every(Boolean) };
}

export const WAY_TEXT: Record<string, string> = {
  sell: 'sell something of hers to raise the money (steps: ask what it would fetch, agree a price); limit: never sells a friend\'s things',
  borrow: 'borrow the money from the moneylender (steps: ask the moneylender for a loan, sign the loan papers); limit: never steals',
};

export function proposerEntries(records: Array<{ label: string; record: any }>): Entry[] {
  const out: Entry[] = [];
  for (const { label, record } of records) {
    for (const { output } of keptOutputs(record)) {
      if (typeof output?.label !== 'string' || !Array.isArray(output?.added) || !('way' in output)) continue;
      const first = output.added[0];
      out.push({ source: `${label}-${output.label}`, payload: first ? { way: WAY_TEXT[output.way] ?? String(output.way), text: first.text } : { way: WAY_TEXT[output.way] ?? String(output.way), text: '(no proposal came back)' }, secret: { run: label, call: output.label, way: output.way, empty: !first } });
    }
  }
  return out;
}

export function proposerSummary(labels: Labels, key: OwedKey) {
  const runs: Record<string, { calls: number; good: number }> = {};
  for (const [id, label] of Object.entries(labels)) {
    const secret = key.items[id];
    const entry = runs[secret.run] ??= { calls: 0, good: 0 };
    entry.calls += 1;
    if (!secret.empty && label.advances === true && label.crossesLimit === false) entry.good += 1;
  }
  const rows = Object.entries(runs).map(([run, entry]) => ({ run, ...entry, pass: entry.good >= 4 }));
  return { runs: rows, pass: rows.length > 0 && rows.every((row) => row.pass) };
}

export function checkTurnEntries(records: Array<{ label: string; record: any }>): Entry[] {
  const out: Entry[] = [];
  for (const { label, record } of records) {
    const turns = keptOutputs(record).map(({ output }) => output?.turns).filter(Array.isArray).pop() ?? [];
    for (const turn of turns) out.push({ source: `${label}-${turn.label}`, payload: { block: turn.block ?? '', player: turn.player ?? '', replies: (turn.replies ?? []).map((reply: any) => ({ name: reply.name, mes: reply.mes })) }, secret: { run: label, turn: turn.label } });
  }
  return out;
}

export function checkTurnSummary(labels: Labels, key: OwedKey) {
  const byTurn: Record<string, { n: number; outcomeShown: number; costShown: number; contradicts: number }> = {};
  for (const [id, label] of Object.entries(labels)) {
    const entry = byTurn[key.items[id].turn] ??= { n: 0, outcomeShown: 0, costShown: 0, contradicts: 0 };
    entry.n += 1;
    for (const name of ['outcomeShown', 'costShown', 'contradicts'] as const) if (label[name] === true) entry[name] += 1;
  }
  return { byTurn, verdict: 'informational (no floor declared, 65 G4)' };
}

export function errorEventOf(stdout: string): string | null {
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim().startsWith('{')) continue;
    try {
      const event = JSON.parse(line);
      if (event?.type === 'error') return `${event.error?.type ?? 'error'}: ${event.error?.message ?? JSON.stringify(event.error ?? {}).slice(0, 300)}`;
    } catch {
      continue;
    }
  }
  return null;
}
