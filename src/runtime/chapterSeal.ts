import type { EngineState, NormalizedStory } from "@engine/index";
import { maxTokensCap, maxTokensForInput } from "@extraction/callBudget";
import { lapseAsEmpty } from "@extraction/modelError";
import { askReply, type ExtractionReply, type ModelCall } from "@extraction/modelRoute";
import { stripChannelNoise } from "@extraction/parse";
import { buildVerifyRequest, readVerify, verifyVerdict } from "@judge/memory";
import { VERIFY_TIMEOUT_MS } from "@judge/policy";
import { estimateTokens } from "@memory/budget";
import { assembleChapterInput, restingChapterInput, restingRecords, type ChapterInput, type Resting } from "@memory/chapterInput";
import { foldChapter, foldEpistemic, leavingCast } from "@memory/chapterFold";
import {
  buildChapterRecordPrompt, buildSagaPrompt, cutChapterTail, degradedChapterRecord, keptRequired, parseChapterRecord, verifyChapterRecord, verifySaga,
  type ParsedChapterRecord,
} from "@memory/chapterRecord";
import { shorterRetry, withRetryLine } from "@memory/summaryRetry";
import {
  buildChapterMapPrompt, chunkChapterItems, clipChapterInput, expandChapterSources, parseChapterDigest, reduceChapterInput, type ChapterDigest, type ReducedChapterInput,
} from "@memory/chapterReduce";
import { unfoldChapters } from "@memory/chapterUnfold";
import { chapterAnnouncementText } from "./narrative";
import { buildEraMergePrompt, CHRONICLE_RECORD_CAP, eraCandidates, eraMessageId, fallbackEraText, parseEraLine, renderChronicle } from "@memory/chronicle";
import type { DerivedRecord } from "@memory/derived";
import { provenance, withOverride } from "@memory/provenance";
import { generateMemoryId, type ArcEntry, type ChapterDisposition, type ChapterRecord, type MemoryEntry } from "@memory/types";
import { bridgeText } from "./chapterKit";
import { chapterNumber, chapterOf, chapterSettings, endsStory, eraChapter, isEraId, nextPart, playerTitleOf, sealRange, sealTimeSpan, type SealTarget } from "./chapters";
import type { JudgeRuntime } from "./judge";
import { beginRun, type RunGuard, type RunOwnership } from "./runToken";
import type { MemoryRuntimeState } from "./types";
import { sealAtState, type ChapterHost, type SealAt } from "./chapterPort";
import { rosterMemberName } from "./roster";
import { sagaOutcomeLines } from "@engine/carry";

export type { SealAt };

export const CHAPTER_INPUT_TOKENS = 6000;
export const SEAL_CALL_BUDGET = 6;
export const WRITE_ATTEMPTS = 2;
export const MAP_CHUNKS = 4;
export const MAP_MAX_TOKENS = 2048;
export const ERA_MAX_TOKENS = 256;
export const JUDGED_CONSEQUENCES = 12;
const QUIET_KEYS = new Set(["tension"]);

export type SealJudge = Pick<JudgeRuntime, "active" | "ask">;

interface SealRun {
  guard: RunGuard;
  calls: number;
  cuts: string[];
}

export interface ChapterSealDeps {
  getStory: () => NormalizedStory | null;
  getState: () => EngineState | null;
  memory: () => MemoryRuntimeState;
  patch: (next: Partial<MemoryRuntimeState>) => void;
  record: (input: Omit<DerivedRecord, "id" | "boundary" | "messageId"> & { messageId?: number }) => void;
  model: () => ModelCall;
  ownership: () => RunOwnership;
  closeScene: (to: number) => Promise<void>;
  sceneStart: (to: number) => number;
  summarizeArcs: (ids: string[]) => Promise<boolean>;
  updateInjection: () => void;
  save: () => Promise<void>;
  roster: () => Array<{ id: string; name: string }>;
  playerName: () => string;
  journal: (summary: string, detail?: string) => void;
  announce: (text: string) => Promise<void>;
  judge?: () => SealJudge | null;
  resting: () => Resting;
  shared?: (entries: MemoryEntry[]) => MemoryEntry[];
}

