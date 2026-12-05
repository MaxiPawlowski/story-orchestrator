import { isClosed, pendingStatus, questStatus, valueReader } from "@engine/quests";
import { moodKey, type NormalizedStory, type PrimitiveValue } from "@engine/schema";
import { isLive } from "./provenance";
import { RELATION_ENDED_VALUE, relationField } from "./relations";
import { RELATION_ACTIVE } from "./parse";
import { ledgerKey } from "./ledger";
import { RETIRE_QUOTE_MIN_CHARS, RETIRE_QUOTE_MIN_WORDS } from "./removalEvidence";
import { contentWords } from "./words";
import type { LedgerEntry, ParsedLedgerSignal } from "./types";

export const FLIP_HELD = "held: no message in the scene shows the new value";
export const STEP_DOWN_HELD = "held: a removal needs a quote of at least two words";

export interface HeldFlip {
  key: string;
  value: string;
  evidence: string;
  reason: string;
}

const groundWords = (signal: ParsedLedgerSignal): Set<string> => {
  const value = signal.value.trim();
  if (signal.object && (value === RELATION_ACTIVE || value === RELATION_ENDED_VALUE)) return contentWords(`${signal.field.replace(/_/g, " ")} ${signal.object}`);
  return contentWords(value);
};

export const flipGrounded = (signal: ParsedLedgerSignal, scene: readonly string[]): boolean => {
  const words = groundWords(signal);
  return words.size > 0 && scene.some((text) => {
    const said = contentWords(text);
    return [...words].every((word) => said.has(word));
  });
};

export function heldFlips(signals: readonly ParsedLedgerSignal[], ledger: readonly LedgerEntry[], scene: readonly string[]): { kept: ParsedLedgerSignal[]; held: HeldFlip[] } {
  const held: HeldFlip[] = [];
  const kept = signals.filter((signal) => {
    const field = signal.object ? relationField(signal.field.trim(), signal.object) : signal.field.trim();
    const key = ledgerKey(signal.entity, field);
    const previous = ledger.filter((entry) => ledgerKey(entry.entity, entry.field) === key).at(-1);
    const flips = Boolean(previous && isLive(previous) && previous.value.trim().toLowerCase() !== signal.value.trim().toLowerCase());
    if (!flips || flipGrounded(signal, scene)) return true;
    held.push({ key: `${signal.entity}.${field}`, value: signal.value.trim(), evidence: previous?.value ?? "", reason: FLIP_HELD });
    return false;
  });
  return { kept, held };
}

export interface RemovalReading {
  delta: { q: string; v: PrimitiveValue };
  evidence: string;
}

const numeric = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

const stepsDown = (story: NormalizedStory, key: string, before: unknown, after: PrimitiveValue): boolean => {
  if (!key.startsWith("rel_") || !story.qualityByKey[key]?.step_rule) return false;
  const [from, to] = [numeric(before), numeric(after)];
  return from !== null && to !== null && to < from;
};

const moodChanges = (story: NormalizedStory, key: string, before: unknown, after: PrimitiveValue): boolean =>
  (story.life?.members ?? []).some((member) => moodKey(member.id) === key) && before !== undefined && before !== null && before !== "" && before !== after;

const failsQuest = (story: NormalizedStory, values: Readonly<Record<string, PrimitiveValue>>, key: string, after: PrimitiveValue): boolean =>
  (story.quests ?? []).some((quest) => !isClosed(questStatus(quest, valueReader(values))) && pendingStatus(quest, valueReader({ ...values, [key]: after })) === "failed");

export const isRemoval = (story: NormalizedStory, values: Readonly<Record<string, PrimitiveValue>>, key: string, after: PrimitiveValue): boolean =>
  stepsDown(story, key, values[key], after) || moodChanges(story, key, values[key], after) || failsQuest(story, values, key, after);

export const strongQuote = (evidence: string): boolean => {
  const quote = evidence.trim();
  return quote.length >= RETIRE_QUOTE_MIN_CHARS && quote.split(/\s+/).filter((word) => /\w/.test(word)).length >= RETIRE_QUOTE_MIN_WORDS;
};

export function heldRemovals<T extends RemovalReading>(story: NormalizedStory, values: Readonly<Record<string, PrimitiveValue>>, readings: readonly T[]): { accepted: T[]; held: HeldFlip[] } {
  const held: HeldFlip[] = [];
  const accepted = readings.filter((reading) => {
    if (strongQuote(reading.evidence) || !isRemoval(story, values, reading.delta.q, reading.delta.v)) return true;
    held.push({ key: reading.delta.q, value: String(reading.delta.v), evidence: reading.evidence, reason: STEP_DOWN_HELD });
    return false;
  });
  return { accepted, held };
}

export interface FlipDeps {
  getMemory: () => { settings: { removalHold?: boolean } };
  hosts: { chat: { chatWindow: (from: number, to: number) => { messages: ReadonlyArray<{ text: string }> } } };
  journal?: (summary: string, note: string) => void;
}

export function keptFlips(signals: ParsedLedgerSignal[], ledger: readonly LedgerEntry[], window: { from: number; to: number }, deps: FlipDeps): ParsedLedgerSignal[] | null {
  if (deps.getMemory().settings.removalHold !== true) return null;
  const { kept, held } = heldFlips(signals, ledger, deps.hosts.chat.chatWindow(window.from, window.to).messages.map((message) => message.text));
  const note = held.map((entry) => `${entry.key}: "${entry.evidence}" kept, not "${entry.value}"`).join("; ");
  if (held.length) deps.journal?.(`${held.length} ledger change(s) held: no message in the scene shows the new value`, note);
  return kept;
}

export const REMOVALS_HELD = "removal reading(s) held: a step down, a mood change or a failed quest needs a quote of two words or more";

export function keptRemovals<T extends RemovalReading>(on: boolean, story: NormalizedStory | null, values: Readonly<Record<string, PrimitiveValue>>, readings: T[],
  held: (summary: string, rows: HeldFlip[]) => void): T[] | null {
  if (!on || !story) return null;
  const result = heldRemovals(story, values, readings);
  held(`${result.held.length} ${REMOVALS_HELD}`, result.held);
  return result.accepted;
}
