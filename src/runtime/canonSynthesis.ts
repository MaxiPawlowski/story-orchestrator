import { maxTokensCap, maxTokensForInput } from "@extraction/callBudget";
import { lapseAsEmpty } from "@extraction/modelError";
import { askReply, type ExtractionReply } from "@extraction/modelRoute";
import { stripChannelNoise } from "@extraction/parse";
import { buildCanonSummaryPrompt, CANON_WORD_LIMIT, canonInputHash, canonPickHash, canonRowHash, canonStatementCount, renderCanon, resolvedArcs, rowCheck, visibleStatements } from "@memory/index";
import type { CanonCheckpoint, CanonRow, CanonStatement, StoredCanon } from "@memory/index";
import { buildCitedCanonPrompt, parseCitedCanon } from "@memory/citedCanonPrompt";
import { shorterRetry, withRetryLine } from "@memory/summaryRetry";
import { beginRun } from "./runToken";
import type { CanonSource, CanonState, MemoryRuntimeState } from "./types";
import { CanonView } from "./canonView";

interface CanonReply {
  text: string;
  cut: string | null;
}

interface CanonInputs {
  arcRows: CanonRow[];
  factRows: CanonRow[];
  sources: CanonSource[];
  checkpoint: CanonCheckpoint | null;
  checkpointId: string | null;
  basis: string | undefined;
  inputHash: string;
  checkHash: string;
}

const snapshotOf = (canon: CanonState | null | undefined): StoredCanon | null => {
  if (!canon) return null;
  const { sources: _sources, ...rest } = canon;
  return rest;
};

const recordInputs = (canon: CanonState): string[] => canon.cited ? Object.keys(canon.cited.rows) : (canon.sources ?? []).map((source) => source.id);

export class CanonSynthesis extends CanonView {
  private inFlight = false;

  private async ask(prompt: string, signal: AbortSignal, shorter: boolean): Promise<CanonReply> {
    const call = (maxTokens: number, text = prompt): Promise<ExtractionReply> =>
      askReply(this.deps.model(), text, { role: "synthesis", pass: "canon", maxTokens, signal, refuseIncomplete: true }).catch((error: unknown) => ({ text: lapseAsEmpty(error), finish: "stop" }));
    const cut = (reply: ExtractionReply) => !reply.text && reply.finish === "length";
    const first = maxTokensForInput("canon", prompt);
    const reply = await call(first);
    if (!cut(reply) || signal.aborted) return { text: reply.text, cut: null };
    const larger = Math.max(first, maxTokensCap("canon"));
    const target = shorter ? shorterRetry({ budgetTokens: first, draft: reply.cut, limitWords: CANON_WORD_LIMIT }) : null;
    const retry = await call(larger, withRetryLine(prompt, target));
    if (!cut(retry)) return { text: retry.text, cut: null };
    return { text: "", cut: `canon reply cut at ${first} tokens, asked again${target ? ` for at most ${target.words} words` : ""}: cut at ${larger} tokens` };
  }

  private inputs(memory: MemoryRuntimeState, cited: boolean): CanonInputs | null {
    const story = this.deps.getStory();
    if (!story) return null;
    const arcs = resolvedArcs(memory.arcs).filter((arc) => !arc.foldedInto);
    const arcRows = arcs.map((arc) => ({ id: arc.id, text: arc.summary ? this.deps.restingLines(arc.summary) : "" })).filter((row) => row.text);
    if (!arcRows.length) return null;
    const facts = this.canonFacts(memory);
    const factRows = facts.map((entry) => ({ id: entry.id, text: entry.text }));
    const active = story.checkpointById[this.deps.getState()?.activeCheckpointId ?? ""];
    const checkpoint = active ? { id: active.id, name: active.name, objective: active.objective } : null;
    const basis = cited ? canonPickHash(memory.canon) : undefined;
    const sources: CanonSource[] = [
      ...facts.map((entry) => ({ store: "memory" as const, id: entry.id, ...(entry.provenance ? { provenance: entry.provenance } : {}) })),
      ...arcs.map((arc) => ({ store: "memory" as const, id: arc.id })),
    ];
    const hash = (pick: string | undefined) => canonInputHash(arcRows.map((row) => row.text), factRows.map((row) => row.text), checkpoint, pick);
    const checkHash = cited ? hash(memory.canon?.cited?.basis ?? "-") : hash(undefined);
    return { arcRows, factRows, sources, checkpoint, checkpointId: active?.id ?? null, basis, inputHash: hash(basis), checkHash };
  }

  private previousPick(memory: MemoryRuntimeState, rows: CanonRow[]): CanonStatement[] {
    const cited = memory.canon && !memory.canon.stale ? memory.canon.cited : undefined;
    if (!cited) return [];
    return visibleStatements(cited, rowCheck(rows)).filter((statement) => this.deps.restingLines(statement.text) === statement.text);
  }

