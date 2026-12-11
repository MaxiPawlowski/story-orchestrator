import { existsSync } from 'node:fs';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ABLATION_FORMAT, armSettings, armStats, buildPack, choosePoints, contextLines, DECISION_RULE, FEATURES, isLoud, judgePrompt, ON_ARM, packLeaks,
  pairedDeltas, parseJudge, promptOf, RATER_SYSTEM, schedule, sha, unknownFeatures, verdicts,
  type AblationPoint, type ChatRow, type Judged, type PayloadRow, type RunRecord, type ScheduledRun, type SealedKey, type TurnRecord,
} from './lib/ablation.mts';
import { DEFAULT_OPENCODE, DEFAULT_RATER_MODEL, opencodeRunner, refuseModel } from './lib/promptBatchRater.mts';
import { RUNTIME_REFRESHERS } from './lib/sessionSetting.mts';
import {
  buildPackV2, DECISION_RULE_V2, packLeaksV2, judgePromptV2, pairsNeeded, parseJudgeV2, RATERS, RUBRICS, signTestPower, verdictsV2,
  type JudgedV2, type PackPairV2, type RaterId, type SealedKeyV2,
} from './lib/ablationV2.mts';
import { claudeRunner, DEFAULT_CLAUDE } from './lib/claudeRater.mts';
import {
  ACT_FEATURES, actingPoints, ACTS_FORMAT, corpusReads, decide, journalActs, MIN_ACTING_POINTS, multiChatPoints, placeBreakActs, recordedSummaries, removalHoldActs,
  summaryPrivacyActs, summedActs, toldRetiresActs, type ActFeature, type FeatureActs,
} from './lib/ablationActs.mts';
import { loadJournalRows } from './lib/journalLoad.mts';

const USAGE = `Usage: node scripts/debug/so-ablate.mts <command> --out <dir> [...]

v3.0 73 W-G (plan 72 G5): marginal value of a feature. From the same recorded chat state, each scheduled cell
regenerates the next reply (or the next --lead+1 replies, replaying the recorded player lines) once with every feature
as found (arm "on") and once per feature with that feature switched off (arm "off:<id>"), same seed, arms rotated per
cell. Replies, journal rows and request payloads are captured per run; kpi reports latency, calls, prompt tokens and
guardrail rates per arm and paired deltas; pack/rate/score run a blind Sol A/B pass and apply the predeclared rule.

  plan     --chat <lane chat .jsonl | transcript .json> --features ${Object.keys(FEATURES).join(',')} [--points 10] [--seeds 1,2]
           [--lead 0] [--group <id>] [--chat-id <id>] [--acts <acts.json>]   offline; writes plan.json (rule, schedule) and rows.json (chat text, private);
           with --acts, one point per message where the plan's features acted (latest first), refused unless each counted >= ${MIN_ACTING_POINTS};
           --chat and --acts repeat (plan 85 D3): points from several chats in one pack, the counts summed across chats, each point
           carries its chat (c1, c2, ... in --chat order; --group/--chat-id once for all chats or once per chat); run opens each chat
  acts     --chat <corpus chat .jsonl with its metadata line> --journal <journal.jsonl> [--chat-id <id>] [--privacy-url <llama-server>]
           offline (CPU, product checks over the recorded reads; needs node --experimental-transform-types); acts.json = per ${ACT_FEATURES.join('/')}: acting messages, count, decision
           run | too-rare | needs-model; journal markers win when the corpus ran with the switch on; --privacy-url makes the one model read
           summaryPrivacy needs per recorded summary (llama-server chat completions, thinking off)
  run      [--limit n] [--tokenize-url http://127.0.0.1:18087] [--settle-timeout 300000]
           live, on a lane (st-lanes.mts run <n> -- scripts/debug/so-ablate.mts run --out <dir>); resumes from runs.jsonl;
           backs up the chat and settings first, restores both at the end (cleanup.json)
  restore  live; puts the backed-up chat and settings back (after a crash)
  materialize --transcript <file.json>   live; posts a fixture transcript into a new chat of the open group (no generation)
  kpi      offline; kpi.json (per arm + paired deltas per feature)
  pack     [--seed <s>]   offline; blind pack.json + key.sealed.json (byte-identical pairs are ties, not sent)
  rate     [--model ${DEFAULT_RATER_MODEL}] [--opencode <exe>] [--limit n]   Sol over pack.json only; resumes
  score    offline; verdict.json = rule + win/tie/loss + decision per feature + kpi deltas; prints counts only

W-G2 (plan 74): per-feature rubric, two blind raters, planted identical controls, agreement, sign test.
  pack2    [--seed <s>] [--planted 6]   offline; pack2.json + key2.sealed.json (rubric per feature: ${Object.entries(RUBRICS).map(([id, rubric]) => `${id}=${rubric.items.map((item) => item.id).join('/')}`).join('; ')});
           A/B order drawn per pair, pairs shuffled, planted A = B pairs per feature mixed in; rule v2 sealed with the key
  rate2    [--raters sol,opus] [--sol-model ${RATERS.sol.model}] [--opus-model ${RATERS.opus.model}] [--opencode <exe>] [--claude <exe>]
           [--concurrency 2] [--limit n]   both raters in parallel over the identical pack2.json; judge2/<rater>/<id>.json; resumes
  score2   offline; verdict2.json = calibration per rater, per feature consensus counts, kappa (pair + item), sign p, decision
  power    --effect 0.7 --decisive 0.5 [--alpha 0.05] [--power 0.8]   pairs a sign test needs (no --out)
Rule v2 (predeclared, sealed into key2): ${DECISION_RULE_V2.text}

Features: ${Object.values(FEATURES).map((feature) => `${feature.id} (${Object.keys(feature.off).join(', ')})`).join('; ')}.
Rule (predeclared, never retuned): ${DECISION_RULE.text}
Out dir holds chat text: keep it under the lanes root (e.g. <lane>/debug/ablate/<label>), never in the repo.`;

const argValue = (args: string[], name: string) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] ?? null : null; };
export const argValues = (args: string[], name: string) => args.flatMap((arg, at) => (arg === name && args[at + 1] !== undefined ? [args[at + 1]] : []));
const writeJson = (path: string, value: unknown) => writeFile(path, `${JSON.stringify(value, null, 1)}\n`, 'utf-8');
const readJson = async <T,>(path: string): Promise<T> => JSON.parse(await readFile(path, 'utf-8'));
const readJsonl = async <T,>(path: string): Promise<T[]> => (existsSync(path) ? (await readFile(path, 'utf-8')).split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line)) : []);

export interface PlanChat { key?: string; source: string; chatId: string | null; groupId: string | null; rows: number; sha: string }

export interface Plan {
  format: string; createdAt: string; rule: typeof DECISION_RULE; ruleSha: string; features: string[]; seeds: number[]; lead: number;
  chat: PlanChat; chats?: PlanChat[]; points: AblationPoint[]; schedule: ScheduledRun[];
  acts?: { source: string | string[]; counts: Record<string, number> };
}

