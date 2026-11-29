// v3.0 66 stage 1: the product's own read path, loaded from src for the offline replay driver. The prompt comes from
// runSharedRead itself (a capturing model answers NO_DELTA), so the driver renders exactly what the product renders.

import { register } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { arcsBefore, entriesBefore, windowStartAt, epistemicBefore, firedAt, ledgerBefore, scopeKeysNear, stateAt, storeClock, windowReadAt, type MemoryEntryJson, type ReadSettings, type RecordedRead, type RecordedSession, type StoreClock } from './memoryReplay.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export interface ReadInputs {
  story: unknown;
  state: Record<string, any>;
  window: { from: number; to: number };
  chat: unknown[];
  scopeKeys: string[] | null;
  judged?: string[];
  facts: Array<{ text: string; evidence: string; importance: number; boundary: number; messageId?: number }>;
  firedTransitions: unknown[];
  openArcs: string[];
  openPromises: Array<{ id: string; promisee: string; quote: string }> | null;
  epistemicLedgerCapable: boolean;
  entities: string[];
  readPrompt: { readLayout?: string; promiseAddressee?: boolean };
  readMemory: { entries: MemoryEntryJson[]; neighbours: boolean; keys: boolean; relations: boolean; acts: boolean; durable?: boolean; focused?: boolean } | null;
  deltasOnly?: boolean;
}

export interface BuiltRead { prompt: string; scope: string[]; window: { from: number; to: number }; messages: number }

export type Product = Awaited<ReturnType<typeof loadProduct>>;

export type WindowContext = 'start' | 'end';

