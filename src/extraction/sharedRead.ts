import { movesParty, readsWorldEvidence, TENSION_CURRENT_KEY, type EngineState, type NormalizedStory, type NormalizedTransition } from "@engine/index";
import { fnv1a, stableStringify } from "@runtime/hash";
import type { ExtractionReply, ModelAsk, ModelCall } from "./modelRoute";
import { getCanonLite } from "./canonLite";
import { hashContract, readContext, renderPlayerOnlyReask, renderSharedReadPrompt, runningTotals } from "./contract";
import type { ParsedMemoryLine } from "@memory/index";
import { resolveHolder, sharedHolder } from "@memory/rowAudience";
import type { OpenPromiseRef } from "@memory/promises/types";
import { onlyOutOfCharacter } from "./chatRows";
import { detectDegenerate } from "./degenerate";
import { evidenceSources } from "./evidence";
import { parseSharedReadResponse } from "./parse";
import { askFocused, type FocusedReply } from "./focusedRead";
import { inputBudget, tailFit } from "./inputBudget";
import { maxTokensCap } from "./callBudget";
import { sharedReadWindow, transcriptPrefixCost } from "./sharedReadEntry";
import { readMemoryParts, resolveReadLines, screenActs, type ReadMemory, type ReadMemoryParts } from "./readMemory";
import { deriveKeyScope, deriveScope } from "./scope";
import type { ScopeSourceContext } from "./scopeSources";
import type { RequestBudget } from "./tokenMeter";
import type {
  ChatWindowReader, ExtraGateSource, JudgedTypedRead, ParsedDelta, ParsedFact, ParsedSharedRead, ReadBudgetRecord, ReadPromptOptions, ScopedQuality,
  SharedReadAudit, SharedReadContract, SharedReadResult, SharedReadWindow, TypedJudge,
} from "./types";

// A response is a bounded answer to a bounded question. Past either bound the
// whole read is refused rather than partly believed: the lines that survived a truncation are not
// more trustworthy than the ones that did not.
export const MAX_DELTAS_PER_READ = 24;

const CHARS_PER_TOKEN = 4;
const DEFAULT_RESPONSE_TOKENS = maxTokensCap("sharedRead");

export const PLAYER_ONLY_EVIDENCE = "evidence only in the player's line";
export const NOT_CONFIRMED = "the re-asked reading did not confirm the player's line from a later reply";