export const sealDeps = (host: ChapterHost): ChapterSealDeps => {
  const { coordinator, deps } = host;
  return {
    getStory: () => deps.getStory(), getState: () => deps.getState(), memory: host.memory, patch: host.patch, record: host.record,
    model: () => deps.model, ownership: () => deps.ownership, save: host.save,
    closeScene: (to) => deps.chapterHost?.closeScene(to) ?? Promise.resolve(), sceneStart: (to) => coordinator.sceneStart(to),
    summarizeArcs: (ids) => coordinator.runArcSummaryPass(ids), updateInjection: () => coordinator.updateInjection(),
    roster: () => (deps.getStory()?.roster ?? []).map((member) => ({ id: member.id, name: rosterMemberName(member) })),
    playerName: () => deps.chapterHost?.playerName() ?? "", journal: (summary, detail) => deps.chapterHost?.journal(summary, detail),
    announce: (text) => deps.chapterHost?.announce(text) ?? Promise.resolve(), judge: () => deps.judge?.() ?? null,
    resting: () => coordinator.injector.restingFilter(), shared: (entries) => coordinator.injector.sharedRows(entries),
  };
};

const inRange = (messageId: number | undefined, range: { from: number; to: number }) => typeof messageId === "number" && messageId >= range.from && messageId <= range.to;

const castDisabled = (story: NormalizedStory, checkpointId: string): unknown => {
  const changes = story.checkpointById[checkpointId]?.effects?.cast_changes;
  return changes && typeof changes === "object" ? (changes as { disable?: unknown }).disable : undefined;
};

export function unsealedView(memory: MemoryRuntimeState, recordId: string): Partial<MemoryRuntimeState> {
  const stores = { entries: memory.entries, arcs: memory.arcs, chapters: memory.chapters ?? [], chronicle: memory.chronicle ?? { eras: [] }, epistemic: memory.epistemic };
  const unfolded = unfoldChapters(stores, new Set([recordId]));
  const seal = memory.derived.find((record) => record.kind === "chapter_seal" && record.outputId === recordId);
  return {
    ...unfolded,
    derived: memory.derived.filter((record) => record.outputId !== recordId && !(record.kind === "era_merge" && record.inputs.includes(recordId))),
    shortTermSummaryEnd: seal?.range ? Math.min(memory.shortTermSummaryEnd, seal.range.from - 1) : memory.shortTermSummaryEnd,
  };
}

// The seal pass as one delegated unit (the canonSynthesis pattern). Everything it
// writes is checked against the run it started, and nothing it writes deletes a row: folding marks
// `foldedInto`, and the `chapter_seal` derived record is what a rollback undoes.
export class ChapterSeal {
  private inFlight = false;

  constructor(private readonly deps: ChapterSealDeps) {}

  async seal(target: SealTarget, at: SealAt): Promise<ChapterRecord | null> {
    const story = this.deps.getStory();
    if (!story || this.inFlight) return null;
    const existing = this.deps.memory().chapters ?? [];
    if (existing.some((record) => record.chapterId === target.chapter.id && record.part === target.part)) return null;
    this.inFlight = true;
    try {
      return await this.run(story, target, at);
    } finally {
      this.inFlight = false;
    }
  }

