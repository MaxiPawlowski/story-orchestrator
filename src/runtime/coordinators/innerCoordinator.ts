import { agencyForCheckpoint, decisiveActFor, openPhase, renderAgencyPolicy, type EngineState, type NormalizedStory } from "@engine/index";
import { askText, type ModelCall } from "@extraction/modelRoute";
import { stripChannelNoise } from "@extraction/parse";
import type { InnerBeat } from "@memory/index";
import { freshBeat, playerLineId, pushBeat, turnAnchor } from "@memory/innerRender";
import {
  beatRepair, beatViolation, INNER_BEAT_MAX_TOKENS, INNER_BEAT_REPAIR, INNER_RECENT_BEATS, OPEN_STRETCH_SCENE, parseInnerBeat, renderInnerBeatPrompt,
  type BeatRules, type BeatViolation, type ParsedInnerBeat,
} from "@memory/innerBeat";
import { castCardName } from "@engine/castNames";
import { nameMatcher } from "@talk/aliases";
import { buildCandidates } from "@talk/index";
import { likelyNextSpeakers } from "@talk/nextSpeakers";
import { beginRun, type RunGuard, type RunOwnership } from "../runToken";
import { playerTurnsInCheckpoint } from "../stretchTurns";
import type { InnerFanOut } from "../types";

export const INNER_ROUND_MEMBERS: Record<InnerFanOut, number> = { lead: 2, top2: 3 };
export const innerCallsPerTurn = (fanOut: InnerFanOut): number => INNER_ROUND_MEMBERS[fanOut] + 1;
export const INNER_WINDOW_MESSAGES = 8;
export const INNER_STALE_PREFETCH_MS = 3000;

export interface InnerWindowMessage {
  speaker: string;
  text: string;
  isUser: boolean;
}

export interface InnerCoordinatorDeps {
  getStory: () => NormalizedStory | null;
  getState: () => EngineState | null;
  model: ModelCall;
  ownership: RunOwnership;
  fanOut: () => InnerFanOut;
  chatId: () => string | null;
  chatRows: () => unknown[];
  window: (from: number, to: number) => InnerWindowMessage[];
  group: () => boolean;
  enabledIds: () => string[];
  lastSpeaker: () => string | null;
  privateRows: (rosterId: string) => string;
  steering: () => string;
  getBeats: () => InnerBeat[] | undefined;
  setBeats: (next: InnerBeat[]) => void;
  persist: () => Promise<void>;
  journal: (summary: string, note?: string) => void;
  waitOnce?: () => boolean;
  decisiveAct?: () => boolean;
  now?: () => number;
}

type Row = { is_user?: boolean; is_system?: boolean; name?: string } | null | undefined;

const VIOLATION_NOTE: Record<BeatViolation, string> = {
  "first-person": "the narrator's beat was in the first person",
  "names-member": "the narrator's beat named a character who speaks for themselves",
  repeats: "the beat repeated a recent move",
};

const turnKey = (chatId: string | null, rows: unknown[]) => {
  const lastUser = (rows as Row[]).map((row) => Boolean(row?.is_user)).lastIndexOf(true);
  return `${chatId ?? ""}:${lastUser}`;
};

const draftAnchor = (rows: unknown[], memberName: string | undefined): number => {
  const newest = rows.length - 1;
  const row = rows[newest] as Row;
  return row && !row.is_user && memberName !== undefined && row.name === memberName ? newest - 1 : newest;
};

export class InnerCoordinator {
  private spent = { key: "", calls: 0 };
  private drafted = { key: "", members: new Set<string>() };
  private inflight = new Map<string, { work: Promise<unknown>; at: number }>();

  constructor(private readonly deps: InnerCoordinatorDeps) {}

  candidates(story: NormalizedStory, state: EngineState, exclude: ReadonlySet<string> = new Set()): string[] {
    if (!this.deps.group()) return [];
    const control = story.checkpointById[state.activeCheckpointId]?.talk_control ?? {};
    const pool = buildCandidates(control, story.roster, this.deps.enabledIds()).filter((candidate) => !exclude.has(candidate.rosterId));
    return likelyNextSpeakers(control, pool, this.deps.lastSpeaker(), INNER_ROUND_MEMBERS[this.deps.fanOut()]).map((candidate) => candidate.rosterId);
  }

  private budget(key: string): number {
    if (this.spent.key !== key) this.spent = { key, calls: 0 };
    return innerCallsPerTurn(this.deps.fanOut()) - this.spent.calls;
  }