export type PlanRows = ChatRow[] | Record<string, ChatRow[]>;

export const chatOfPoint = (plan: Pick<Plan, 'chat' | 'chats'>, point: AblationPoint): PlanChat => plan.chats?.find((chat) => chat.key === point.chat) ?? plan.chat;

export const rowsOfPoint = (rows: PlanRows, point: AblationPoint): ChatRow[] => (Array.isArray(rows) ? rows : rows[point.chat ?? ''] ?? []);

export const backupFileOf = (plan: Pick<Plan, 'chats'>, chat: PlanChat) => (plan.chats ? `backup-${chat.key}.json` : 'backup.json');

export interface ActsReport { format: string; createdAt: string; min: number; chat: { source: string; chatId: string | null; rows: number; sha: string }; journal: string; reads: number; features: Record<ActFeature, FeatureActs> }

export async function actsCommand(args: string[], out: string): Promise<ActsReport> {
  const chatFile = argValue(args, '--chat');
  const journalFile = argValue(args, '--journal');
  if (!chatFile || !journalFile) throw new Error('--chat <file> and --journal <file> are required');
  const text = await readFile(resolve(chatFile), 'utf-8');
  const header = JSON.parse(text.trim().split(/\r?\n/)[0]);
  const blob = header?.chat_metadata?.story_orchestrator;
  if (!blob?.stories) throw new Error('the chat file has no story_orchestrator metadata line');
  const chat = readChatFile(chatFile, text);
  const chatId = argValue(args, '--chat-id') ?? chat.chatId;
  if (!chatId) throw new Error('--chat-id is required for this chat file');
  const story = blob.stories[blob.selectedStoryId] ?? Object.values(blob.stories)[0] as Record<string, any>;
  const memory = story.extras?.memory ?? {};
  const rows = loadJournalRows(resolve(journalFile));
  const reads = corpusReads(rows, chatId);
  if (!reads.length) throw new Error(`the journal holds no read audit for chat ${chatId}`);
  const { loadActsKit, llamaChat } = await import('./lib/ablationActsProduct.mts');
  const { kit, markers, privacyActs } = await loadActsKit(story.pinnedStory);
  const marked = journalActs(rows, chatId, markers);
  const at = (row: Record<string, any>) => Number(row.messageId ?? row.provenance?.messageId ?? -1);
  const epistemic: Array<Record<string, any>> = memory.epistemic ?? [];
  const protect = epistemic.filter((row) => row.tag === 'hiding' || row.tag === 'unaware').map((row) => ({ ...row, messageId: at(row) }));
  const knows = epistemic.filter((row) => row.tag === 'knows').map((row) => ({ tag: 'knows', subject: String(row.subject), content: String(row.content), messageId: at(row) }));
  const summaries = recordedSummaries(memory);
  const removal = removalHoldActs(reads, chat.rows, kit);
  const privacyUrl = argValue(args, '--privacy-url');
  const privacyModel = privacyUrl ? await privacyActs(summaries, protect, chat.rows, llamaChat(privacyUrl)) : null;
  const entry = (feature: ActFeature, method: FeatureActs['method'], replayed: number[], candidates: number, note: string, modelOwed = false): FeatureActs => {
    const journal = marked[feature].length > 0;
    const messages = journal ? marked[feature] : [...new Set(replayed)].sort((a, b) => a - b);
    return { feature, method: journal ? 'journal' : method, messages, count: messages.length, candidates, decision: decide(messages.length, candidates, modelOwed && !journal), note };
  };
  const removals = removal.reduce((sum, act) => sum + act.removals, 0);
  const flips = removal.reduce((sum, act) => sum + act.flips, 0);
  const deterministic = summaryPrivacyActs(summaries, protect, kit);
  const report: ActsReport = {
    format: ACTS_FORMAT, createdAt: new Date().toISOString(), min: MIN_ACTING_POINTS,
    chat: { source: resolve(chatFile), chatId, rows: chat.rows.length, sha: sha(text) }, journal: resolve(journalFile), reads: reads.length,
    features: {
      removalHold: entry('removalHold', 'replay', removal.map((act) => act.messageId), reads.length, `${reads.length} recorded reads: ${removals} removal reading(s) and ${flips} ledger flip(s) the hold would keep`),
      summaryPrivacy: privacyModel
        ? entry('summaryPrivacy', 'replay+model', [...deterministic, ...privacyModel], summaries.length, `${summaries.length} recorded summaries: ${deterministic.length} restate a recorded secret row, ${privacyModel.length} with the model's private-telling read`)
        : entry('summaryPrivacy', 'replay', deterministic, summaries.length, `${summaries.length} recorded summaries: ${deterministic.length} restate a recorded secret row; the private-telling read needs the model (--privacy-url)`, true),
      toldRetires: entry('toldRetires', 'replay', toldRetiresActs(reads, protect, knows, kit), protect.length, `${protect.length} recorded hiding/unaware row(s), each retires at most once`),
      placeBreaks: entry('placeBreaks', 'places', placeBreakActs(story.extras?.extraction?.places?.rows ?? []), (story.extras?.extraction?.places?.rows ?? []).length, 'confirmed place changes the read agreed on and did not already break'),
    },
  };
  await mkdir(out, { recursive: true });
  await writeJson(join(out, 'acts.json'), report);
  return report;
}

export function readChatFile(name: string, text: string): { rows: ChatRow[]; chatId: string | null } {
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) {
    const list = JSON.parse(trimmed) as Array<Record<string, any>>;
    return { rows: list.map((row) => ({ is_user: Boolean(row.is_user), is_system: Boolean(row.is_system), name: String(row.name ?? row.speaker ?? ''), mes: String(row.mes ?? row.text ?? '') })), chatId: null };
  }
  const lines = trimmed.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
  const rows = lines[0]?.chat_metadata ? lines.slice(1) : lines;
  return { rows, chatId: basename(name).replace(/\.jsonl$/, '') };
}

