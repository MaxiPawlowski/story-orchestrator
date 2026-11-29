import { castCardName, type EngineState, type NormalizedStory } from "@engine/index";
import { beginRun, type RunGuard, type RunOwnership } from "./runToken";
import { fnv1a, storyRevision } from "./hash";
import { buildLoreRequests, loreCandidates, loreKey, loreTopK, pickLore, readLore, type LoreEntry, type LorePick } from "@judge/lore";
import { LORE_BUSY_MEMORY_MS, LORE_RETRY_FALLBACKS, LORE_RETRY_WAIT_MS, LORE_TIMEOUT_MS } from "@judge/policy";
import type { HostScannableEntry } from "@services/STAPI";
import type { WriteResult } from "@utils/writeResult";
import type { JudgeLane } from "@judge/lanes";
import type { JudgeRuntime } from "./judge";
import { excludedByTrigger, leftToScan, type ScanBufferView } from "./loreKeyMatch";
import { eligibleLoreMember, type LoreMember } from "@utils/wiCharacterFilter";
import { lexicalPlan, type LoreLexicalOptions } from "./loreLexicalPlan";
import { loreStateFields, loreStateTerms, type LoreState } from "@judge/loreState";
import { aliasEntities, aliasKeys } from "./loreAliases";
import { log } from "@utils/log";

export type LoreTrigger = "MESSAGE_SENT" | "GENERATION_STARTED";

export type { LoreLexicalOptions } from "./loreLexicalPlan";

export interface LoreSelectDeps {
  judge: () => JudgeRuntime | null;
  getStory: () => NormalizedStory | null;
  getState: () => EngineState | null;
  getWindow: () => Array<{ speaker: string; text: string }>;
  getChatId: () => string | null;
  getLastMessageId: () => number;
  getEntries: () => Promise<HostScannableEntry[]>;
  force: (entries: HostScannableEntry[]) => Promise<WriteResult<{ entries: number }>>;
  getScanBuffer?: (generationType?: string) => ScanBufferView | null;
  getDrafted?: () => string | null;
  getMember?: () => LoreMember;
  lexical?: () => LoreLexicalOptions;
  getPlayerTurn?: () => number | null;
  getUnknownNames?: () => Promise<string[]>;
  getLoreState?: () => Promise<LoreState | null>;
  aliases?: () => boolean;
  wait?: (ms: number) => Promise<void>;
  pathBudget?: () => number | null;
  now?: () => number;
  // Optional: an unwired caller never lapses.
  ownership: RunOwnership;
}

export interface CompleteLoreSelection {
  chatId: string;
  storyKey: string;
  messageId: number;
  picks: Array<{ world: string; uid: number }>;
  left: Array<{ world: string; uid: number }>;
}

export const loreStoryKey = (story: NormalizedStory): string => `${story.id ?? ""}@${storyRevision(story)}`;

export interface LoreSelection {
  trigger: LoreTrigger;
  cached: boolean;
  lexical?: true;
  picks: Array<{ world: string; uid: number; comment: string; p: number }>;
  left: Array<{ world: string; uid: number; comment: string; reason: "keyword" | "self" }>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

type Scored = LorePick[] | null;
type Asked = { scored: Scored; retry: boolean };
type Chunk = { entries: LoreEntry[] };

const within = <T,>(work: Array<Promise<T>>, ms: number): Promise<Array<T | null>> => new Promise((resolve) => {
  const slots: Array<T | null> = work.map(() => null);
  const timer = setTimeout(() => resolve([...slots]), Math.max(0, ms));
  void Promise.all(work.map((item, index) => item.then((value) => { slots[index] = value; }))).then(() => { clearTimeout(timer); resolve([...slots]); });
});

const sameBook = (left: string, right: string) => left.trim().toLowerCase() === right.trim().toLowerCase();

const fold = (text: string) => text.trim().toLowerCase();

const hostKeys = (host: HostScannableEntry | undefined): string[] => (Array.isArray(host?.key) ? host.key.filter((key): key is string => typeof key === "string") : []);

const rosterTerms = (story: NormalizedStory): string[] => (story.roster ?? []).flatMap((member) => [castCardName(member), ...(member.aliases ?? [])]);

export function memberNames(story: NormalizedStory, card: string | null): string[] {
  if (!card?.trim()) return [];
  const member = (story.roster ?? []).find((entry) => fold(castCardName(entry)) === fold(card));
  return [...new Set([card, ...(member ? [castCardName(member), ...(member.aliases ?? [])] : [])].filter((name) => name.trim()))];
}

const sceneParts = (story: NormalizedStory, state: LoreState | null) => (state
  ? { key: `:${fnv1a(JSON.stringify(state))}`, terms: loreStateTerms(state), fields: { state: loreStateFields(state) } }
  : { key: "", terms: rosterTerms(story), fields: {} });

const readState = async (read: LoreSelectDeps["getLoreState"]): Promise<LoreState | null> => (read ? read() : null);

const aliasedHosts = (byKey: ReadonlyMap<string, HostScannableEntry>, story: NormalizedStory, on: LoreSelectDeps["aliases"]) => {
  const entities = on?.() ? aliasEntities(story) : [];
  return (candidate: LoreEntry): HostScannableEntry | undefined => withAliases(byKey.get(loreKey(candidate)), entities);
};

const withAliases = (host: HostScannableEntry | undefined, entities: string[][]): HostScannableEntry | undefined => {
  const added = host && entities.length ? aliasKeys(hostKeys(host), entities) : [];
  return host && added.length ? { ...host, key: [...hostKeys(host), ...added] } : host;
};

// Force, never write: the only host effect is one WORLDINFO_FORCE_ACTIVATE for the
// next scan, so rollback has nothing to undo and a failure leaves ST's keyword scan as it was.
export class LoreSelector {
  private cache: { key: string; entries: HostScannableEntry[]; picks: LoreSelection["picks"]; left: LoreSelection["left"] } | null = null;
  private complete: CompleteLoreSelection | null = null;
  private scored: { key: string; p: Map<string, number | null> } | null = null;
  private turn: { key: string; deadline: number } | null = null;
  private busyAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly deps: LoreSelectDeps) {}