  async regenerateCanon(force = false, draft = false): Promise<boolean> {
    const story = this.deps.getStory();
    const memory = this.deps.memory();
    if (!story || !this.deps.enabled() || this.inFlight) return false;
    if (draft && !this.deps.judge?.()?.active("canonDraft")) return false;
    const cited = this.citedOn();
    const input = this.inputs(memory, cited);
    if (!input?.arcRows.length) return false;
    if (!force && !memory.canon?.stale && memory.canon?.inputHash === input.checkHash) return false;
    const run = beginRun(this.deps.ownership());
    this.inFlight = true;
    try {
      const rows = [...input.arcRows, ...input.factRows];
      const count = canonStatementCount(memory.chapters?.length ?? 0);
      const prompt = cited
        ? buildCitedCanonPrompt({ storyTitle: story.title, checkpoint: input.checkpoint, rows, previous: this.previousPick(memory, rows), count })
        : buildCanonSummaryPrompt(story.title, input.arcRows.map((row) => row.text), input.factRows.map((row) => row.text), input.checkpoint);
      const reply = await this.ask(prompt, run.signal, memory.settings?.shorterRetry !== false);
      if (!run.stillOwns()) return false;
      if (reply.cut) this.deps.journal?.("canon not refreshed", `${reply.cut}; the story so far keeps the text from ${memory.canon?.updatedAt ?? "no earlier pass"} until the next pass`);
      const raw = stripChannelNoise(reply.text);
      if (!raw) return false;
      let text = raw;
      let statements: CanonStatement[] = [];
      if (cited) {
        const parsed = parseCitedCanon(raw, rows, count);
        statements = parsed.statements;
        const lost = parsed.written - statements.length;
        if (lost > 0) this.deps.journal?.("canon statements dropped", `${lost} of ${parsed.written} statements cited no note, a note not given, or ran past ${count}`);
      }
      const judge = this.deps.judge?.() ?? null;
      const use = draft ? "canonDraft" : "canonVerify";
      if (judge?.active(use)) {
        const kit = await import("./canonVerification");
        if (!run.stillOwns()) return false;
        const cast = story.roster.map((member) => member.name ?? member.id);
        const sources = { storyTitle: story.title, cast, checkpoint: input.checkpoint, arcSummaries: input.arcRows.map((row) => row.text), facts: input.factRows.map((row) => row.text) };
        if (cited) statements = await kit.verifyCanonStatements(judge, statements, sources, use);
        else text = await kit.verifyCanonText(judge, text, sources, use);
        if (!run.stillOwns()) return false;
      }
      if (cited && !statements.length) return false;
      const current = this.deps.memory();
      if (this.inputs(current, cited)?.inputHash !== input.inputHash) return false;
      const byId = new Map(rows.map((row) => [row.id, row.text]));
      const citedIds = [...new Set(statements.flatMap((statement) => statement.cites))];
      const canon: CanonState = {
        text: cited ? renderCanon(statements) : text, inputHash: input.inputHash, updatedAt: new Date().toISOString(), stale: false, sources: input.sources,
        ...(input.checkpointId ? { checkpointId: input.checkpointId } : {}),
        ...(cited ? { cited: { statements, rows: Object.fromEntries(citedIds.map((id) => [id, canonRowHash(byId.get(id) ?? "")])), basis: input.basis ?? "" } } : {}),
      };
      if (!draft) this.deps.record({ kind: "canon", inputs: recordInputs(canon), ...(cited ? { previousCanon: snapshotOf(current.canon) } : {}) });
      this.deps.patch(draft ? { canonDraft: { ...canon, messageId: this.deps.getState()?.lastMessageId ?? -1 } } : { canon, canonDraft: null });
      await this.deps.save();
      return true;
    } finally {
      this.inFlight = false;
    }
  }

  async decideDraft(accept: boolean): Promise<boolean> {
    const draft = this.deps.memory().canonDraft;
    const story = this.deps.getStory();
    const memory = this.deps.memory();
    if (!draft || !story || !this.deps.enabled()) return false;
    if (accept && (this.inputs(memory, Boolean(draft.cited))?.inputHash !== draft.inputHash || draft.stale)) return false;
    const run = beginRun(this.deps.ownership());
    if (!run.stillOwns()) return false;
    if (accept) this.deps.record({ kind: "canon", inputs: recordInputs(draft), ...(draft.cited ? { previousCanon: snapshotOf(memory.canon) } : {}) });
    this.deps.patch({ canonDraft: null, ...(accept ? { canon: draft } : {}) });
    await this.deps.save();
    return true;
  }
}