export async function planCommand(args: string[], out: string): Promise<Plan> {
  const files = argValues(args, '--chat');
  if (!files.length) throw new Error('--chat <file> is required');
  const features = (argValue(args, '--features') ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  if (!features.length) throw new Error('--features is required');
  const unknown = unknownFeatures(features);
  if (unknown.length) throw new Error(`unknown feature(s): ${unknown.join(', ')}`);
  const seeds = (argValue(args, '--seeds') ?? '1,2').split(',').map(Number);
  if (seeds.some((seed) => !Number.isInteger(seed) || seed < 0)) throw new Error('--seeds takes whole numbers >= 0');
  const lead = Number(argValue(args, '--lead') ?? 0);
  const count = Number(argValue(args, '--points') ?? 10);
  const multi = files.length > 1;
  const actsFiles = argValues(args, '--acts');
  const groups = argValues(args, '--group');
  const chatIds = argValues(args, '--chat-id');
  if (multi && actsFiles.length !== files.length) throw new Error(`${files.length} --chat files need one --acts each (${actsFiles.length} given): several chats are planned by their acting points only`);
  if (!multi && actsFiles.length > 1) throw new Error('one --chat takes one --acts');
  if (groups.length > 1 && groups.length !== files.length) throw new Error(`--group once for all chats or once per --chat (${groups.length} for ${files.length})`);
  if (multi && chatIds.length && chatIds.length !== files.length) throw new Error(`--chat-id once per --chat (${chatIds.length} for ${files.length})`);
  const chats = await Promise.all(files.map(async (file, index) => {
    const text = await readFile(resolve(file), 'utf-8');
    const read = readChatFile(file, text);
    const entry: PlanChat = { ...(multi ? { key: `c${index + 1}` } : {}), source: resolve(file), chatId: chatIds[index] ?? read.chatId, groupId: groups[index] ?? groups[0] ?? null, rows: read.rows.length, sha: sha(text) };
    return { entry, rows: read.rows };
  }));
  const reports = await Promise.all(actsFiles.map(async (file) => ({ file: resolve(file), report: await readJson<ActsReport>(resolve(file)) })));
  const actsOf = chats.map(({ entry }, index) => {
    if (!reports.length) return null;
    const matching = reports.filter(({ report }) => report.chat.sha === entry.sha);
    if (matching.length !== 1) throw new Error(multi ? `--chat ${files[index]}: ${matching.length} --acts file(s) counted this chat file (sha ${entry.sha.slice(0, 8)}); each chat needs exactly one` : `${actsFiles[0]} counted another chat file (sha ${reports[0].report.chat.sha.slice(0, 8)})`);
    return matching[0];
  });
  const summed = reports.length ? summedActs(features, reports.map(({ report }) => report)) : null;
  if (summed?.short.length) throw new Error(`not enough acting points (${MIN_ACTING_POINTS} needed${multi ? `, summed over ${files.length} chats` : ''}): ${summed.short.map((id) => `${id} ${reports.some(({ report }) => report.features[id as ActFeature]) ? summed.counts[id] : 'not counted'}`).join(', ')}`);
  const messagesOf = (index: number) => features.flatMap((id) => actsOf[index]?.report.features[id as ActFeature]?.messages ?? []);
  const points = !reports.length ? choosePoints(chats[0].rows, count, lead)
    : multi ? multiChatPoints(chats.map(({ entry, rows }, index) => ({ key: String(entry.key), rows, acts: messagesOf(index) })), count, lead)
    : actingPoints(chats[0].rows, messagesOf(0), count, lead);
  if (!points.length) throw new Error('the chat has no player line followed by a reply');
  if (reports.length && points.length < Math.min(count, MIN_ACTING_POINTS)) throw new Error(`only ${points.length} distinct acting points with lead ${lead}`);
  const plan: Plan = {
    format: ABLATION_FORMAT, createdAt: new Date().toISOString(), rule: DECISION_RULE, ruleSha: sha(JSON.stringify(DECISION_RULE)), features, seeds, lead,
    chat: chats[0].entry, ...(multi ? { chats: chats.map(({ entry }) => entry) } : {}),
    points, schedule: schedule(points, seeds, features),
    ...(summed ? { acts: { source: multi ? actsOf.map((acts) => acts!.file) : actsOf[0]!.file, counts: summed.counts } } : {}),
  };
  await mkdir(out, { recursive: true });
  if (existsSync(join(out, 'plan.json'))) throw new Error(`${join(out, 'plan.json')} exists: a plan is never rewritten under its runs; use a new --out`);
  const plainRows = (rows: ChatRow[]) => rows.map((row) => ({ is_user: Boolean(row.is_user), is_system: Boolean(row.is_system), name: row.name ?? '', mes: row.mes ?? '' }));
  await writeJson(join(out, 'rows.json'), multi ? Object.fromEntries(chats.map(({ entry, rows }) => [entry.key, plainRows(rows)])) : plainRows(chats[0].rows));
  await writeJson(join(out, 'plan.json'), plan);
  return plan;
}

const allPaths = (features: readonly string[]) => [...new Set(features.flatMap((id) => Object.keys(FEATURES[id].off)))];

const HYGIENE: Record<string, unknown> = { 'image.enabled': false, 'sprites.enabled': false };

async function pageKit() {
  const [{ evaluateInST }, { saveSettingsNow }, actions, sessionLive, navigation, payload] = await Promise.all([
    import('./lib/evaluate.mts'), import('./lib/settingsSave.mts'), import('./st-actions.mts'), import('./lib/sessionLive.mts'), import('./st-navigation.mts'), import('./st-payload.mts'),
  ]);
  const effective = (page: any, paths: string[]) => evaluateInST(page, (list: string[]) => {
    const root = (globalThis as any).storyOrchestratorRuntime?.getGlobalSettings?.() ?? null;
    return Object.fromEntries(list.map((path) => [path, path.split('.').reduce((node: any, key) => (node && typeof node === 'object' ? node[key] : undefined), root) ?? null]));
  }, paths) as Promise<Record<string, unknown>>;
  const storedSettings = (page: any) => evaluateInST(page, () => {
    const root = (globalThis as any).SillyTavern.getContext().extensionSettings['story-orchestrator'];
    return root && 'settings' in root ? { present: true, value: JSON.parse(JSON.stringify(root.settings ?? null)) } : { present: false, value: null };
  }) as Promise<{ present: boolean; value: unknown }>;
  const refresh = (page: any, names: string[]) => evaluateInST(page, (list: string[]) => {
    const rt = (globalThis as any).storyOrchestratorRuntime;
    return list.filter((name) => typeof rt?.[name] === 'function').map((name) => { rt[name]({}); return name; });
  }, names);
  const writePaths = async (page: any, values: Record<string, unknown>) => {
    await evaluateInST(page, (entries: Array<[string, unknown]>) => {
      const ctx = (globalThis as any).SillyTavern.getContext();
      const root = (ctx.extensionSettings['story-orchestrator'] ||= {}) as Record<string, any>;
      const settings = (root.settings ||= {}) as Record<string, any>;
      for (const [path, value] of entries) {
        const keys = path.split('.');
        let node = settings;
        for (const key of keys.slice(0, -1)) node = (node[key] = node[key] && typeof node[key] === 'object' ? node[key] : {});
        node[keys[keys.length - 1]] = value;
      }
      return true;
    }, Object.entries(values));
    await refresh(page, [...new Set(Object.keys(values).map((path) => RUNTIME_REFRESHERS[path.split('.')[0]]).filter(Boolean))]);
    await saveSettingsNow(page);
    const after = await effective(page, Object.keys(values));
    const problems = Object.entries(values).filter(([path, value]) => JSON.stringify(after[path]) !== JSON.stringify(value)).map(([path, value]) => `${path} reads ${JSON.stringify(after[path])}, ${JSON.stringify(value)} was written`);
    return { after, problems };
  };
  const restoreStored = async (page: any, stored: { present: boolean; value: unknown }) => {
    await evaluateInST(page, (snapshot: { present: boolean; value: unknown }) => {
      const ctx = (globalThis as any).SillyTavern.getContext();
      const root = (ctx.extensionSettings['story-orchestrator'] ||= {}) as Record<string, any>;
      if (snapshot.present) root.settings = snapshot.value; else delete root.settings;
      return true;
    }, stored);
    await refresh(page, Object.values(RUNTIME_REFRESHERS));
    await saveSettingsNow(page);
    const now = await storedSettings(page);
    return JSON.stringify(now) === JSON.stringify(stored);
  };
  const seedOf = (page: any) => evaluateInST(page, () => (globalThis as any).SillyTavern.getContext().textCompletionSettings?.seed ?? null) as Promise<number | null>;
  const setSeed = (page: any, seed: number | null) => evaluateInST(page, (value: number | null) => {
    const settings = (globalThis as any).SillyTavern.getContext().textCompletionSettings;
    if (!settings) return false;
    settings.seed = value ?? -1;
    return settings.seed === (value ?? -1);
  }, seed);
  const place = (page: any) => evaluateInST(page, () => {
    const ctx = (globalThis as any).SillyTavern.getContext();
    return { chatId: ctx.chatId ?? null, groupId: ctx.groupId ?? null, length: ctx.chat?.length ?? 0 };
  }) as Promise<{ chatId: string | null; groupId: string | null; length: number }>;
  const tail = (page: any) => evaluateInST(page, () => {
    const chat = (globalThis as any).SillyTavern.getContext().chat ?? [];
    const last = chat[chat.length - 1] ?? null;
    return { length: chat.length, isUser: Boolean(last?.is_user), name: last?.name ?? null, mes: String(last?.mes ?? ''), reasoning: typeof last?.extra?.reasoning === 'string' ? last.extra.reasoning : null };
  }) as Promise<{ length: number; isUser: boolean; name: string | null; mes: string; reasoning: string | null }>;
  const rowText = (page: any, at: number) => evaluateInST(page, (index: number) => String((globalThis as any).SillyTavern.getContext().chat?.[index]?.mes ?? ''), at) as Promise<string>;
  const groupChat = (page: any, id: string) => evaluateInST(page, async (chatId: string) => {
    const ctx = (globalThis as any).SillyTavern.getContext();
    const response = await fetch('/api/chats/group/get', { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify({ id: chatId }) });
    return response.ok ? await response.json() : null;
  }, id) as Promise<unknown[] | null>;
  const putGroupChat = (page: any, id: string, rows: unknown[]) => evaluateInST(page, async ({ chatId, chat }: { chatId: string; chat: unknown[] }) => {
    const ctx = (globalThis as any).SillyTavern.getContext();
    const response = await fetch('/api/chats/group/save', { method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify({ id: chatId, chat, force: true }) });
    if (!response.ok) return { ok: false, status: response.status };
    await ctx.reloadCurrentChat();
    return { ok: true, status: response.status };
  }, { chatId: id, chat: rows });
  const journalSince = (page: any, since: string) => evaluateInST(page, (from: string) => {
    const ctx = (globalThis as any).SillyTavern.getContext();
    const journal = (globalThis as any).storyOrchestratorRuntime?.getSessionJournal?.();
    const events = Array.isArray(journal?.events) ? journal.events : Array.isArray(journal) ? journal : [];
    return events.filter((event: any) => typeof event?.at === 'string' && event.at >= from).map((event: any) => ({ chatId: ctx.chatId ?? null, ...JSON.parse(JSON.stringify(event)) }));
  }, since) as Promise<Array<Record<string, any>>>;
  const trigger = (page: any, member: string) => evaluateInST(page, async (name: string) => {
    const ctx = (globalThis as any).SillyTavern.getContext();
    await ctx.executeSlashCommandsWithOptions(`/trigger await=true "${name.replace(/"/g, '\\"')}"`, { handleParserErrors: false });
    return true;
  }, member);
  const sendPlayer = (page: any, text: string) => evaluateInST(page, async (line: string) => {
    const { sendMessageAsUser } = await import(/* webpackIgnore: true */ '/script.js' as string) as { sendMessageAsUser: (text: string, bias: string, insertAt: null, compact: boolean) => Promise<void> };
    await sendMessageAsUser(line, '', null, true);
    return true;
  }, text);
  return { evaluateInST, actions, sessionLive, navigation, payload, effective, storedSettings, writePaths, restoreStored, seedOf, setSeed, place, tail, rowText, groupChat, putGroupChat, journalSince, trigger, sendPlayer };
}

type Kit = Awaited<ReturnType<typeof pageKit>>;

async function tokenCount(url: string | null, prompt: { kind: 'prompt' | 'messages'; value: unknown }): Promise<number | null> {
  if (!url) return null;
  try {
    let content = prompt.value;
    if (prompt.kind === 'messages') {
      const applied = await fetch(`${url}/apply-template`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: prompt.value }) });
      if (!applied.ok) return null;
      content = (await applied.json())?.prompt;
    }
    const response = await fetch(`${url}/tokenize`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content }) });
    if (!response.ok) return null;
    const tokens = (await response.json())?.tokens;
    return Array.isArray(tokens) ? tokens.length : null;
  } catch {
    return null;
  }
}

