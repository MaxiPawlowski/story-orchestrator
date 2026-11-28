// v3.0 66 stage 1: the product's own read path, loaded from src for the offline replay driver. The prompt comes from
// runSharedRead itself (a capturing model answers NO_DELTA), so the driver renders exactly what the product renders.

import { register } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { arcsAt, carriedEntities, entitiesShown, entriesAt, epistemicAt, epistemicSettled, firedAt, ledgerAt, ownOutput, readBefore, scopeKeysNear, stateAt, type MemoryEntryJson, type ReadSettings, type RecordedRead, type RecordedSession } from './memoryReplay.mts';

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
  readMemory: { entries: MemoryEntryJson[]; neighbours: boolean; keys: boolean; relations: boolean; acts: boolean } | null;
  deltasOnly?: boolean;
}

export interface BuiltRead { prompt: string; scope: string[]; window: { from: number; to: number }; messages: number }

export type Product = Awaited<ReturnType<typeof loadProduct>>;

export async function loadProduct() {
  register(pathToFileURL(join(ROOT, 'scripts/spike/typesafe/lib/loader.mts')).href);
  const load = (path: string) => import(pathToFileURL(join(ROOT, path)).href);
  const [engine, chatRows, sharedRead, scope, memory, promises, roster, parse, sources] = await Promise.all([
    load('src/engine/index.ts'), load('src/extraction/chatRows.ts'), load('src/extraction/sharedRead.ts'), load('src/extraction/scope.ts'),
    load('src/memory/index.ts'), load('src/memory/promises/state.ts'), load('src/runtime/roster.ts'), load('src/extraction/parse.ts'), load('src/extraction/scopeSources.ts'),
  ]);
  await Promise.all([load('src/engine/storyParser.ts').then((kit) => kit.loadStoryParser()), load('src/engine/validate/gameLayer.ts').then((kit) => kit.loadGameLayer())]);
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
      model: async () => ({ text: 'NO_DELTA', finish: 'stop' }),
      ask: { role: 'read', pass: 'read' },
    });
    return { prompt: result.audit.prompt, scope: result.audit.scope, window: result.audit.window, messages: window.messages.length };
  }

  const memberNames = (story: any): string[] => story.roster.flatMap((member: { id: string }) => roster.namesForRosterId(story, member.id));

  /** The held secrets as they stood at `boundary` (disclosures from rumors are not replayed). */
  const heldAt = (session: RecordedSession, boundary: number, ownBoundary = true) => {
    const story = parseStory(session.story);
    if (!session.settings.memory.epistemicLedgerCapable) return [];
    const knowledge = memory.withoutLapsedIntents(epistemicAt(session.memory.epistemic, boundary, { ownBoundary }), { boundary, derived: session.memory.derived });
    return memory.heldSecrets(knowledge, memberNames(story), []);
  };

  /**
   * Every input of one shared read, rebuilt from the recorded session as it stood at `state` (engine history), the stored
   * memory filtered to what existed at that boundary (writes, supersedes, retirements and derived removals undone).
   */
  function rebuildInputs(session: RecordedSession, state: Record<string, any>, window: { from: number; to: number }, scopeKeys: string[] | null, { settings = session.settings, exclude, startedAt }: { settings?: ReadSettings; exclude?: (row: MemoryEntryJson) => boolean; startedAt?: number } = {}): ReadInputs {
    const story = parseStory(session.story);
    const boundary = Number(state.boundary ?? 0);
    const entries = entriesAt(session.memory, boundary, exclude);
    const live = entries.filter((entry) => memory.isLive(entry));
    const facts = live.filter((entry) => entry.tier === 'facts').map((entry) => ({ text: entry.text, evidence: entry.evidence ?? '', importance: entry.importance ?? 1, boundary: entry.createdAt, messageId: entry.messageId }));
    const memorySettings = settings.memory;
    const on = memorySettings.enabled !== false;
    const arcs = memory.withoutExcludedThreads(arcsAt(session.memory.arcs, boundary), session.memory.derived.filter((record) => record.boundary <= boundary));
    const flags = { neighbours: on && memorySettings.neighbourRead !== false, keys: on && memorySettings.readKeys !== false, relations: on && memorySettings.relationRows !== false, acts: memorySettings.socialActs !== false };
    const resting = () => {
      const view = memory.sharedTierView(entries, heldAt(session, boundary, startedAt === undefined || epistemicSettled(session.calls, state as { at: number }, startedAt)), null);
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
      openPromises: promisesOn ? promises.openPromiseRefs(promises.rollbackPromises(session.promises, window.to + 1), (id: string) => roster.nameForRosterId(story, id)) : null,
      epistemicLedgerCapable: on && memorySettings.epistemicLedgerCapable === true,
      entities: memory.storyEntities(story, ledgerAt(session.memory.ledger, boundary), roster.rosterMemberName),
      readPrompt: { ...(settings.extraction.readLayout ? { readLayout: settings.extraction.readLayout } : {}), ...(settings.extraction.promiseAddressee === true ? { promiseAddressee: true } : {}) },
      readMemory: Object.values(flags).some(Boolean) ? { ...flags, entries: flags.neighbours ? resting() : [] } : null,
    };
  }

  /** A recorded read rebuilt from the state at its start (parity): its own writes undone, its recorded judge outcome replayed. */
  function readInputsFor(session: RecordedSession, read: RecordedRead): ReadInputs {
    const state = stateAt(session.history, { lastMessageId: read.messageId, at: read.startedAt });
    const inputs = rebuildInputs(session, state, read.window, [...new Set([...read.scope, ...read.judged])].sort(), { exclude: ownOutput(read, Number(state.boundary), session.reads), startedAt: read.startedAt });
    const prior = readBefore(session.reads, { at: read.at, to: read.window.to });
    return { ...inputs, judged: read.judged, entities: carriedEntities(prior ? entitiesShown(prior.prompt) : null, inputs.entities) };
  }

  /**
   * The read the product would send for an eval window: state once the window's last message is committed (plus the stability
   * lag), scope keys of the nearest recorded read. No judge is replayed, so judged keys are asked of the model.
   */
  function windowInputsFor(session: RecordedSession, window: { from: number; to: number }): ReadInputs {
    const lag = Math.max(0, Number(session.settings.extraction.stabilityLag ?? 1));
    const state = stateAt(session.history, { lastMessageId: window.to + lag });
    const inputs = rebuildInputs(session, state, window, scopeKeysNear(session.reads, { to: window.to }));
    const prior = readBefore(session.reads, { to: window.to + 1 });
    return { ...inputs, entities: carriedEntities(prior ? entitiesShown(prior.prompt) : null, inputs.entities) };
  }

  const parseRows = (raw: string) => {
    const parsed = parse.parseSharedReadResponse(parse.stripReasoningBlocks(raw), { qualityByKey: {} }, {});
    return [
      ...parsed.facts.map((fact: { text: string; type?: string; characterId?: string }) => ({ text: fact.text, tier: 'facts', type: fact.type ?? 'fact', characterId: fact.characterId, state: 'raw' as const })),
      ...parsed.memory.map((line: { text: string; tier: string; type: string; characterId?: string }) => ({ text: line.text, tier: line.tier, type: line.type, characterId: line.characterId, state: 'raw' as const })),
      ...parsed.epistemic.map((line: { tag: string; subject: string; content: string }) => ({ text: `${line.subject} ${line.content}`, tier: `epistemic:${line.tag}`, characterId: line.tag === 'hiding' ? line.subject : undefined, state: 'raw' as const })),
      ...parsed.arcs.map((line: { kind?: string; text: string }) => ({ text: line.text, tier: 'arc', type: line.kind, state: 'raw' as const })),
      ...parsed.ledger.map((line: { entity: string; field: string; value: string }) => ({ text: `${line.entity} ${line.field} ${line.value}`, tier: 'ledger', state: 'raw' as const })),
      ...parsed.rejected.map((line: { line: string; reason: string }) => ({ text: line.line, tier: 'rejected', type: line.reason, state: 'rejected' as const })),
    ];
  };

  return { parseStory, buildRead, rebuildInputs, readInputsFor, windowInputsFor, heldAt, parseRows, withoutSecrets: memory.withoutSecrets as (text: string, secrets: unknown[], member: string[] | null) => string };
}