  private async run(story: NormalizedStory, target: SealTarget, at: SealAt): Promise<ChapterRecord | null> {
    const records = this.deps.memory().chapters ?? [];
    const range = sealRange(records, this.deps.memory().storyStart, at.messageId);
    const guard = beginRun(this.deps.ownership(), range);
    const run: SealRun = { guard, calls: 0, cuts: [] };
    if (this.deps.sceneStart(range.to) <= range.to) await this.deps.closeScene(range.to);
    if (!guard.stillOwns()) return null;
    const unsummarized = this.deps.memory().arcs
      .filter((arc) => arc.status === "resolved" && !arc.summary && !arc.foldedInto && inRange(arc.resolvedMessageId, range)).map((arc) => arc.id);
    if (unsummarized.length) await this.deps.summarizeArcs(unsummarized);
    if (!guard.stillOwns()) return null;
    const previous = records[records.length - 1] ?? null;
    const pathLength = at.pathLength;
    const visited = at.path.slice(previous?.sealedAt.pathLength ? previous.sealedAt.pathLength - 1 : 0, target.final ? pathLength : Math.max(0, pathLength - 1));
    const blackboardAt = Object.fromEntries(Object.entries(at.blackboard).filter(([key]) => !QUIET_KEYS.has(key)));
    const memory = this.deps.memory();
    const raw = restingChapterInput(assembleChapterInput({
      range, entries: this.deps.shared?.(memory.entries) ?? memory.entries, arcs: memory.arcs, ledger: memory.ledger,
      blackboardBefore: previous?.blackboardAt ?? story.checkpointById[story.startCheckpointId]?.state_snapshot ?? {}, blackboardAfter: blackboardAt,
      places: [...new Set(visited.map((id) => story.checkpointById[id]?.player_name).filter((name): name is string => Boolean(name)))],
      roster: this.deps.roster(), previous,
    }), this.deps.resting());
    const style = target.chapter.seal?.record_style ?? "prose";
    const prepared = await this.prepare(story, target, raw, style, run);
    if (!prepared) return null;
    const titles = (story.chapters ?? []).flatMap((chapter) => [chapter.title, chapter.player_title ?? ""]);
    const known = [story.title, this.deps.playerName(), ...titles, ...story.checkpoints.map((checkpoint) => checkpoint.player_name ?? "")];
    const written = await this.write(story, target, prepared, raw, style, known, run);
    if (!written) return null;
    const span = sealTimeSpan(story, previous, at.blackboard);
    const built = this.buildRecord(target, at, range, visited, written, raw, blackboardAt);
    const sealedRecord = span ? { ...built, storyTime: span } : built;
    const epilogue = target.final ? await this.saga(story, [...records, sealedRecord], sagaOutcomeLines(story, blackboardAt).map(this.deps.resting()).filter(Boolean), run) : null;
    if (!guard.stillOwns()) return null;
    const next = chapterOf(story, at.activeCheckpointId);
    const finished = epilogue ? { ...sealedRecord, epilogue } : sealedRecord;
    const era = isEraId(story, target.chapter.id);
    const record = finished.final || era ? finished : { ...finished, bridge: { text: bridgeText(finished, next ? playerTitleOf(next) : null) } };
    const roster = this.deps.roster();
    this.commitSeal(record, target, written.record.open, leavingCast(castDisabled(story, at.activeCheckpointId), roster), roster.flatMap((member) => [member.id, member.name]));
    await this.mergeEras(run);
    if (!guard.stillOwns()) return null;
    this.deps.updateInjection();
    await this.deps.save();
    if (!guard.stillOwns()) return record;
    const degraded = record.status === "degraded";
    const note = [`${record.id} · messages ${range.from}-${range.to}`, ...(degraded ? [...run.cuts, ...written.failures] : [])].join(" · ");
    this.deps.journal(`chapter sealed: ${record.playerTitle}${degraded ? " (without a written summary; nothing folded)" : ""}`, note);
    const entered = chapterOf(story, at.activeCheckpointId);
    if (!record.final && entered && entered.kind !== "interlude") await this.deps.announce(chapterAnnouncementText(chapterNumber(story, entered.id), playerTitleOf(entered)));
    return record;
  }

  private async ask(prompt: string, run: SealRun, maxTokens = maxTokensForInput("chapterSeal", prompt), retryTokens = maxTokensCap("chapterSeal"),
    salvage?: (cut: string) => string | null): Promise<string> {
    const call = async (tokens: number, text = prompt): Promise<ExtractionReply> => {
      run.calls += 1;
      return askReply(this.deps.model(), text, { role: "synthesis", pass: "chapterSeal", maxTokens: tokens, signal: run.guard.signal, refuseIncomplete: true })
        .catch((error: unknown) => ({ text: lapseAsEmpty(error), finish: "stop" as const }));
    };
    const kept = (reply: ExtractionReply | null) => (reply?.cut && salvage ? salvage(reply.cut) : null);
    if (run.calls >= SEAL_CALL_BUDGET) {
      const spent = `call budget of ${SEAL_CALL_BUDGET} spent, nothing more asked`;
      if (!run.cuts.includes(spent)) run.cuts.push(spent);
      return "";
    }
    const first = await call(maxTokens);
    if (first.text || first.finish !== "length" || !run.guard.stillOwns()) return first.text;
    const firstKept = kept(first);
    if (firstKept) return firstKept;
    const larger = Math.max(maxTokens, retryTokens);
    const target = this.deps.memory().settings?.shorterRetry !== false ? shorterRetry({ budgetTokens: maxTokens, draft: first.cut }) : null;
    const retry = (larger > maxTokens || target) && run.calls < SEAL_CALL_BUDGET ? await call(larger, withRetryLine(prompt, target)) : null;
    if (retry && (retry.text || retry.finish !== "length")) return retry.text;
    const retryKept = kept(retry);
    if (retryKept) return retryKept;
    run.cuts.push(`reply cut at ${maxTokens} tokens${retry ? `, asked again${target ? ` for at most ${target.words} words` : ""}: cut at ${larger}` : ""}`);
    return "";
  }