const PARTY_MOVE = /\b(i|we|us|let's)\b[^.!?]*\b(go|goes|going|head|heading|walk|climb|ride|enter|descend|leave|return|follow|cross|step|move|travel|set out|make camp|stand)\b/i;

const answeredMove = (quote: string, sources: number[], window: SharedReadWindow): number | undefined => {
  if (!PARTY_MOVE.test(quote)) return undefined;
  const said = Math.max(...sources);
  return window.messages.find((message) => message.messageId > said && !message.isUser)?.messageId;
};

const describeDelta = (entry: ParsedDelta) => `DELTA ${entry.delta.q} value=${String(entry.delta.v)} evidence="${entry.evidence}"`;

export const refusal = (reply: ExtractionReply, parsed: ParsedSharedRead, maxTokens?: number): string | null => {
  if (reply.finish === "length") return "truncated response";
  if (parsed.deltas.length > MAX_DELTAS_PER_READ) return "oversized response";
  if (reply.finish === "unknown" && reply.text.length > (maxTokens ?? DEFAULT_RESPONSE_TOKENS) * CHARS_PER_TOKEN) return "oversized response";
  if (detectDegenerate(reply.text).degenerate) return "degenerate response";
  return null;
};

/**
 * Which of the parsed deltas this read may keep.
 *
 * The prompt asks about a residual; the model can answer about anything. An answer to a question
 * nobody asked is not an answer, and accepting it made the prompt's scope advisory — a delta for a
 * quality outside the request landed in the apply queue because it parsed and the judge had not
 * settled it. Evidence is checked for the same reason: a quote that is not in the window the read
 * was given is a claim about a transcript the read never saw.
 */
export const screenDeltas = (parsed: ParsedSharedRead, residual: readonly ScopedQuality[], answered: Set<string>, window: SharedReadWindow) => {
  const byKey = new Map(residual.map((entry) => [entry.key, entry.quality]));
  const accepted: ParsedDelta[] = [];
  const rejected: Array<{ line: string; reason: string }> = [];
  const playerOnly: Array<{ key: string; value: ParsedDelta["delta"]["v"]; line: string; said: number }> = [];
  for (const entry of parsed.deltas) {
    if (answered.has(entry.delta.q)) continue;
    const line = entry.line ?? describeDelta(entry);
    const quality = byKey.get(entry.delta.q);
    if (!quality) {
      rejected.push({ line, reason: "outside requested scope" });
      continue;
    }
    const sources = evidenceSources(entry.evidence, window.messages);
    if (!sources.length) {
      rejected.push({ line, reason: "evidence not in window" });
      continue;
    }
    const worldSources = sources.filter((id) => window.messages.some((message) => message.messageId === id && !message.isUser));
    if (readsWorldEvidence(quality) && !worldSources.length) {
      const answer = movesParty({ ...quality, key: entry.delta.q }) ? answeredMove(entry.evidence, sources, window) : undefined;
      if (answer === undefined) {
        rejected.push({ line, reason: PLAYER_ONLY_EVIDENCE });
        playerOnly.push({ key: entry.delta.q, value: entry.delta.v, line, said: Math.max(...sources) });
      } else accepted.push({ ...entry, messageId: answer });
      continue;
    }
    const attributable = readsWorldEvidence(quality) ? worldSources : sources;
    accepted.push({ ...entry, messageId: entry.delta.q === TENSION_CURRENT_KEY ? attributable[attributable.length - 1] : attributable[0] });
  }
  return { accepted, rejected, playerOnly };
};

type Screened = ReturnType<typeof screenDeltas>;

const answeredLater = (screened: Screened, window: SharedReadWindow): Screened["playerOnly"] => screened.playerOnly.filter((entry) =>
  !screened.accepted.some((delta) => delta.delta.q === entry.key) && window.messages.some((message) => !message.isUser && message.messageId > entry.said));

const attributed = <T extends { evidence: string; messageId?: number; unanchored?: true }>(line: T, window: SharedReadWindow): T => {
  const [first] = evidenceSources(line.evidence, window.messages);
  return first === undefined ? { ...line, unanchored: true } : { ...line, messageId: first };
};

export interface RunSharedReadOptions {
  story: NormalizedStory;
  state: EngineState;
  priority: 0 | 1;
  reason: string;
  window?: SharedReadWindow;
  stabilityLag?: number;
  firedTransitions?: NormalizedTransition[];
  facts?: ParsedFact[];
  extraGateSources?: ExtraGateSource[];
  scope?: ScopedQuality[];
  onlyKeys?: string[];
  cardScope?: ScopeSourceContext;
  openArcs?: string[];
  openPromises?: OpenPromiseRef[] | null;
  witnessPresent?: string[] | null;
  epistemicLedgerCapable?: boolean;
  entities?: string[];
  judgeTyped?: TypedJudge | null;
  deltasOnly?: boolean;
  readPrompt?: ReadPromptOptions;
  model: ModelCall;
  ask: ModelAsk;
  readWindow?: ChatWindowReader;
  readMemory?: ReadMemory | null;
}

const createId = (parts: unknown) => fnv1a(stableStringify(parts));

const lineOptionsOf = (tags: SharedReadContract["readTags"]) => ({ durableField: tags?.durable === true, permanentFacts: tags?.permanent === true,
  ...(tags?.clean ? { clean: true } : {}) });

type PromiseKit = typeof import("@memory/promises/contract");

const promiseSections = (kit: PromiseKit, open: readonly OpenPromiseRef[], prompt: ReadPromptOptions | undefined): Pick<SharedReadContract, "promiseSection" | "promiseOpen"> => {
  const options = { addressee: prompt?.promiseAddressee === true };
  if (prompt?.readLayout !== "stable-first") return { promiseSection: kit.renderPromiseContractSection(open, options) };
  const promiseOpen = kit.renderOpenPromises(open);
  return { promiseSection: kit.renderPromiseRules(options), ...(promiseOpen ? { promiseOpen } : {}) };
};


const scopeOf = (options: RunSharedReadOptions): ScopedQuality[] => (options.onlyKeys
  ? deriveKeyScope(options.story, options.state.blackboard, options.onlyKeys)
  : options.scope ?? deriveScope(options.story, options.state.activeCheckpointId, options.state.blackboard, options.extraGateSources ?? [], options.cardScope));

export type ReadContractOptions = Pick<RunSharedReadOptions,
  "story" | "state" | "firedTransitions" | "facts" | "openArcs" | "openPromises" | "epistemicLedgerCapable" | "entities" | "deltasOnly" | "readPrompt">;

export const readContract = (options: ReadContractOptions, window: SharedReadWindow, qualities: ScopedQuality[]): SharedReadContract => ({
  storyTitle: options.story.title,
  activeCheckpointId: options.state.activeCheckpointId,
  qualities,
  window,
  canon: getCanonLite(options.story, options.state.visitedAnchors, options.firedTransitions ?? [], options.facts ?? []),
  openArcs: options.openArcs ?? [],
  ...(options.openPromises ? { openPromises: options.openPromises } : {}),
  epistemicLedgerCapable: options.epistemicLedgerCapable ?? false,
  entities: options.entities ?? [],
  ...readContext(options.story, options.state.activeCheckpointId),
  ...(options.deltasOnly ? { deltasOnly: true } : {}),
  ...(options.story.rumorNet?.rumors.length ? { hearsay: true } : {}),
  counted: runningTotals(qualities, options.state.blackboard.values),
  ...(options.readPrompt?.readLayout ? { layout: options.readPrompt.readLayout } : {}),
  ...(options.readPrompt?.promiseAddressee ? { promiseAddressee: true } : {}),
});

export function rosterCharacterId(roster: NormalizedStory["roster"], raw: string | undefined): string | undefined {
  return sharedHolder(resolveHolder(roster, raw));
}

const castMemory = (line: ParsedMemoryLine, roster: NormalizedStory["roster"]): ParsedMemoryLine => {
  const { characterId, ...rest } = line;
  const id = resolveHolder(roster, characterId);
  return id ? { ...rest, characterId: id } : rest;
};

export const sharedReadOverhead = (options: RunSharedReadOptions, memory: ReadMemoryParts["contract"] = {}): string =>
  renderSharedReadPrompt({ ...readContract(options, { from: 0, to: -1, messages: [] }, scopeOf(options)), ...memory });

interface FittedRead {
  window: SharedReadWindow;
  record: ReadBudgetRecord | null;
  trimmedFrom: number | null;
  truncated: number[];
}

// A DELTA read is never split: a window over budget keeps its newest messages and
// says where it was cut, so a delta quoting a trimmed message is refused as "evidence not in window".
export async function fitReadWindow(window: SharedReadWindow, overheadPrompt: string, budget: RequestBudget | undefined, maxTokens: number): Promise<FittedRead> {
  if (!budget) return { window, record: null, trimmedFrom: null, truncated: [] };
  const limits = inputBudget(budget.contextLimit, maxTokens);
  const { meter } = budget;
  await meter.prime([overheadPrompt, ...window.messages.map((message) => message.text)]);
  const promptOverhead = meter.count(overheadPrompt);
  const perMessage = transcriptPrefixCost(window.messages, meter.count);
  const fit = tailFit(window, { budget: limits.input, promptOverhead, count: meter.count, perMessage });
  const base = { contextLimit: budget.contextLimit, inputBudget: limits.input, maxTokens: limits.maxTokens };
  if (!fit.ok) {
    const tokens = window.messages.reduce((sum, message) => sum + meter.count(message.text) + perMessage, promptOverhead);
    return { window, record: { ...base, tokens, overBudget: fit.reason }, trimmedFrom: null, truncated: [] };
  }
  return {
    window: { from: fit.from, to: fit.to, messages: fit.messages, ...(window.form ? { form: window.form } : {}), ...oocFrom(window, fit.from) },
    record: { ...base, tokens: promptOverhead + fit.tokens },
    trimmedFrom: fit.trimmedFrom,
    truncated: fit.truncated,
  };
}

const oocFrom = (window: SharedReadWindow, from: number): Pick<SharedReadWindow, "ooc"> => {
  const kept = (window.ooc ?? []).filter((id) => id >= from);
  return kept.length ? { ooc: kept } : {};
};

async function reaskPlayerOnly(
  options: RunSharedReadOptions, contract: SharedReadContract, residual: readonly ScopedQuality[], answered: Set<string>,
  pending: Screened["playerOnly"], maxTokens: number,
) {
  const keys = [...new Set(pending.map((entry) => entry.key))];
  const qualities = residual.filter((entry) => keys.includes(entry.key));
  const prompt = renderPlayerOnlyReask({ ...contract, qualities }, pending.map((entry) => entry.line));
  const reply = await options.model(prompt, { ...options.ask, maxTokens });
  const parsed = parseSharedReadResponse(reply.text, options.story, options.state.blackboard.values, lineOptionsOf(contract.readTags));
  const refused = refusal(reply, parsed, maxTokens);
  if (refused) return { keys, rawResponse: reply.text, accepted: [], rejected: [{ line: reply.text.slice(0, 500), reason: refused }] };
  const screened = screenDeltas(parsed, qualities, answered, contract.window);
  const confirms = (entry: ParsedDelta) =>
    pending.some((claim) => claim.key === entry.delta.q && claim.value === entry.delta.v && (entry.messageId ?? -1) > claim.said);
  const unconfirmed = screened.accepted.filter((entry) => !confirms(entry)).map((entry) => ({ line: entry.line ?? describeDelta(entry), reason: NOT_CONFIRMED }));
  return { keys, rawResponse: reply.text, accepted: screened.accepted.filter(confirms), rejected: [...parsed.rejected, ...screened.rejected, ...unconfirmed] };
}

const WITNESS_CONTEXT = 24;

const witnessContext = (options: RunSharedReadOptions, window: SharedReadWindow): SharedReadWindow["messages"] => {
  if (!options.readWindow || window.from <= 0) return [];
  try {
    return options.readWindow(Math.max(0, window.from - WITNESS_CONTEXT), window.from - 1).messages;
  } catch {
    return [];
  }
};

const loadWitness = async (options: RunSharedReadOptions) => {
  const present = options.witnessPresent;
  if (!present) return null;
  const kit = await import("@memory/witness/derive");
  return (window: SharedReadWindow) => kit.deriveFromRead(options.story.roster, present, window, witnessContext(options, window));
};

export async function runSharedRead(given: RunSharedReadOptions): Promise<SharedReadResult> {
  const calls: string[] = [];
  const options: RunSharedReadOptions = { ...given, ask: { ...given.ask, onCall: (call) => { calls.push(call.spanId); given.ask.onCall?.(call); } } };
  const scope = scopeOf(options);
  const witnessKit = await loadWitness(options);
  const memoryParts = readMemoryParts(options.readMemory, sharedReadWindow(options), scope, { deltasOnly: options.deltasOnly, capable: options.epistemicLedgerCapable });
  const overhead = sharedReadOverhead(options, memoryParts.contract);
  const fitted = await fitReadWindow(sharedReadWindow(options), overhead, options.ask.budget, options.ask.maxTokens ?? DEFAULT_RESPONSE_TOKENS);
  const { window } = fitted;
  const silent = onlyOutOfCharacter(window);
  const hinted = scope.filter((entry) => entry.quality.read_as && entry.quality.source === "extractor");
  // A judge that threw used to leave no trace, so its audit read exactly like one where the
  // judge was never asked. The read still falls back to the LLM; the audit says why.
  const failure: { message?: string } = {};
  const judged: JudgedTypedRead | null = options.judgeTyped && hinted.length && !silent
    ? await options.judgeTyped({
      story: options.story,
      state: options.state,
      qualities: hinted.map((entry) => entry.quality),
      window,
    }).catch((error: unknown) => { failure.message = error instanceof Error ? error.message : String(error); return null; })
    : null;
  const answered = new Set(judged?.answered ?? []);
  const residual = scope.filter((entry) => !answered.has(entry.key));
  const promises = options.openPromises ? promiseSections(await import("@memory/promises/contract"), options.openPromises, options.readPrompt) : {};
  const contract = { ...readContract(options, window, residual), ...promises, ...memoryParts.contract };
  const prompt = renderSharedReadPrompt(contract);
  const focused = memoryParts.contract.readTags?.focused === true;
  const clean = memoryParts.contract.readTags?.clean === true;
  const ask = (maxTokens: number): Promise<ExtractionReply | FocusedReply> => (scope.length && !silent
    ? (focused ? askFocused(options.model, prompt, { ...options.ask, maxTokens }, clean) : options.model(prompt, { ...options.ask, maxTokens }))
    : Promise.resolve({ text: "NO_DELTA", finish: "stop" }));
  let responseTokens = options.ask.maxTokens ?? DEFAULT_RESPONSE_TOKENS;
  let reply = await ask(responseTokens);
  const lineOptions = lineOptionsOf(memoryParts.contract.readTags);
  let parsed = parseSharedReadResponse(reply.text, options.story, options.state.blackboard.values, lineOptions);
  if (refusal(reply, parsed, responseTokens)) {
    const larger = Math.max(responseTokens * 2, 1024);
    const fits = !fitted.record || fitted.record.tokens <= inputBudget(fitted.record.contextLimit, larger).input;
    if (reply.finish === "length" && fits) responseTokens = larger;
    reply = await ask(responseTokens);
    parsed = parseSharedReadResponse(reply.text, options.story, options.state.blackboard.values, lineOptions);
  }
  const rawResponse = reply.text;
  const refused = refusal(reply, parsed, responseTokens);
  const witness = witnessKit?.(window);
  const first: Screened = refused
    ? { accepted: [], rejected: [{ line: rawResponse.slice(0, 500), reason: refused }], playerOnly: [] }
    : screenDeltas(parsed, residual, answered, window);
  const pending = answeredLater(first, window);
  const reask = pending.length ? await reaskPlayerOnly(options, contract, residual, answered, pending, responseTokens) : null;
  const joined = reask ? { accepted: [...first.accepted, ...reask.accepted], rejected: [...first.rejected, ...reask.rejected] } : first;
  const acted = screenActs(joined.accepted, options.story, window);
  const screened = { accepted: acted.accepted, rejected: [...joined.rejected, ...acted.notes] };
  const claims = lineOptions.clean ? (await import("./claimLines")).attributeClaims(parsed.memory, window, options.story.roster) : { lines: parsed.memory, rejected: [] };
  const lines = resolveReadLines(parsed.facts.map((fact) => attributed(fact, window)),
    claims.lines.map((line) => attributed(castMemory(line, options.story.roster), window)), memoryParts.rows);
  const audit: SharedReadAudit = {
    id: createId({ prompt, rawResponse, at: Date.now() }),
    createdAt: new Date().toISOString(),
    priority: options.priority,
    reason: options.reason,
    contractHash: hashContract(contract),
    scope: residual.map((entry) => entry.key),
    window: { from: window.from, to: window.to },
    prompt,
    rawResponse,
    acceptedDeltas: [...(judged?.deltas ?? []), ...screened.accepted],
    rejected: [...parsed.rejected, ...screened.rejected, ...(refused ? [] : [...claims.rejected, ...lines.rejected])],
    ...(parsed.sceneBreak ? { sceneBreak: parsed.sceneBreak } : {}),
    ...(parsed.place && !refused ? { unlistedPlace: parsed.place.label } : {}),
    ...(judged ? { judged: { keys: judged.answered, model: judged.model, confidences: judged.confidences, ...(judged.fallback ? { fallback: judged.fallback } : {}) } } : {}),
    ...(failure.message !== undefined ? { judged: { keys: [], model: null, confidences: {}, fallback: "error", error: failure.message } } : {}),
    ...(fitted.record ? { budget: { ...fitted.record, maxTokens: responseTokens } } : {}),
    ...(fitted.trimmedFrom !== null ? { trimmedFrom: fitted.trimmedFrom } : {}),
    ...(fitted.truncated.length ? { truncated: fitted.truncated } : {}),
    ...(window.ooc ? { outOfCharacter: window.ooc } : {}),
    ...(window.form ? { windowForm: window.form } : {}),
    ...(reask ? { reask: { keys: reask.keys, rawResponse: reask.rawResponse, accepted: reask.accepted.map((entry) => entry.delta.q) } } : {}),
    ...(!refused && options.openPromises && parsed.promises?.length ? { promiseLines: parsed.promises } : {}),
    ...(witness ? { witness } : {}),
    ...("passes" in reply ? { focusedPasses: reply.passes } : {}),
    ...(calls.length ? { spanId: calls[calls.length - 1] } : {}),
  };
  // A refused response is refused whole: the lines that survived a truncation are not more
  // trustworthy than the ones that did not, and the fact/memory/arc lines have no bound of their own.
  if (refused) return { audit, facts: [], memory: [], arcs: [], epistemic: [], ledger: [] };
  return {
    audit,
    facts: lines.facts,
    memory: lines.memory,
    arcs: parsed.arcs,
    epistemic: parsed.epistemic,
    ledger: parsed.ledger,
  };
}
export { sharedReadWindow, transcriptPrefixCost } from "./sharedReadEntry";