async function ensurePlace(page: any, kit: Kit, target: PlanChat) {
  const now = await kit.place(page);
  if (now.chatId === target.chatId && (!target.groupId || now.groupId === target.groupId)) return now;
  if (!target.groupId || !target.chatId) throw new Error(`the open chat is ${now.chatId}; the plan's chat is ${target.chatId} (give plan --group to let run open it)`);
  await kit.actions.waitForIdle(page, 600000);
  await kit.sessionLive.waitSchedulerIdle(page, 300000, 2000);
  await kit.navigation.openGroup(page, target.groupId);
  await kit.navigation.openChat(page, target.chatId);
  await kit.navigation.waitForSettledChat(page, { quietMs: 1500, timeoutMs: 60000 });
  const after = await kit.place(page);
  if (after.chatId !== target.chatId || after.groupId !== target.groupId) throw new Error(`could not open ${target.groupId}/${target.chatId} (open: ${after.groupId}/${after.chatId})`);
  return after;
}

async function truncateTo(page: any, kit: Kit, start: number, timeoutMs: number) {
  const before = await kit.tail(page);
  if (before.length > start + 1) {
    await kit.actions.waitForIdle(page, 600000);
    await kit.actions.deleteMessage(page, start + 1);
  }
  await kit.sessionLive.waitSchedulerIdle(page, timeoutMs, 2000);
  return kit.tail(page);
}