  private async ask(prompt: string, signal: AbortSignal): Promise<string> {
    this.spent.calls += 1;
    return stripChannelNoise(await askText(this.deps.model, prompt, { role: "inner", pass: "inner", maxTokens: INNER_BEAT_MAX_TOKENS, signal }));
  }

  private rules(story: NormalizedStory, rosterId: string): BeatRules & { voiced: string[] } {
    const member = story.roster.find((entry) => entry.id === rosterId);
    const narrator = member?.view === "omniscient";
    const enabled = this.deps.enabledIds();
    const voiced = narrator ? story.roster.filter((entry) => entry.id !== rosterId && enabled.includes(entry.id)) : [];
    const chatId = this.deps.chatId() ?? "";
    const recentBeats = (this.deps.getBeats() ?? []).filter((beat) => beat.memberId === rosterId && beat.chatId === chatId)
      .slice(-INNER_RECENT_BEATS).map((beat) => beat.beat);
    const namesMember = voiced.length
      ? nameMatcher(voiced.map((entry) => ({ rosterId: entry.id, name: castCardName(entry), weight: 1, ...(entry.aliases?.length ? { aliases: entry.aliases } : {}) })))
      : () => [];
    return { narrator, namesMember, recentBeats, voiced: voiced.map(castCardName) };
  }

  private async beatFor(
    story: NormalizedStory, state: EngineState, rosterId: string, anchor: number, signal: AbortSignal, key: string, repair = true,
  ): Promise<ParsedInnerBeat | BeatViolation | null> {
    const member = story.roster.find((entry) => entry.id === rosterId);
    const checkpoint = story.checkpointById[state.activeCheckpointId];
    const rules = this.rules(story, rosterId);
    const prompt = renderInnerBeatPrompt({
      storyTitle: story.title,
      memberName: member?.name ?? rosterId,
      ...(member?.role ? { memberRole: member.role } : {}),
      checkpointName: checkpoint?.name ?? state.activeCheckpointId,
      objective: openPhase(checkpoint, checkpoint?.stretch ? playerTurnsInCheckpoint(state, this.deps.chatRows()) : 0) ? OPEN_STRETCH_SCENE : checkpoint?.objective ?? "",
      agency: renderAgencyPolicy(agencyForCheckpoint(story, state.activeCheckpointId)),
      steering: this.deps.steering(),
      privateRows: this.deps.privateRows(rosterId),
      window: this.deps.window(Math.max(0, anchor - INNER_WINDOW_MESSAGES + 1), anchor).map(({ speaker, text }) => ({ speaker, text })),
      ...(rules.narrator ? { narrator: true, selfVoiced: rules.voiced } : {}),
      ...(rules.recentBeats.length ? { recentBeats: rules.recentBeats } : {}),
      ...(this.deps.decisiveAct?.() && decisiveActFor(story, checkpoint) === "player" ? { decisive: true } : {}),
    });
    const judged = (parsed: ParsedInnerBeat | null) => (parsed ? beatViolation(parsed.beat, rules) ?? parsed : null);
    const first = judged(parseInnerBeat(await this.ask(prompt, signal)));
    if ((first && typeof first !== "string") || !repair || this.budget(key) <= 0) return first;
    return judged(parseInnerBeat(await this.ask(`${prompt}\n\n${typeof first === "string" ? beatRepair(first) : INNER_BEAT_REPAIR}`, signal)));
  }

  private spokeThisRound(story: NormalizedStory, rows: unknown[]): Set<string> {
    const names = (rows as Row[]).slice(playerLineId(rows) + 1).filter((row) => row && !row.is_user && !row.is_system).map((row) => row?.name);
    return new Set(story.roster.filter((member) => member.name !== undefined && names.includes(member.name)).map((member) => member.id));
  }

  private covered(rosterId: string, state: EngineState, rows: unknown[]): boolean {
    const chatId = this.deps.chatId() ?? "";
    return this.building(rosterId) || freshBeat(this.deps.getBeats(), rosterId, turnAnchor(chatId, state.activeCheckpointId, rows)) !== null;
  }

  building(rosterId: string): boolean {
    return this.inflight.has(`${this.deps.chatId() ?? ""}:${rosterId}`);
  }

  async run(): Promise<number> {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const rows = this.deps.chatRows();
    const reply = rows[rows.length - 1] as Row;
    if (!story || !state || !reply || reply.is_user || reply.is_system || playerLineId(rows) >= 0) return 0;
    return this.fill(story, state, rows, this.candidates(story, state, this.spokeThisRound(story, rows)));
  }

