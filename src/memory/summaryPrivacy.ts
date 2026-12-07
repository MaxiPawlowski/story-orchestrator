import type { HeldSecret } from "./heldSecrets";
import { contentWords, RESTATE_MIN_SHARED_WORDS } from "./words";

export interface HeldItem { holder: string; hiddenFrom?: string; content: string }

export function privacySecrets(items: readonly HeldItem[], cast: readonly string[]): HeldSecret[] {
  const names = new Set([...cast, ...items.flatMap((item) => [item.holder, item.hiddenFrom ?? ""])].flatMap((name) => [...contentWords(name)]));
  return items.flatMap((item, at) => {
    const kept = new Set([...contentWords(item.content)].filter((word) => !names.has(word)));
    return kept.size < RESTATE_MIN_SHARED_WORDS ? [] : [{ entryId: `privacy-${at}`, phrasings: [kept], knowers: new Set<string>(), onlyFrom: null }];
  });
}

export const K2_HEADER = "[SUMMARY CHECK — output the summary text only. Do NOT continue the roleplay.]";

export function k2ReaskPrompt(summary: string, held: readonly HeldItem[]): string {
  return [
    K2_HEADER,
    "This summary is shown to every character. It must not restate anything in the held list: each item is known only to the character named and kept from the others.",
    "Held:",
    ...held.map((item) => `- ${item.holder}${item.hiddenFrom ? ` (kept from ${item.hiddenFrom})` : ""}: ${item.content}`),
    "",
    "Summary:",
    summary,
    "",
    "Write the summary again with every held detail left out and everything else kept, in the same voice and length. Output only the new summary.",
    "",
    "Output:",
  ].join("\n");
}

export type GateOutcome = "clean" | "reasked" | "dropped" | "dropped-after-reask";

export interface GateDeps {
  restates: (text: string) => boolean;
  drop: (text: string) => string;
  reask?: (prompt: string) => Promise<string>;
  clean?: (raw: string) => string;
}

export async function gateSummary(text: string, held: readonly HeldItem[], deps: GateDeps): Promise<{ text: string; outcome: GateOutcome; prompt?: string; reply?: string }> {
  if (!deps.restates(text)) return { text, outcome: "clean" };
  if (!deps.reask) return { text: deps.drop(text), outcome: "dropped" };
  const prompt = k2ReaskPrompt(text, held);
  const reply = (deps.clean ?? ((raw: string) => raw))(await deps.reask(prompt)).trim();
  if (reply && !deps.restates(reply)) return { text: reply, outcome: "reasked", prompt, reply };
  return { text: deps.drop(reply || text), outcome: "dropped-after-reask", prompt, reply };
}

export const K2C_HEADER = "[PRIVACY CHECK — output structured lines only. Do NOT continue the roleplay or write as any character.]";
export const K2C_WINDOW = 16;

export function k2PrivacyPrompt(transcript: string, summary: string): string {
  return [
    K2C_HEADER,
    "The summary below is shown to every character. List each thing in it that the transcript shows one character told another in private (out of",
    "others' earshot, or asked to be kept), or that a character keeps from someone, one per line:",
    "[hiding] Teller from <whoever must not hear it, or everyone> | that thing",
    "Only what the transcript shows; use names as written there. If there is none, output NONE.",
    "",
    "Transcript:",
    transcript || "(empty)",
    "",
    "Summary:",
    summary,
    "",
    "Output:",
  ].join("\n");
}

export function privacyItems(reply: string, clean: (raw: string) => string = (text) => text): HeldItem[] {
  return clean(reply).split(/\r?\n/).flatMap((line) => {
    const hit = /^\[hiding\]\s*(.+?)\s+from\s+(.+?)\s*\|\s*(.+)$/i.exec(line.trim());
    return hit && hit[3].trim() ? [{ holder: hit[1].trim(), hiddenFrom: hit[2].trim(), content: hit[3].trim() }] : [];
  });
}