async function oneRun(page: any, kit: Kit, plan: Plan, planRows: PlanRows, cell: ScheduledRun, baseline: Record<string, unknown>, options: { tokenizeUrl: string | null; settleTimeout: number; payloadIndex: { next: number } }): Promise<RunRecord> {
  const point = plan.points.find((entry) => entry.id === cell.point)!;
  const rows = rowsOfPoint(planRows, point);
  const problems: string[] = [];
  const settled = await truncateTo(page, kit, point.start, options.settleTimeout);
  const expected = String(rows[point.start]?.mes ?? '');
  const atStart = await kit.rowText(page, point.start);
  if (settled.length !== point.start + 1) problems.push(`chat holds ${settled.length} messages after the cut, ${point.start + 1} expected`);
  if (atStart.trim() !== expected.trim()) problems.push(`message ${point.start} is not the recorded player line`);
  const wanted = armSettings(cell.arm, baseline, plan.features);
  const written = await kit.writePaths(page, wanted);
  problems.push(...written.problems);
  if (!(await kit.setSeed(page, cell.seed))) problems.push('the text completion seed did not take');
  const record: RunRecord = {
    key: cell.key, point: cell.point, seed: cell.seed, arm: cell.arm, order: cell.order, at: new Date().toISOString(), ok: false, problems,
    turns: [], settleMs: null, settings: written.after, promptSha: null, tokens: { loud: null, side: null, requests: 0, loudRequests: 0, untokenized: 0 }, journal: [],
  };
  if (problems.length) return record;
  const windowStart = new Date().toISOString();
  const drained = await kit.payload.drainPayloads(page, options.payloadIndex.next);
  options.payloadIndex.next = drained.nextIndex;
  for (const turn of point.turns) {
    const started = Date.now();
    const result: TurnRecord = { player: turn.player, member: turn.member, ok: false, speaker: null, text: '', reasoning: null, replyMs: 0 };
    try {
      if (turn.player) await kit.sendPlayer(page, turn.player);
      const before = await kit.tail(page);
      const triggered = Date.now();
      await kit.trigger(page, turn.member);
      await kit.actions.waitForIdle(page, 600000);
      const after = await kit.tail(page);
      result.replyMs = Date.now() - triggered;
      result.speaker = after.name;
      result.text = after.mes;
      result.reasoning = after.reasoning;
      result.ok = after.length === before.length + 1 && !after.isUser && after.name === turn.member && after.mes.trim().length > 0;
      if (!result.ok) result.error = `expected one reply by ${turn.member}; chat ${before.length} -> ${after.length}, last by ${after.name}${after.mes.trim() ? '' : ' (empty)'}`;
    } catch (error) {
      result.replyMs = Date.now() - started;
      result.error = error instanceof Error ? error.message : String(error);
    }
    record.turns.push(result);
    if (!result.ok) { problems.push(`turn ${record.turns.length}: ${result.error}`); break; }
  }
  const settleStart = Date.now();
  try {
    await kit.sessionLive.waitSchedulerIdle(page, options.settleTimeout, 3000);
    record.settleMs = Date.now() - settleStart;
  } catch (error) {
    problems.push(`settle: ${error instanceof Error ? error.message : String(error)}`);
  }
  record.journal = await kit.journalSince(page, windowStart);
  const captured = await kit.payload.drainPayloads(page, options.payloadIndex.next);
  options.payloadIndex.next = captured.nextIndex;
  if (captured.dropped) problems.push(`${captured.dropped} payload capture(s) fell out of the page ring`);
  const entries = (captured.entries ?? []) as PayloadRow[];
  const loud = entries.filter(isLoud);
  const finalLoud = loud.at(-1);
  const finalPrompt = finalLoud ? promptOf(finalLoud) : null;
  record.promptSha = finalPrompt ? sha(JSON.stringify(finalPrompt.value)) : null;
  let loudTokens = 0;
  let sideTokens = 0;
  for (const entry of entries) {
    const prompt = promptOf(entry);
    if (!prompt) continue;
    const count = await tokenCount(options.tokenizeUrl, prompt);
    if (count === null) { record.tokens.untokenized += 1; continue; }
    if (isLoud(entry)) loudTokens += count; else sideTokens += count;
  }
  record.tokens = { ...record.tokens, loud: options.tokenizeUrl ? loudTokens : null, side: options.tokenizeUrl ? sideTokens : null, requests: entries.length, loudRequests: loud.length };
  record.ok = !problems.length;
  return record;
}

interface Backup { at?: string; chatId: string; groupId?: string | null; chat: unknown[]; stored: { present: boolean; value: unknown }; effective: Record<string, unknown>; seed: number | null }

async function runCommand(args: string[], out: string) {
  const plan = await readJson<Plan>(join(out, 'plan.json'));
  const rows = await readJson<PlanRows>(join(out, 'rows.json'));
  const limit = Number(argValue(args, '--limit') ?? Infinity);
  const tokenizeUrl = (argValue(args, '--tokenize-url') ?? '').replace(/\/$/, '') || null;
  const settleTimeout = Number(argValue(args, '--settle-timeout') ?? 300000);
  const { runCli } = await import('./lib/cli.mts');
  const summary: Record<string, unknown> = {};
  await runCli(async (page) => {
    const kit = await pageKit();
    const paths = [...allPaths(plan.features), ...Object.keys(HYGIENE)];
    const backups = new Map<string, { target: PlanChat; backup: Backup }>();
    let first: Backup | null = null;
    let current: string | null = null;
    const enter = async (target: PlanChat) => {
      const opened = await ensurePlace(page, kit, target);
      const chatId = String(opened.chatId);
      const backupPath = join(out, backupFileOf(plan, target));
      if (!existsSync(backupPath)) {
        const chat = await kit.groupChat(page, chatId);
        if (!Array.isArray(chat)) throw new Error(`could not read chat ${chatId} for the backup`);
        const settings = first ? { stored: first.stored, effective: first.effective, seed: first.seed } : { stored: await kit.storedSettings(page), effective: await kit.effective(page, paths), seed: await kit.seedOf(page) };
        await writeJson(backupPath, { at: new Date().toISOString(), chatId, groupId: opened.groupId, chat, ...settings });
      }
      const backup = await readJson<Backup>(backupPath);
      if (backup.chatId !== chatId) throw new Error(`${backupFileOf(plan, target)} is for chat ${backup.chatId}, the open chat is ${chatId}`);
      backups.set(chatId, { target, backup });
      current = chatId;
      return backup;
    };
    first = await enter(plan.chats?.[0] ?? plan.chat);
    const hygiene = await kit.writePaths(page, HYGIENE);
    if (hygiene.problems.length) throw new Error(`images/sprites could not be switched off: ${hygiene.problems.join('; ')}`);
    const baseline = Object.fromEntries(allPaths(plan.features).map((path) => [path, first!.effective[path]]));
    await kit.payload.armPayloadCapture(page);
    const payloadIndex = { next: (await kit.payload.drainPayloads(page, Number.MAX_SAFE_INTEGER)).nextIndex };
    const file = join(out, 'runs.jsonl');
    const done = new Set((await readJsonl<RunRecord>(file)).filter((record) => record.ok).map((record) => record.key));
    let ran = 0;
    let failed = 0;
    const cleanup: Record<string, unknown> = {};
    try {
      for (const cell of plan.schedule) {
        if (done.has(cell.key) || ran >= limit) continue;
        const target = chatOfPoint(plan, plan.points.find((point) => point.id === cell.point)!);
        if (target.chatId !== current) await enter(target);
        const record = await oneRun(page, kit, plan, rows, cell, baseline, { tokenizeUrl, settleTimeout, payloadIndex });
        await appendFile(file, `${JSON.stringify(record)}\n`, 'utf-8');
        ran += 1;
        if (!record.ok) failed += 1;
        console.log(`${cell.key}: ${record.ok ? 'ok' : 'FAILED'} reply ${record.turns.map((turn) => turn.replyMs).join('+')} ms, settle ${record.settleMs} ms, ${record.journal.length} journal rows, ${record.tokens.requests} requests${record.ok ? '' : ` (${record.problems.join('; ')})`}`);
        if (failed >= 3 && failed === ran) throw new Error('the first three runs all failed; stopping');
      }
    } finally {
      Object.assign(cleanup, await restoreChats(page, kit, [...backups.values()]));
      await writeJson(join(out, 'cleanup.json'), { at: new Date().toISOString(), ...cleanup });
    }
    Object.assign(summary, { ran, failed, cleanup });
    console.log(JSON.stringify(summary, null, 1));
    return { ok: failed === 0 && Boolean(cleanup.ok) };
  });
  return summary;
}