  async playerLine(): Promise<number> {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const rows = this.deps.chatRows();
    const line = rows[rows.length - 1] as Row;
    if (!story || !state || !line?.is_user || line.is_system) return 0;
    return this.fill(story, state, rows, this.candidates(story, state));
  }

  private async fill(story: NormalizedStory, state: EngineState, rows: unknown[], members: string[]): Promise<number> {
    const anchor = rows.length - 1;
    const key = turnKey(this.deps.chatId() ?? "", rows);
    const run = beginRun(this.deps.ownership, { from: anchor, to: anchor });
    const before = this.spent.key === key ? this.spent.calls : 0;
    for (const rosterId of members) {
      if (this.budget(key) <= 0) break;
      if (this.covered(rosterId, state, rows)) continue;
      if (!await this.build(story, state, rosterId, anchor, run, key, true)) break;
    }
    const calls = this.spent.calls - before;
    if (calls && run.stillOwns()) await this.deps.persist();
    return calls;
  }

  async ensureFor(rosterId: string): Promise<boolean> {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const rows = this.deps.chatRows();
    if (!story || !state || !rows.length) return false;
    const chatId = this.deps.chatId() ?? "";
    const fresh = () => freshBeat(this.deps.getBeats(), rosterId, turnAnchor(chatId, state.activeCheckpointId, rows)) !== null;
    if (fresh()) return true;
    const anchor = draftAnchor(rows, story.roster.find((member) => member.id === rosterId)?.name);
    const run = beginRun(this.deps.ownership, { from: anchor, to: anchor });
    const pending = this.inflight.get(`${chatId}:${rosterId}`);
    const once = this.deps.waitOnce?.() === true;
    if (pending && once && this.clock() - pending.at > INNER_STALE_PREFETCH_MS) return false;
    if (pending) await pending.work.catch(() => undefined);
    if (!run.stillOwns()) return false;
    if (fresh() || (pending && once)) return fresh();
    const key = turnKey(chatId, rows);
    if (this.drafted.key !== key) this.drafted = { key, members: new Set() };
    if (this.drafted.members.has(`${state.activeCheckpointId}:${rosterId}`)) return false;
    this.drafted.members.add(`${state.activeCheckpointId}:${rosterId}`);
    await this.build(story, state, rosterId, anchor, run, key, false);
    return fresh();
  }

  private build(
    story: NormalizedStory, state: EngineState, rosterId: string, anchor: number, run: RunGuard, key: string, repair: boolean,
  ): Promise<boolean> {
    const slot = `${this.deps.chatId() ?? ""}:${rosterId}`;
    const work = this.write(story, state, rosterId, anchor, run, key, repair);
    const entry = { work, at: this.clock() };
    this.inflight.set(slot, entry);
    return work.finally(() => { if (this.inflight.get(slot) === entry) this.inflight.delete(slot); });
  }

  private clock(): number {
    return (this.deps.now ?? Date.now)();
  }

  private async write(
    story: NormalizedStory, state: EngineState, rosterId: string, anchor: number, run: RunGuard, key: string, repair: boolean,
  ): Promise<boolean> {
    const chatId = this.deps.chatId() ?? "";
    const parsed = await this.beatFor(story, state, rosterId, anchor, run.signal, key, repair);
    if (!run.stillOwns()) return false;
    if (!parsed) {
      this.deps.journal("Inner beat unusable", `${rosterId}: no BEAT line${repair ? " after one repair" : ""}`);
      return true;
    }
    if (typeof parsed === "string") {
      this.deps.journal("Inner beat dropped", `${rosterId}: ${VIOLATION_NOTE[parsed]}`);
      return true;
    }
    const previous = (this.deps.getBeats() ?? []).filter((beat) => beat.memberId === rosterId && beat.chatId === chatId).at(-1);
    if (previous && !previous.used && previous.basedOnMessageId !== anchor) {
      this.deps.journal("Inner beat unused", `${rosterId}: the beat on message ${String(previous.basedOnMessageId)} was never drafted`);
    }
    this.deps.setBeats(pushBeat(this.deps.getBeats(), {
      chatId, memberId: rosterId, basedOnMessageId: anchor, checkpointId: state.activeCheckpointId,
      beat: parsed.beat, ...(parsed.tone ? { tone: parsed.tone } : {}), at: new Date().toISOString(),
    }));
    return true;
  }
}