  active(): boolean {
    return Boolean(this.deps.judge()?.active("loreSelect") && this.deps.getStory()?.lore_select?.lorebooks.length);
  }

  completeSelection(): CompleteLoreSelection | null {
    return this.complete;
  }

  async select(trigger: LoreTrigger, generationType?: string): Promise<LoreSelection | null> {
    this.complete = null;
    const judge = this.deps.judge();
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const scope = story?.lore_select;
    const checkpoint = story && state ? story.checkpointById[state.activeCheckpointId] : null;
    if (!judge || !story || !scope?.lorebooks.length || !checkpoint || !this.active()) return null;
    // The story is part of the key, not only the chat, the message and the scope: the cached entry
    // holds ENTRIES PICKED for one story's checkpoint and window, and a chat that swapped to another
    // story with the same lore scope used to match the departed story's cache and force its picks
    // into the new story's next generation (matrix).
    const member = memberNames(story, this.deps.getDrafted?.() ?? null);
    const eligibility = this.deps.getMember?.() ?? { filename: null, tags: null };
    const memberKey = JSON.stringify(eligibility);
    const window = generationType === "swipe" ? this.deps.getWindow().slice(0, -1) : this.deps.getWindow();
    // Names four surfaces and this is one of them. force() pushes entries into the NEXT
    // generation, so a selection that outlives its chat seeds another chat prompt with this story
    // lore. Minted before the cache check, because the cached path forces too.
    const run = beginRun(this.deps.ownership);
    const messageId = this.deps.getLastMessageId();
    const chatId = this.deps.getChatId();
    const record = (picks: LoreSelection["picks"], left: LoreSelection["left"]) => {
      if (chatId !== null && run.stillOwns()) {
        this.complete = { chatId, storyKey: loreStoryKey(story), messageId, picks: picks.map(({ world, uid }) => ({ world, uid })), left: left.map(({ world, uid }) => ({ world, uid })) };
      }
    };
    const scannable = await this.deps.getEntries();
    const scene = sceneParts(story, await readState(this.deps.getLoreState));
    if (!run.stillOwns()) return null;
    if (this.deps.getMember && JSON.stringify(this.deps.getMember()) !== memberKey) return null;
    const sceneKey = `${chatId ?? ""}:${loreStoryKey(story)}:${messageId}:${JSON.stringify(scope)}:${checkpoint.id}:${fnv1a(JSON.stringify(window))}:${fnv1a(JSON.stringify(scannable))}`
      + scene.key;
    const buffer = this.deps.getScanBuffer?.(generationType) ?? null;
    const key = `${sceneKey}:${generationType ?? ""}:${member.join("|")}:${memberKey}:${buffer?.injected ?? ""}`;
    if (this.cache?.key === key) {
      const { picks: cached, left: cachedLeft } = this.cache;
      if (!(await this.forced(this.cache.entries, run))) return null;
      record(cached, cachedLeft);
      return { trigger, cached: true, picks: cached, left: cachedLeft };
    }
    const books = [...new Set(scannable.map((entry) => entry.world))].filter((world) => scope.lorebooks.some((name) => sameBook(name, world)));
    const byKey = new Map(scannable.map((entry) => [`${entry.world}.${entry.uid}`, entry]));
    const aliased = aliasedHosts(byKey, story, this.deps.aliases);
    const candidates = loreCandidates(
      scannable.map((entry): LoreEntry => ({
        world: entry.world,
        uid: entry.uid,
        comment: String(entry.comment ?? ""),
        content: String(entry.content ?? ""),
        ...(entry.disable ? { disable: true } : {}),
        ...(entry.constant ? { constant: true } : {})
      })),
      books,
    );
    if (!candidates.length) return null;
    const left: LoreSelection["left"] = [];
    const rated = candidates.filter((candidate) => {
      const host = aliased(candidate);
      if (host && !eligibleLoreMember(host.characterFilter, eligibility)) return false;
      if (host && excludedByTrigger(host, buffer?.trigger)) return false;
      const reason = host ? leftToScan(host, buffer, member) : null;
      if (reason) left.push({ world: candidate.world, uid: candidate.uid, comment: candidate.comment, reason });
      return reason === null;
    });
    const pickScope = { ...(scope.top_k !== undefined ? { topK: scope.top_k } : {}), ...(scope.min_p !== undefined ? { minP: scope.min_p } : {}) };
    const plan = await lexicalPlan({
      options: this.deps.lexical?.(), rated, candidates, window, terms: scene.terms, sceneKey, playerTurn: this.deps.getPlayerTurn?.() ?? null,
      keysOf: (candidate) => hostKeys(aliased(candidate)), unknown: this.deps.getUnknownNames,
      holdParts: () => [String(chatId), loreStoryKey(story), JSON.stringify(scope), checkpoint.id, fnv1a(JSON.stringify(scannable))],
    });
    if (!run.stillOwns()) return null;
    const known = new Map(this.scored?.key === plan.scoreKey ? this.scored.p : []);
    plan.prefilter(known);
    const chunks = buildLoreRequests(rated.filter((candidate) => !known.has(loreKey(candidate))),
      { checkpointName: checkpoint.name, objective: checkpoint.objective, window, ...scene.fields });
    const ask = async (chunk: (typeof chunks)[number], lane: JudgeLane = "path") => {
      const result = await judge.ask("lore", chunk.request, {
        timeoutMs: LORE_TIMEOUT_MS,
        lane,
        summarize: (answers): Record<string, number | string> => ({
          trigger,
          ...Object.fromEntries((answers ? pickLore(readLore(answers, chunk.entries), pickScope) : []).map((pick) => [pick.entry.comment || `${pick.entry.world}.${pick.entry.uid}`, pick.p]))
        }),
      });
      const retry = !result.answers && LORE_RETRY_FALLBACKS.includes(result.fallback ?? "");
      if (retry && run.stillOwns()) this.busyAt = this.now();
      return { scored: result.answers ? readLore(result.answers, chunk.entries) : null, retry };
    };
    const budget = this.deps.pathBudget?.() ?? null;
    const turnKey = `${chatId ?? ""}:${this.deps.getPlayerTurn?.() ?? messageId}:${checkpoint.id}:${fnv1a(JSON.stringify(scope))}`;
    const answered = budget === null ? await this.askAll(chunks, ask, judge, run) : await this.askWithin(chunks, ask, judge, run, { budget, turnKey, scoreKey: plan.scoreKey });
    const fallback = plan.fallback(loreTopK(pickScope), chunks.length > 0 && answered.every((scored) => scored === null));
    if (fallback) return this.lexicalFallback(fallback, byKey, run, memberKey, trigger, left);
    answered.forEach((scored, index) => {
      if (!scored) return;
      const p = new Map(scored.map((pick) => [loreKey(pick.entry), pick.p]));
      for (const asked of chunks[index].entries) known.set(loreKey(asked), p.get(loreKey(asked)) ?? null);
    });
    if (run.stillOwns()) this.scored = { key: plan.scoreKey, p: known };
    const picked: LorePick[] = pickLore(rated.flatMap((candidate) => {
      const p = known.get(loreKey(candidate));
      return typeof p === "number" ? [{ entry: candidate, p: plan.adjust(candidate, p) }] : [];
    }), pickScope, plan.tiebreak);
    if (this.deps.getMember && JSON.stringify(this.deps.getMember()) !== memberKey) return null;
    const entries = picked.flatMap((pick) => byKey.get(`${pick.entry.world}.${pick.entry.uid}`) ?? []);
    const picks = picked.map((pick) => ({ world: pick.entry.world, uid: pick.entry.uid, comment: pick.entry.comment, p: pick.p }));
    const everyAnswered = rated.every((candidate) => known.has(loreKey(candidate)));
    if (run.stillOwns() && everyAnswered) this.cache = { key, entries, picks, left };
    if (!(await this.forced(entries, run))) return null;
    if (everyAnswered) record(picks, left);
    return { trigger, cached: false, picks, left };
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private async askAll<C extends Chunk>(chunks: C[], ask: (chunk: C, lane?: JudgeLane) => Promise<Asked>, judge: JudgeRuntime, run: RunGuard): Promise<Scored[]> {
    const first = await Promise.all(chunks.map((chunk) => ask(chunk)));
    const missed = first.some((outcome) => outcome.retry);
    const cooling = missed ? judge.coolingFor() : 0;
    const retry = missed && cooling <= LORE_RETRY_WAIT_MS && run.stillOwns();
    if (retry && cooling > 0) await (this.deps.wait ?? sleep)(cooling);
    return Promise.all(first.map(async (outcome, index) => (outcome.retry && retry && run.stillOwns() ? (await ask(chunks[index])).scored : outcome.scored)));
  }

  private async askWithin<C extends Chunk>(chunks: C[], ask: (chunk: C, lane?: JudgeLane) => Promise<Asked>, judge: JudgeRuntime, run: RunGuard,
    turn: { budget: number; turnKey: string; scoreKey: string }): Promise<Scored[]> {
    const started = this.now();
    const quiet = started - this.busyAt >= LORE_BUSY_MEMORY_MS;
    if (this.turn?.key !== turn.turnKey) this.turn = { key: turn.turnKey, deadline: started + turn.budget };
    const deadline = this.turn.deadline;
    const pending = chunks.map((chunk) => ask(chunk));
    const first = await within(pending, deadline - started);
    const later = (index: number, work: Promise<Asked>) => void work.then((outcome) => this.landLate(turn.scoreKey, chunks[index], outcome.scored, run))
      .catch((error: unknown) => log.warn("lore select: a late judge answer could not be kept", error));
    first.forEach((outcome, index) => { if (outcome === null) later(index, pending[index]); });
    const missed = first.flatMap((outcome, index) => (outcome?.retry ? [index] : []));
    const cooling = missed.length ? judge.coolingFor() : 0;
    const onPath = quiet && missed.length > 0 && cooling <= LORE_RETRY_WAIT_MS && deadline - this.now() > cooling && run.stillOwns();
    if (!onPath) {
      missed.forEach((index) => later(index, (this.deps.wait ?? sleep)(cooling).then(() => ask(chunks[index], "background"))));
      return first.map((outcome) => outcome?.scored ?? null);
    }
    if (cooling > 0) await (this.deps.wait ?? sleep)(cooling);
    const retried = missed.map((index) => ask(chunks[index]));
    const second = await within(retried, deadline - this.now());
    second.forEach((outcome, position) => { if (outcome === null) later(missed[position], retried[position]); });
    return first.map((outcome, index) => {
      const position = missed.indexOf(index);
      return position >= 0 ? second[position]?.scored ?? null : outcome?.scored ?? null;
    });
  }

  private landLate(scoreKey: string, chunk: Chunk, scored: Scored, run: RunGuard) {
    if (!scored || !run.stillOwns()) return;
    const p = new Map(scored.map((pick) => [loreKey(pick.entry), pick.p]));
    const known = this.scored?.key === scoreKey ? this.scored.p : new Map<string, number | null>();
    for (const asked of chunk.entries) known.set(loreKey(asked), p.get(loreKey(asked)) ?? null);
    this.scored = { key: scoreKey, p: known };
  }

  // Matrix. The force is the only write on this path and its result used to be
  // discarded, so a host that refused it still produced a selection the caller treated as applied —
  // the prompt then carried ST's ordinary keyword scan and nothing said why. Nothing to force is
  // not a failure; a refused force is, and this says so. The token check lives here rather than at
  // the call sites because this is where the write is.
  private async lexicalFallback(fallback: LoreEntry[], byKey: Map<string, HostScannableEntry>, run: RunGuard, memberKey: string, trigger: LoreTrigger,
    left: LoreSelection["left"]): Promise<LoreSelection | null> {
    if (this.deps.getMember && JSON.stringify(this.deps.getMember()) !== memberKey) return null;
    if (!(await this.forced(fallback.flatMap((entry) => byKey.get(loreKey(entry)) ?? []), run))) return null;
    return { trigger, cached: false, lexical: true, picks: fallback.map((entry) => ({ world: entry.world, uid: entry.uid, comment: entry.comment, p: 0 })), left };
  }

  private async forced(entries: HostScannableEntry[], run: RunGuard): Promise<boolean> {
    if (!run.stillOwns()) return false;
    if (!entries.length) return true;
    return (await this.deps.force(entries)).ok;
  }
}