async function restoreChats(page: any, kit: Kit, entries: Array<{ target: PlanChat; backup: Backup }>) {
  if (entries.length === 1) return restoreAll(page, kit, entries[0].backup);
  const results: Array<Record<string, unknown>> = [];
  for (const [index, { target, backup }] of [...entries.slice(1), entries[0]].entries()) {
    try {
      await ensurePlace(page, kit, target);
      results.push({ chatId: backup.chatId, ...(await restoreAll(page, kit, backup, index === entries.length - 1)) });
    } catch (error) {
      results.push({ chatId: backup.chatId, ok: false, problems: [error instanceof Error ? error.message : String(error)] });
    }
  }
  return { ok: results.every((result) => result.ok === true), chats: results };
}

async function restoreAll(page: any, kit: Kit, backup: Pick<Backup, 'chatId' | 'chat' | 'stored' | 'seed'>, withSettings = true) {
  const problems: string[] = [];
  await kit.actions.waitForIdle(page, 600000).catch(() => undefined);
  await kit.sessionLive.waitSchedulerIdle(page, 300000, 2000).catch((error: unknown) => problems.push(`scheduler before restore: ${error instanceof Error ? error.message : String(error)}`));
  const chat = await kit.putGroupChat(page, backup.chatId, backup.chat);
  if (!chat.ok) problems.push(`chat save answered ${chat.status}`);
  await kit.navigation.waitForSettledChat(page, { quietMs: 1500, timeoutMs: 60000 }).catch(() => undefined);
  const length = (await kit.place(page)).length;
  const expected = backup.chat.filter((row: any) => !row?.chat_metadata).length;
  if (length !== expected) problems.push(`the chat holds ${length} messages after the restore, ${expected} expected`);
  if (!withSettings) return { ok: !problems.length, chatMessages: length, problems };
  const settings = await kit.restoreStored(page, backup.stored);
  if (!settings) problems.push('stored settings differ from the backup after the restore');
  if (!(await kit.setSeed(page, backup.seed))) problems.push('the seed was not put back');
  return { ok: !problems.length, chatMessages: length, settingsRestored: settings, seed: backup.seed, problems };
}

async function restoreCommand(out: string) {
  const plan = await readJson<Plan>(join(out, 'plan.json'));
  const { runCli } = await import('./lib/cli.mts');
  const result: Record<string, unknown> = {};
  await runCli(async (page) => {
    const kit = await pageKit();
    if (plan.chats) {
      const entries = (await Promise.all(plan.chats.map(async (target) => (existsSync(join(out, backupFileOf(plan, target))) ? [{ target, backup: await readJson<Backup>(join(out, backupFileOf(plan, target))) }] : [])))).flat();
      if (!entries.length) throw new Error('no backup-<chat>.json to restore');
      Object.assign(result, await restoreChats(page, kit, entries));
    } else {
      const backup = await readJson<Backup>(join(out, 'backup.json'));
      const now = await kit.place(page);
      if (now.chatId !== backup.chatId) throw new Error(`open chat ${now.chatId} is not the backed-up chat ${backup.chatId}`);
      Object.assign(result, await restoreAll(page, kit, backup));
    }
    await writeJson(join(out, 'cleanup.json'), { at: new Date().toISOString(), via: 'restore', ...result });
    console.log(JSON.stringify(result, null, 1));
    return { ok: Boolean(result.ok) };
  });
  return result;
}

export const transcriptRows = (list: Array<Record<string, any>>) => list.map((row) => ({ is_user: Boolean(row.is_user), name: String(row.name ?? row.speaker ?? ''), mes: String(row.mes ?? row.text ?? '') }));

async function materializeCommand(args: string[]) {
  const file = argValue(args, '--transcript');
  if (!file) throw new Error('--transcript <file.json> is required');
  const rows = transcriptRows(JSON.parse(await readFile(resolve(file), 'utf-8')));
  const { runCli } = await import('./lib/cli.mts');
  const result: Record<string, unknown> = {};
  await runCli(async (page) => {
    const kit = await pageKit();
    const before = await kit.place(page);
    if (!before.groupId) throw new Error('open the group first (st-navigation.mts open-group <id>)');
    await kit.navigation.startNewChat(page);
    const opened = await kit.place(page);
    if (opened.groupId !== before.groupId || opened.chatId === before.chatId) throw new Error('no new chat was opened in the group');
    for (const row of rows) {
      if (row.is_user) await kit.sendPlayer(page, row.mes);
      else await kit.evaluateInST(page, async ({ name, mes }: { name: string; mes: string }) => {
        const { sendMessageAs } = await import(/* webpackIgnore: true */ '/scripts/slash-commands.js' as string) as { sendMessageAs: (args: Record<string, unknown>, text: string) => Promise<void> };
        await sendMessageAs({ name, compact: 'true' }, mes);
        return true;
      }, row);
      await kit.sessionLive.waitSchedulerIdle(page, 300000, 1500);
    }
    Object.assign(result, { groupId: opened.groupId, chatId: opened.chatId, rows: rows.length, length: (await kit.place(page)).length });
    console.log(JSON.stringify(result, null, 1));
    return { ok: (result.length as number) >= rows.length };
  });
  return result;
}

async function loadRuns(out: string) {
  const all = await readJsonl<RunRecord>(join(out, 'runs.jsonl'));
  const latest = new Map<string, RunRecord>();
  for (const record of all) if (record.ok || !latest.get(record.key)?.ok) latest.set(record.key, record);
  return [...latest.values()];
}