export async function loadProduct() {
  register(pathToFileURL(join(ROOT, 'scripts/spike/typesafe/lib/loader.mts')).href);
  const load = (path: string) => import(pathToFileURL(join(ROOT, path)).href);
  const [engine, chatRows, sharedRead, scope, memory, promises, roster, parse, sources, words, evidence] = await Promise.all([
    load('src/engine/index.ts'), load('src/extraction/chatRows.ts'), load('src/extraction/sharedRead.ts'), load('src/extraction/scope.ts'),
    load('src/memory/index.ts'), load('src/memory/promises/state.ts'), load('src/runtime/roster.ts'), load('src/extraction/parse.ts'), load('src/extraction/scopeSources.ts'),
    load('src/memory/words.ts'), load('src/extraction/evidence.ts'),
  ]);
  await Promise.all([load('src/engine/storyParser.ts').then((kit) => kit.loadStoryParser()), load('src/engine/validate/gameLayer.ts').then((kit) => kit.loadGameLayer()), load('src/memory/cleanContract.ts').then((kit) => kit.loadCleanText())]);
  const storyCache = new WeakMap<object, any>();
  const parseStory = (raw: unknown) => {
    const key = raw as object;
    if (!storyCache.has(key)) storyCache.set(key, engine.parseStoryOrThrow(raw));
    return storyCache.get(key);
  };

  const scopeFor = (story: any, state: Record<string, any>, keys: string[] | null) => {
    if (!keys) return scope.deriveScope(story, state.activeCheckpointId, state.blackboard, [], {});
    const uncapped = sources.SCOPE_SOURCES.map((source: object) => ({ ...source, cap: null }));
    const hinted = scope.deriveScopeWithSources(story, state.activeCheckpointId, state.blackboard, [], {}, uncapped).scope;
    const byKey = new Map<string, unknown>(scope.deriveFullScope(story, state.blackboard).map((entry: { key: string }) => [entry.key, entry]));
    for (const entry of hinted) byKey.set(entry.key, { key: entry.key, quality: entry.quality, hints: entry.hints });
    return keys.map((key) => byKey.get(key)).filter(Boolean);
  };

  /** The typed judge as recorded: it answered exactly these keys (no delta is replayed; only the residual scope matters here). */
  const replayedJudge = (keys: readonly string[]) => async ({ qualities }: { qualities: Array<{ key: string }> }) =>
    ({ deltas: [], answered: qualities.map((quality) => quality.key).filter((key) => keys.includes(key)), model: 'replay', confidences: {} });

  async function buildRead(inputs: ReadInputs): Promise<BuiltRead> {
    const { result, window } = await productRead(inputs, async () => ({ text: 'NO_DELTA', finish: 'stop' }));
    return { prompt: result.audit.prompt, scope: result.audit.scope, window: result.audit.window, messages: window.messages.length };
  }

  /** The product read end to end with a given model (K4a parity: `memory.focusedPasses` makes its own three calls). */
  async function runRead(inputs: ReadInputs, model: (prompt: string) => Promise<{ text: string; finish: string }>) {
    const { result } = await productRead(inputs, model);
    return { prompt: result.audit.prompt as string, answer: result.audit.rawResponse as string, passes: (result.audit.focusedPasses ?? []) as Array<{ pass: string; rawResponse: string }> };
  }

  async function productRead(inputs: ReadInputs, model: (prompt: string) => Promise<{ text: string; finish: string }>) {
    const story = parseStory(inputs.story);
    const window = chatRows.windowOf(inputs.chat, inputs.window.from, inputs.window.to);
    const qualities = scopeFor(story, inputs.state, inputs.scopeKeys);
    const result = await sharedRead.runSharedRead({
      story, state: inputs.state, priority: 1, reason: 'replay', window, scope: qualities,
      firedTransitions: inputs.firedTransitions, facts: inputs.facts, openArcs: inputs.openArcs, openPromises: inputs.openPromises,
      epistemicLedgerCapable: inputs.epistemicLedgerCapable, entities: inputs.entities,
      ...(Object.keys(inputs.readPrompt).length ? { readPrompt: inputs.readPrompt } : {}),
      ...(inputs.deltasOnly ? { deltasOnly: true } : {}),
      readMemory: inputs.readMemory,
      ...(inputs.judged?.length ? { judgeTyped: replayedJudge(inputs.judged) } : {}),
      model: async (prompt: string) => model(prompt),
      ask: { role: 'read', pass: 'read' },
    });
    return { result, window };
  }

  const memberNames = (story: any): string[] => story.roster.flatMap((member: { id: string }) => roster.namesForRosterId(story, member.id));

  const sourcedEarlier = (messageId: unknown, before: number) => typeof messageId !== 'number' || messageId < before;

  const clocks = new WeakMap<RecordedSession, StoreClock>();
  const clockOf = (session: RecordedSession) => {
    if (!clocks.has(session)) clocks.set(session, storeClock(session));
    return clocks.get(session) as StoreClock;
  };

  /** The held secrets as they stood at time `t`, with intents lapsed by `boundary` (disclosures from rumors are not replayed). */
  const heldAt = (session: RecordedSession, boundary: number, t: number = clockOf(session).boundaryAt(boundary + 1) - 1, sourcedBefore = Infinity) => {
    const story = parseStory(session.story);
    if (!session.settings.memory.epistemicLedgerCapable) return [];
    const standing = epistemicBefore(session.memory.epistemic, clockOf(session), t).filter((row) => sourcedEarlier(row.messageId, sourcedBefore));
    const knowledge = memory.withoutLapsedIntents(standing, { boundary, derived: session.memory.derived });
    return memory.heldSecrets(knowledge, memberNames(story), []);
  };

  const ledgerLines = new WeakMap<RecordedRead, Array<{ entity: string }>>();
  const ledgerOf = (read: RecordedRead) => {
    if (!ledgerLines.has(read)) ledgerLines.set(read, read.rawResponse ? parse.parseSharedReadResponse(parse.stripReasoningBlocks(read.rawResponse), { qualityByKey: {} }, {}).ledger : []);
    return ledgerLines.get(read) as Array<{ entity: string }>;
  };

  /**
   * Ledger entity names in the order they reached the store before `t`: stored rows by the store clock, plus the ledger lines of every
   * audit applied before `t` (a row a later rollback or cap removed leaves no stored trace, but its audit still names the entity).
   */
  const ledgerNamesBefore = (session: RecordedSession, clock: StoreClock, t: number) => [
    ...session.reads.filter((read) => read.at < t).flatMap((read) => ledgerOf(read).map((line) => ({ entity: line.entity, at: read.at, rank: 0 }))),
    ...ledgerBefore(session.memory.ledger, clock, t).map((row) => ({ entity: String(row.entity ?? ''), at: clock.ledgerAt(row), rank: 1 })),
  ].sort((a, b) => a.at - b.at || a.rank - b.rank);

  /**
   * Every input of one shared read, rebuilt from the recorded session as it stood at time `t`: engine `state` from the history,
   * the store replayed to `t` by the store clock (66 K5: each write dated by the call that made it). `sourcedBefore` also drops
   * every row, arc, knowledge row and promise sourced at or after that message (66 instrument fix: no context from the window).
   */
  function rebuildInputs(session: RecordedSession, state: Record<string, any>, window: { from: number; to: number }, scopeKeys: string[] | null, t: number, { settings = session.settings, sourcedBefore = Infinity }: { settings?: ReadSettings; sourcedBefore?: number } = {}): ReadInputs {
    const story = parseStory(session.story);
    const boundary = Number(state.boundary ?? 0);
    const clock = clockOf(session);
    const entries = entriesBefore(session.memory, clock, t).filter((entry) => sourcedEarlier(entry.messageId, sourcedBefore));
    const memorySettings = settings.memory;
    const heard = memorySettings.rowAudience === true ? memory.audienceRows(entries, null) : entries;
    const live = heard.filter((entry) => memory.isLive(entry));
    const facts = live.filter((entry) => entry.tier === 'facts').map((entry) => ({ text: entry.text, evidence: entry.evidence ?? '', importance: entry.importance ?? 1, boundary: entry.createdAt, messageId: entry.messageId }));
    const on = memorySettings.enabled !== false;
    const standingArcs = arcsBefore(session.memory.arcs, clock, t).filter((arc) => sourcedEarlier(arc.openedMessageId, sourcedBefore)).map((arc) => {
      if (sourcedEarlier(arc.resolvedMessageId, sourcedBefore)) return arc;
      const { resolvedAt: _at, resolvedMessageId: _id, resolvedBy: _by, ...rest } = arc;
      return { ...rest, status: 'open' } as typeof arc;
    });
    const arcs = memory.withoutExcludedThreads(standingArcs, session.memory.derived.filter((record) => clock.derivedAt(record) < t));
    const flags = { neighbours: on && memorySettings.neighbourRead !== false, keys: on && memorySettings.readKeys !== false, relations: on && memorySettings.relationRows !== false, acts: memorySettings.socialActs !== false };
    const resting = () => {
      const view = memory.sharedTierView(heard, heldAt(session, boundary, t, sourcedBefore), null);
      return view.entries.filter((entry: { id: string }) => !view.withheld.has(entry.id));
    };
    const promisesOn = Boolean(session.promises) && memorySettings.promises !== false;
    return {
      story: session.story,
      state,
      window,
      chat: session.chat,
      scopeKeys,
      facts,
      firedTransitions: firedAt(session.history, boundary),
      openArcs: on ? memory.openArcTexts(arcs, memory.ARC_OPEN_INJECT_LIMIT) : [],
      openPromises: promisesOn ? promises.openPromiseRefs(promises.rollbackPromises(session.promises, Math.min(window.to + 1, sourcedBefore)), (id: string) => roster.nameForRosterId(story, id)) : null,
      epistemicLedgerCapable: on && memorySettings.epistemicLedgerCapable === true,
      entities: memory.storyEntities(story, ledgerNamesBefore(session, clock, t), roster.rosterMemberName),
      readPrompt: { ...(settings.extraction.readLayout ? { readLayout: settings.extraction.readLayout } : {}), ...(settings.extraction.promiseAddressee === true ? { promiseAddressee: true } : {}) },
      readMemory: Object.values(flags).some(Boolean) ? { ...flags, entries: flags.neighbours ? resting() : [] } : null,
    };
  }

  /** A recorded read rebuilt from the state at its start (parity): the store replayed to that moment, its recorded judge outcome replayed. */
  function readInputsFor(session: RecordedSession, read: RecordedRead): ReadInputs {
    const state = stateAt(session.history, { lastMessageId: read.messageId, at: read.startedAt });
    const inputs = rebuildInputs(session, state, read.window, [...new Set([...read.scope, ...read.judged])].sort(), read.startedAt);
    return { ...inputs, judged: read.judged };
  }

  /**
   * The read the product would send for an eval window. `start` (default, 66 instrument fix): store, arcs, canon, knowledge and
   * engine state as they stood before any recorded read saw the window's first message, and nothing sourced inside the window.
   * `end` (stage 0-2 runs): state once the window's last message is committed (plus the stability lag), which already held rows
   * written from the window itself. Scope keys of the nearest recorded read; no judge is replayed, so judged keys are asked.
   */
  function windowInputsFor(session: RecordedSession, window: { from: number; to: number }, { context = 'start' }: { context?: WindowContext } = {}): ReadInputs {
    const lag = Math.max(0, Number(session.settings.extraction.stabilityLag ?? 1));
    const end = stateAt(session.history, { lastMessageId: window.to + lag });
    const endAt = windowReadAt(session, end as { boundary: number });
    if (context === 'end') return rebuildInputs(session, end, window, scopeKeysNear(session.reads, { to: window.to }), endAt);
    const t = windowStartAt(session, window, endAt);
    const state = stateAt(session.history, { lastMessageId: window.to + lag, at: t });
    return rebuildInputs(session, state, window, scopeKeysNear(session.reads, { to: window.to, at: t }), t, { sourcedBefore: window.from });
  }

  /** The held list as text (holder, kept from, content) for a re-ask prompt: the protecting epistemic rows standing at time `t`. */
  const heldListAt = (session: RecordedSession, boundary: number, t: number) => {
    if (!session.settings.memory.epistemicLedgerCapable) return [];
    const standing = memory.withoutLapsedIntents(epistemicBefore(session.memory.epistemic, clockOf(session), t), { boundary, derived: session.memory.derived });
    return memory.activeEpistemic(standing).filter(memory.protectsSecret)
      .map((row: { subject: string; hiddenFrom?: string; content: string }) => ({ holder: row.subject, ...(row.hiddenFrom ? { hiddenFrom: row.hiddenFrom } : {}), content: row.content }));
  };

  const parseRows = (raw: string, options: { durableField?: boolean } = {}) => {
    const parsed = parse.parseSharedReadResponse(parse.stripReasoningBlocks(raw), { qualityByKey: {} }, {}, options);
    return [
      ...parsed.facts.map((fact: { text: string; type?: string; characterId?: string }) => ({ text: fact.text, tier: 'facts', type: fact.type ?? 'fact', characterId: fact.characterId, state: 'raw' as const })),
      ...parsed.memory.map((line: { text: string; tier: string; type: string; characterId?: string }) => ({ text: line.text, tier: line.tier, type: line.type, characterId: line.characterId, state: 'raw' as const })),
      ...parsed.epistemic.map((line: { tag: string; subject: string; content: string }) => ({ text: `${line.subject} ${line.content}`, tier: `epistemic:${line.tag}`, characterId: line.tag === 'hiding' ? line.subject : undefined, state: 'raw' as const })),
      ...parsed.arcs.map((line: { kind?: string; text: string }) => ({ text: line.text, tier: 'arc', type: line.kind, state: 'raw' as const })),
      ...parsed.ledger.map((line: { entity: string; field: string; value: string }) => ({ text: `${line.entity} ${line.field} ${line.value}`, tier: 'ledger', state: 'raw' as const })),
      ...parsed.rejected.map((line: { line: string; reason: string }) => ({ text: line.line, tier: 'rejected', type: line.reason, state: 'rejected' as const })),
    ];
  };

  /** The chat messages a summary write drew on (the last `size` up to its message), rendered as a read transcript. */
  const transcriptAt = (session: RecordedSession, to: number, size: number): string =>
    chatRows.windowOf(session.chat, Math.max(0, to - size + 1), to).messages.map((message: { index: number; speaker: string; text: string }) => `[${message.index}] ${message.speaker}: ${message.text}`).join('\n');

  /** Privacy-read items as held secrets: the content words left once every cast and named-person word is stripped (no knower: kept from all). */
  const heldFromItems = (session: RecordedSession, items: ReadonlyArray<{ holder: string; hiddenFrom?: string; content: string }>) => {
    const names = new Set([...memberNames(parseStory(session.story)), ...items.flatMap((item) => [item.holder, item.hiddenFrom ?? ''])].flatMap((name) => [...words.contentWords(name)]));
    return items.flatMap((item, at) => {
      const kept = new Set([...words.contentWords(item.content)].filter((word) => !names.has(word)));
      return kept.size < words.RESTATE_MIN_SHARED_WORDS ? [] : [{ entryId: `privacy-${at}`, phrasings: [kept], knowers: new Set<string>(), onlyFrom: null }];
    });
  };

  /**
   * K2s input: the shared rows a summary write at time `t` may draw on: live, untagged, not a summary or epistemic row, sourced in the
   * write's last `size` messages, with the resting filter of the held set at that write applied (withheld rows left out).
   */
  const restingRowsAt = (session: RecordedSession, boundary: number, t: number, to: number, size: number): string[] => {
    const rows = entriesBefore(session.memory, clockOf(session), t).filter((entry) => memory.isLive(entry) && !entry.characterId
      && !['short_term', 'scene_history'].includes(entry.tier) && !entry.tier.startsWith('epistemic')
      && typeof entry.messageId === 'number' && entry.messageId > to - size && entry.messageId <= to);
    const view = memory.sharedTierView(rows, heldAt(session, boundary, t), null);
    return view.entries.filter((entry: { id: string }) => !view.withheld.has(entry.id)).map((entry: { text: string }) => entry.text);
  };

  return { parseStory, buildRead, runRead, transcriptAt, heldFromItems, restingRowsAt, sources: evidence.evidenceSources as (quote: string, messages: ReadonlyArray<{ messageId: number; text: string; isUser: boolean }>) => number[], rebuildInputs, readInputsFor, windowInputsFor, heldAt, heldListAt, clockOf, parseRows, clean: parse.stripReasoningBlocks as (raw: string) => string, keptFrom: memory.keptFrom as (text: string, secrets: unknown[], member: string[] | null) => boolean, withoutSecrets: memory.withoutSecrets as (text: string, secrets: unknown[], member: string[] | null) => string };
}