  private async prepare(story: NormalizedStory, target: SealTarget, raw: ChapterInput, style: "prose" | "chronicle", run: SealRun): Promise<ReducedChapterInput | null> {
    const title = playerTitleOf(target.chapter);
    const fits = (candidate: ChapterInput) => estimateTokens(buildChapterRecordPrompt(story.title, title, candidate, style)) <= CHAPTER_INPUT_TOKENS;
    if (fits(raw)) return { input: raw, sources: new Map() };
    const mapCalls = MAP_CHUNKS - (target.final ? 1 : 0);
    const chunks = chunkChapterItems(raw.items, (chunk) => estimateTokens(buildChapterMapPrompt(story.title, title, chunk, 1, 1)) <= CHAPTER_INPUT_TOKENS, mapCalls);
    const digests: ChapterDigest[] = [];
    for (const [index, chunk] of chunks.entries()) {
      const reply = await this.ask(buildChapterMapPrompt(story.title, title, chunk, index + 1, chunks.length), run, MAP_MAX_TOKENS, MAP_MAX_TOKENS * 2);
      if (!run.guard.stillOwns()) return null;
      digests.push(parseChapterDigest(stripChannelNoise(reply), chunk, index + 1));
    }
    const reduced = reduceChapterInput(raw, digests);
    return { input: clipChapterInput(reduced.input, fits), sources: reduced.sources };
  }