export async function kpiCommand(out: string) {
  const plan = await readJson<Plan>(join(out, 'plan.json'));
  const runs = await loadRuns(out);
  const arms = [ON_ARM, ...plan.features.map((id) => `off:${id}`)];
  const report = {
    format: `${ABLATION_FORMAT}-kpi`,
    runs: runs.length,
    ok: runs.filter((record) => record.ok).length,
    arms: Object.fromEntries(arms.map((arm) => [arm, armStats(runs.filter((record) => record.arm === arm))])),
    deltas: Object.fromEntries(plan.features.map((id) => [id, pairedDeltas(runs, id)])),
    note: 'deltas = median over paired cells of (on - off): positive replyMs/tokens/calls = what the feature adds',
  };
  await writeJson(join(out, 'kpi.json'), report);
  return report;
}

export function contextOfPlan(plan: Pick<Plan, 'points'>, rows: PlanRows) {
  const points = new Map(plan.points.map((point) => [point.id, point]));
  return (id: string) => {
    const point = points.get(id);
    return point ? contextLines(rowsOfPoint(rows, point), point.start) : contextLines(Array.isArray(rows) ? rows : [], 0);
  };
}

async function packCommand(args: string[], out: string) {
  const plan = await readJson<Plan>(join(out, 'plan.json'));
  const rows = await readJson<PlanRows>(join(out, 'rows.json'));
  if (existsSync(join(out, 'key.sealed.json'))) throw new Error('key.sealed.json exists: a pack is built once (ratings key on its ids)');
  const seed = argValue(args, '--seed') ?? sha(String(Date.now())).slice(0, 16);
  const runs = await loadRuns(out);
  const built = buildPack(seed, runs, plan.features, contextOfPlan(plan, rows));
  const leaks = packLeaks(built.pairs, ['off:', 'ablat', ...plan.features.map((id) => FEATURES[id].label)]);
  if (leaks.length) throw new Error(`the pack names ${leaks.join(', ')}`);
  const keyText = JSON.stringify(built.key, null, 1);
  await writeJson(join(out, 'pack.json'), { format: `${ABLATION_FORMAT}-pack`, pairs: built.pairs });
  await writeFile(join(out, 'key.sealed.json'), keyText, 'utf-8');
  return { pairs: built.pairs.length, identical: built.key.identical.length, keySha256: sha(keyText) };
}