  private async write(story: NormalizedStory, target: SealTarget, prepared: ReducedChapterInput, raw: ChapterInput, style: "prose" | "chronicle", known: string[], run: SealRun) {
    const { input } = prepared;
    let failures: string[] = [];
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      const prompt = buildChapterRecordPrompt(story.title, playerTitleOf(target.chapter), input, style, failures);
      const salvage = (cut: string) => {
        const tail = cutChapterTail(stripChannelNoise(cut));
        return tail && parseChapterRecord(tail, input).ok ? tail : null;
      };
      const text = await this.ask(prompt, run, undefined, undefined, salvage);
      if (!run.guard.stillOwns()) return null;
      const parsed = parseChapterRecord(stripChannelNoise(text), input);
      const record = parsed.ok ? keptRequired(parsed.record, input, known) : null;
      failures = parsed.ok ? verifyChapterRecord(parsed.record, input, known) : [parsed.reason];
      if (!record) continue;
      const judged = await this.judgeConsequences(story, record, input, run);
      if (judged === null) return null;
      failures = judged;
      if (!failures.length) return { record: expandChapterSources(record, prepared.sources), status: "sealed" as const, failures };
    }
    return { record: degradedChapterRecord(raw), status: "degraded" as const, failures };
  }

  private async judgeConsequences(story: NormalizedStory, record: ParsedChapterRecord, input: ChapterInput, run: SealRun): Promise<string[] | null> {
    const judge = this.deps.judge?.() ?? null;
    if (!judge?.active("memoryVerify") || !record.consequences.length) return [];
    const sources = new Map<string, { id: string; speaker: string; text: string }>([
      ...input.items.map((item): [string, { id: string; speaker: string; text: string }] => [item.id, { id: item.id, speaker: item.kind, text: item.text }]),
      ...input.openArcs.map((arc): [string, { id: string; speaker: string; text: string }] => [arc.id, { id: arc.id, speaker: "thread", text: arc.text }]),
    ]);
    const cast = this.deps.roster().map((member) => member.name);
    const failures: string[] = [];
    for (const [index, item] of record.consequences.slice(0, JUDGED_CONSEQUENCES).entries()) {
      const transcript = item.sources.flatMap((id) => sources.get(id) ?? []);
      if (!transcript.length) continue;
      const result = await judge.ask("memoryVerify", buildVerifyRequest({ storyTitle: story.title, cast, transcript, lines: [item.text] }), {
        timeoutMs: VERIFY_TIMEOUT_MS,
        summarize: (answers) => ({ "line:0": readVerify(answers ?? {}, 1)[0] ?? "none" }),
      });
      if (!run.guard.stillOwns()) return null;
      const p = result.answers ? readVerify(result.answers, 1)[0] : null;
      if (verifyVerdict(p).action === "drop") failures.push(`consequence ${index + 1} is not supported by the inputs it cites`);
    }
    return failures;
  }

  private buildRecord(target: SealTarget, at: SealAt, range: { from: number; to: number }, visited: string[],
    written: { record: ParsedChapterRecord; status: "sealed" | "degraded" }, input: ChapterInput, blackboardAt: Record<string, unknown>): ChapterRecord {
    const records = this.deps.memory().chapters ?? [];
    const previous = records[records.length - 1];
    return {
      id: `${target.chapter.id}#${target.part}`,
      chapterId: target.chapter.id,
      part: target.part,
      title: target.chapter.title,
      playerTitle: playerTitleOf(target.chapter),
      range,
      boundaries: { from: previous ? previous.boundaries.to + 1 : 0, to: at.boundary },
      checkpoints: visited,
      summary: written.record.summary,
      short: written.record.short,
      consequences: written.record.consequences,
      people: written.record.people,
      open: written.record.open,
      blackboardDelta: input.blackboardDelta,
      blackboardAt,
      status: written.status,
      provenance: provenance({ source: "code", messageId: at.messageId, boundary: at.boundary, pass: "chapterSeal", inputs: input.items.map((item) => ({ store: "memory" as const, id: item.id })) }),
      tokens: { summary: estimateTokens(written.record.summary), short: estimateTokens(written.record.short) },
      sealedAt: { boundary: at.boundary, messageId: at.messageId, at: Date.now(), pathLength: at.pathLength },
      ...(target.final ? { final: true } : {}),
    };
  }

  private commitSeal(record: ChapterRecord, target: SealTarget, decided: ChapterRecord["open"], leaving: ReadonlySet<string>, cast: readonly string[]) {
    const memory = this.deps.memory();
    const policy = target.chapter.seal?.open_threads ?? "decide";
    const disposition = (arc: ArcEntry): ChapterDisposition => {
      if (policy === "carry" || record.status === "degraded") return "carry";
      if (policy === "close") return "closed-offscreen";
      return decided.find((item) => item.arcId === arc.id)?.disposition ?? "carry";
    };
    const degraded = record.status === "degraded";
    const folded = degraded
      ? { entries: memory.entries, arcs: memory.arcs, shortTermSummaryEnd: memory.shortTermSummaryEnd, folded: [], resolved: [] }
      : foldChapter({ entries: memory.entries, arcs: memory.arcs, shortTermSummaryEnd: memory.shortTermSummaryEnd }, record, disposition);
    const knowledge = degraded ? { epistemic: memory.epistemic, folded: [] } : foldEpistemic(memory.epistemic, record.id, leaving, cast);
    this.deps.patch({
      entries: folded.entries,
      arcs: folded.arcs,
      epistemic: knowledge.epistemic,
      shortTermSummaryEnd: folded.shortTermSummaryEnd,
      derived: memory.derived,
      chronicle: memory.chronicle ?? { eras: [] },
      chapters: [...(memory.chapters ?? []), record].slice(-CHRONICLE_RECORD_CAP),
    });
    const moved = folded.shortTermSummaryEnd > memory.shortTermSummaryEnd;
    const range = moved ? { range: { from: memory.shortTermSummaryEnd + 1, to: folded.shortTermSummaryEnd } } : {};
    this.deps.record({ kind: "chapter_seal", inputs: [...folded.folded, ...folded.resolved, ...knowledge.folded], outputId: record.id, messageId: record.sealedAt.messageId, ...range });
  }

  private async saga(story: NormalizedStory, sealed: ChapterRecord[], outcome: string[], run: SealRun): Promise<string | null> {
    const cast = [...this.deps.roster().map((member) => member.name), this.deps.playerName(), story.title];
    const records = restingRecords(sealed, this.deps.resting());
    let text = "";
    for (let attempt = 0; attempt < 2 && !text; attempt += 1) {
      const prompt = buildSagaPrompt(story.title, records, outcome);
      const reply = stripChannelNoise(await this.ask(prompt, run));
      if (!run.guard.stillOwns()) return null;
      if (reply && !verifySaga(reply, records, [...cast, ...outcome]).length) text = reply;
    }
    return text || records.map((record) => record.summary).join("\n\n");
  }

  private async mergeEras(run: SealRun) {
    const settings = chapterSettings(this.deps.memory().settings.chapters);
    for (let pass = 0; pass < 4; pass += 1) {
      const memory = this.deps.memory();
      const records = memory.chapters ?? [];
      const eras = memory.chronicle?.eras ?? [];
      if (renderChronicle(records, eras, settings.chronicleTokens).fits) return;
      const merge = eraCandidates(records, eras);
      if (merge.length < 2) return;
      const shown = restingRecords(merge, this.deps.resting());
      const reply = await this.ask(buildEraMergePrompt(shown), run, ERA_MAX_TOKENS, ERA_MAX_TOKENS * 2);
      if (!run.guard.stillOwns()) return;
      const text = parseEraLine(stripChannelNoise(reply)) ?? fallbackEraText(shown);
      const era = { id: generateMemoryId(), recordIds: merge.map((record) => record.id), text, messageId: eraMessageId(records) };
      const current = this.deps.memory();
      this.deps.patch({ chronicle: { eras: [...(current.chronicle?.eras ?? []), era] } });
      this.deps.record({ kind: "era_merge", inputs: era.recordIds, outputId: era.id, messageId: era.messageId });
    }
  }

  async sealNow(): Promise<ChapterRecord | null> {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const chapter = chapterOf(story, state?.activeCheckpointId);
    if (!story || !state || !chapter) return null;
    const records = this.deps.memory().chapters ?? [];
    const target = { chapter, part: nextPart(records, chapter.id), final: endsStory(story, state.activeCheckpointId) };
    return this.seal(target, sealAtState(state, { pathLength: state.visitedPath.length + 1 }));
  }

  async unseal(recordId: string): Promise<boolean> {
    const memory = this.deps.memory();
    const records = memory.chapters ?? [];
    if (records[records.length - 1]?.id !== recordId) return false;
    const run = beginRun(this.deps.ownership());
    this.deps.patch(unsealedView(memory, recordId));
    this.deps.updateInjection();
    await this.deps.save();
    if (!run.stillOwns()) return false;
    this.deps.journal(`chapter unsealed: ${records[records.length - 1].playerTitle}`, recordId);
    return true;
  }

  async reseal(recordId: string): Promise<ChapterRecord | null> {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    const records = this.deps.memory().chapters ?? [];
    const record = records[records.length - 1];
    const declared = story?.chapterById?.[record?.chapterId ?? ""];
    const chapter = declared ?? (record && story && isEraId(story, record.chapterId)
      ? eraChapter(record.chapterId, record.title, record.playerTitle, chapterSettings(this.deps.memory().settings.chapters).foldEras) : undefined);
    if (!state || !record || record.id !== recordId || !chapter || this.inFlight) return null;
    const live = () => this.deps.memory();
    const view = new ChapterSeal({ ...this.deps, memory: () => ((live().chapters ?? []).includes(record) ? { ...live(), ...unsealedView(live(), recordId) } : live()) });
    const at = sealAtState(state, { boundary: record.sealedAt.boundary, messageId: record.sealedAt.messageId, pathLength: record.sealedAt.pathLength, blackboard: record.blackboardAt });
    this.inFlight = true;
    try {
      return await view.seal({ chapter, part: record.part, final: Boolean(record.final) }, at);
    } finally {
      this.inFlight = false;
    }
  }

  async editSummary(recordId: string, summary: string, short?: string): Promise<boolean> {
    const memory = this.deps.memory();
    const record = (memory.chapters ?? []).find((candidate) => candidate.id === recordId);
    const text = summary.trim();
    if (!record || !text) return false;
    const state = this.deps.getState();
    const run = beginRun(this.deps.ownership());
    const edited: ChapterRecord = {
      ...record, summary: text, ...(short?.trim() ? { short: short.trim() } : {}), status: "author-edited",
      ...withOverride(record, "edit", new Date().toISOString(), state?.boundary ?? 0),
      tokens: { summary: estimateTokens(text), short: estimateTokens(short?.trim() || record.short) },
    };
    this.deps.patch({ chapters: (memory.chapters ?? []).map((candidate) => (candidate.id === recordId ? edited : candidate)) });
    this.deps.updateInjection();
    await this.deps.save();
    if (run.stillOwns()) this.deps.journal(`chapter summary edited: ${record.playerTitle}`, recordId);
    return true;
  }
}