async function rateCommand(args: string[], out: string) {
  const model = argValue(args, '--model') ?? DEFAULT_RATER_MODEL;
  refuseModel(model);
  const limit = Number(argValue(args, '--limit') ?? Infinity);
  const { pairs } = await readJson<{ pairs: Array<Parameters<typeof judgePrompt>[0]> }>(join(out, 'pack.json'));
  const home = await mkdtemp(join(tmpdir(), 'so-ablate-rate-'));
  const system = join(home, 'system.txt');
  await writeFile(system, RATER_SYSTEM, 'utf-8');
  const run = opencodeRunner(argValue(args, '--opencode') ?? process.env.SO_OPENCODE ?? DEFAULT_OPENCODE, model, home, system);
  await mkdir(join(out, 'judge'), { recursive: true });
  let rated = 0;
  const problems: string[] = [];
  try {
    for (const pair of pairs) {
      if (rated >= limit) break;
      const target = join(out, 'judge', `${pair.id}.json`);
      if (existsSync(target)) continue;
      const promptFile = join(home, `${pair.id}.txt`);
      await writeFile(promptFile, judgePrompt(pair), 'utf-8');
      const answer = await run(promptFile);
      const parsed = parseJudge(answer.text);
      if ('problem' in parsed) { problems.push(`${pair.id}: ${parsed.problem}${answer.code ? ` (exit ${answer.code}: ${answer.stderr.trim().split(/\r?\n/).slice(-2).join(' | ').slice(0, 300)})` : ''}`); continue; }
      await writeJson(target, { model, ...parsed });
      rated += 1;
      console.log(`${pair.id}: rated`);
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
  return { model, rated, problems };
}

export async function scoreCommand(out: string) {
  const plan = await readJson<Plan>(join(out, 'plan.json'));
  if (sha(JSON.stringify(plan.rule)) !== plan.ruleSha || JSON.stringify(plan.rule) !== JSON.stringify(DECISION_RULE)) throw new Error('the decision rule changed since the plan was written; a rule is never retuned after a run');
  const key = await readJson<SealedKey>(join(out, 'key.sealed.json'));
  const judged: Record<string, Judged> = {};
  const models = new Set<string>();
  for (const id of Object.keys(key.pairs)) {
    const file = join(out, 'judge', `${id}.json`);
    if (!existsSync(file)) continue;
    const row = await readJson<Judged & { model: string }>(file);
    judged[id] = row;
    models.add(row.model);
  }
  const kpi = existsSync(join(out, 'kpi.json')) ? await readJson<any>(join(out, 'kpi.json')) : await kpiCommand(out);
  const result = verdicts(judged, key, plan.features).map((row) => ({ ...row, decision: !row.perReply && !plan.lead ? 'cost-only' : row.decision, ratedDecision: row.decision, label: FEATURES[row.feature].label, note: FEATURES[row.feature].note, lead: plan.lead, deltas: kpi.deltas?.[row.feature] ?? null }));
  const verdict = { format: `${ABLATION_FORMAT}-verdict`, rule: plan.rule, ruleSha: plan.ruleSha, raters: [...models], unrated: Object.keys(key.pairs).length - Object.keys(judged).length, features: result };
  await writeJson(join(out, 'verdict.json'), verdict);
  return verdict;
}

async function pack2Command(args: string[], out: string) {
  const plan = await readJson<Plan>(join(out, 'plan.json'));
  const rows = await readJson<PlanRows>(join(out, 'rows.json'));
  if (existsSync(join(out, 'key2.sealed.json'))) throw new Error('key2.sealed.json exists: a pack is built once (ratings key on its ids)');
  const seed = argValue(args, '--seed') ?? sha(String(Date.now())).slice(0, 16);
  const planted = Number(argValue(args, '--planted') ?? DECISION_RULE_V2.minPlanted);
  if (!Number.isInteger(planted) || planted < 0) throw new Error('--planted takes a whole number');
  const built = buildPackV2(seed, await loadRuns(out), plan.features, plan.lead, contextOfPlan(plan, rows), planted);
  const leaks = packLeaksV2(built.pairs, plan.features);
  if (leaks.length) throw new Error(`the pack names ${leaks.join(', ')}`);
  const keyText = JSON.stringify(built.key, null, 1);
  await writeJson(join(out, 'pack2.json'), { format: `${ABLATION_FORMAT}-v2-pack`, pairs: built.pairs });
  await writeFile(join(out, 'key2.sealed.json'), keyText, 'utf-8');
  const plantedCount = Object.values(built.key.pairs).filter((pair) => pair.planted).length;
  return { pairs: built.pairs.length, planted: plantedCount, identical: built.key.identical.length, lead: plan.lead, ruleSha: built.key.ruleSha, keySha256: sha(keyText) };
}

async function rateOne(rater: RaterId, model: string, pairs: PackPairV2[], out: string, options: { opencode: string; claude: string; concurrency: number; limit: number }) {
  const home = await mkdtemp(join(tmpdir(), `so-ablate-${rater}-`));
  const system = join(home, 'system.txt');
  await writeFile(system, RATER_SYSTEM, 'utf-8');
  const run = RATERS[rater].harness === 'claude' ? claudeRunner(options.claude, model, home, system, (path) => readFile(path, 'utf-8')) : opencodeRunner(options.opencode, model, home, system);
  const dir = join(out, 'judge2', rater);
  await mkdir(dir, { recursive: true });
  const queue = pairs.filter((pair) => !existsSync(join(dir, `${pair.id}.json`))).slice(0, options.limit);
  let rated = 0;
  const problems: string[] = [];
  const worker = async () => {
    for (let pair = queue.shift(); pair; pair = queue.shift()) {
      const promptFile = join(home, `${pair.id}.txt`);
      await writeFile(promptFile, judgePromptV2(pair), 'utf-8');
      const answer = await run(promptFile);
      const parsed = parseJudgeV2(answer.text, pair.rubric);
      if ('problem' in parsed) { problems.push(`${pair.id}: ${parsed.problem}${answer.code ? ` (exit ${answer.code}: ${answer.stderr.trim().split(/\r?\n/).slice(-2).join(' | ').slice(0, 300)})` : ''}`); continue; }
      await writeJson(join(dir, `${pair.id}.json`), { rater, model, ...parsed });
      rated += 1;
      console.log(`${rater} ${pair.id}: rated`);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.max(1, options.concurrency) }, worker));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
  return { rater, model, rated, problems };
}

async function rate2Command(args: string[], out: string) {
  const raters = (argValue(args, '--raters') ?? 'sol,opus').split(',').map((id) => id.trim()).filter(Boolean) as RaterId[];
  const unknown = raters.filter((id) => !RATERS[id]);
  if (unknown.length) throw new Error(`unknown rater(s): ${unknown.join(', ')}`);
  const models: Record<RaterId, string> = { sol: argValue(args, '--sol-model') ?? RATERS.sol.model, opus: argValue(args, '--opus-model') ?? RATERS.opus.model };
  refuseModel(models.sol);
  const { pairs } = await readJson<{ pairs: PackPairV2[] }>(join(out, 'pack2.json'));
  const options = {
    opencode: argValue(args, '--opencode') ?? process.env.SO_OPENCODE ?? DEFAULT_OPENCODE,
    claude: argValue(args, '--claude') ?? process.env.SO_CLAUDE ?? DEFAULT_CLAUDE,
    concurrency: Number(argValue(args, '--concurrency') ?? 2),
    limit: Number(argValue(args, '--limit') ?? Infinity),
  };
  return Promise.all(raters.map((rater) => rateOne(rater, models[rater], pairs, out, options)));
}

export async function score2Command(out: string) {
  const plan = await readJson<Plan>(join(out, 'plan.json'));
  const key = await readJson<SealedKeyV2>(join(out, 'key2.sealed.json'));
  if (JSON.stringify(key.rule) !== JSON.stringify(DECISION_RULE_V2) || sha(JSON.stringify(key.rule)) !== key.ruleSha) throw new Error('rule v2 changed since the pack was sealed; a rule is never retuned after a rating');
  const byRater: Record<string, Record<string, JudgedV2>> = {};
  const models: Record<string, string[]> = {};
  for (const rater of Object.keys(RATERS)) {
    const dir = join(out, 'judge2', rater);
    if (!existsSync(dir)) continue;
    byRater[rater] = {};
    const seen = new Set<string>();
    for (const id of Object.keys(key.pairs)) {
      const file = join(dir, `${id}.json`);
      if (!existsSync(file)) continue;
      const row = await readJson<JudgedV2 & { model: string }>(file);
      byRater[rater][id] = row;
      seen.add(row.model);
    }
    models[rater] = [...seen];
  }
  const kpi = existsSync(join(out, 'kpi.json')) ? await readJson<any>(join(out, 'kpi.json')) : await kpiCommand(out);
  const result = verdictsV2(byRater, key, plan.features);
  const total = Object.keys(key.pairs).length;
  const verdict = {
    format: `${ABLATION_FORMAT}-v2-verdict`, rule: key.rule, ruleSha: key.ruleSha, lead: key.lead, raters: models,
    unrated: Object.fromEntries(Object.entries(byRater).map(([rater, rows]) => [rater, total - Object.keys(rows).length])),
    calibration: result.calibration,
    features: result.features.map((row) => ({ ...row, label: FEATURES[row.feature].label, note: FEATURES[row.feature].note, deltas: kpi.deltas?.[row.feature] ?? null })),
  };
  await writeJson(join(out, 'verdict2.json'), verdict);
  return verdict;
}

export function powerCommand(args: string[]) {
  const effect = Number(argValue(args, '--effect') ?? 0.7);
  const decisive = Number(argValue(args, '--decisive') ?? 0.5);
  const alpha = Number(argValue(args, '--alpha') ?? DECISION_RULE_V2.alpha);
  const power = Number(argValue(args, '--power') ?? 0.8);
  const needed = pairsNeeded({ effect, decisive, alpha, power });
  const atFloor = Math.floor(DECISION_RULE_V2.minPairs * decisive);
  return { effect, decisive, alpha, power, ...needed, atMinPairs: { pairs: DECISION_RULE_V2.minPairs, decisivePairs: atFloor, power: Number(signTestPower(atFloor, effect, alpha).toFixed(3)) } };
}

export async function main(argv: string[]) {
  const [command, ...args] = argv;
  if (!command || command === '--help' || command === '-h') { console.log(USAGE); return null; }
  const outArg = argValue(args, '--out');
  if (command === 'power') return powerCommand(args);
  if (command !== 'materialize' && !outArg) throw new Error('--out <dir> is required');
  const out = resolve(outArg ?? '.');
  if (command === 'plan') { const plan = await planCommand(args, out); return { out, points: plan.points.length, runs: plan.schedule.length, features: plan.features, ruleSha: plan.ruleSha }; }
  if (command === 'acts') { const report = await actsCommand(args, out); return { out, reads: report.reads, features: Object.values(report.features).map(({ feature, method, count, candidates, decision }) => ({ feature, method, count, candidates, decision })) }; }
  if (command === 'run') return runCommand(args, out);
  if (command === 'restore') return restoreCommand(out);
  if (command === 'materialize') return materializeCommand(args);
  if (command === 'kpi') return kpiCommand(out);
  if (command === 'pack') return packCommand(args, out);
  if (command === 'rate') return rateCommand(args, out);
  if (command === 'score') return scoreCommand(out);
  if (command === 'pack2') return pack2Command(args, out);
  if (command === 'rate2') return rate2Command(args, out);
  if (command === 'score2') return score2Command(out);
  console.log(USAGE);
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((result) => { if (result) console.log(JSON.stringify(result, null, 1)); }).catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
}
