import { askText } from "@extraction/modelRoute";
import { stripChannelNoise } from "@extraction/parse";
import { protectsSecret } from "@memory/epistemic";
import { heldSecrets, keptFrom, withoutSecrets, type HeldSecret } from "@memory/heldSecrets";
import type { MemoryEntry } from "@memory/index";
import { gateSummary, K2C_WINDOW, k2PrivacyPrompt, privacyItems, type HeldItem } from "@memory/summaryPrivacy";
import { contentWords, RESTATE_MIN_SHARED_WORDS } from "@memory/words";
import type { MemoryCoordinatorDeps } from "./coordinators/memoryCoordinator";
import { namesForRosterId } from "./roster";

export const PRIVACY_READ_TOKENS = 256;

export function privacySecrets(items: readonly HeldItem[], cast: readonly string[]): HeldSecret[] {
  const names = new Set([...cast, ...items.flatMap((item) => [item.holder, item.hiddenFrom ?? ""])].flatMap((name) => [...contentWords(name)]));
  return items.flatMap((item, at) => {
    const kept = new Set([...contentWords(item.content)].filter((word) => !names.has(word)));
    return kept.size < RESTATE_MIN_SHARED_WORDS ? [] : [{ entryId: `privacy-${at}`, phrasings: [kept], knowers: new Set<string>(), onlyFrom: null }];
  });
}

export async function summaryPrivacy(deps: MemoryCoordinatorDeps, entry: MemoryEntry, window: { from: number; to: number }): Promise<MemoryEntry> {
  if (deps.getMemory().settings.tellingCheck !== true || !entry.text) return entry;
  const story = deps.getStory();
  const cast = story ? story.roster.flatMap((member) => namesForRosterId(story, member.id)) : [];
  const transcript = deps.hosts.chat.chatWindow(window.from, window.to).messages.slice(-K2C_WINDOW)
    .map((message) => `[${message.messageId}] ${message.speaker}: ${message.text}`).join("\n");
  const pass = entry.tier === "short_term" ? "shortTerm" : "sceneSummary";
  const ask = async (prompt: string, maxTokens: number) => stripChannelNoise(await askText(deps.model, prompt, { role: "synthesis", pass, maxTokens }));
  const read = await ask(k2PrivacyPrompt(transcript, entry.text), PRIVACY_READ_TOKENS).then((reply) => ({ items: privacyItems(reply) }), () => null);
  const epistemic = deps.getMemory().epistemic;
  const held: HeldItem[] = [
    ...epistemic.filter(protectsSecret).map((row) => ({ holder: row.subject, ...(row.hiddenFrom ? { hiddenFrom: row.hiddenFrom } : {}), content: row.content })),
    ...(read?.items ?? []),
  ];
  const secrets = [...heldSecrets(epistemic, cast), ...privacySecrets(read?.items ?? [], cast)];
  const gated = await gateSummary(entry.text, held, {
    restates: (text) => keptFrom(text, secrets, null), drop: (text) => withoutSecrets(text, secrets, null),
    reask: (prompt) => ask(prompt, Math.max(PRIVACY_READ_TOKENS, Math.ceil(entry.text.length / 2))),
  }).catch(() => ({ text: withoutSecrets(entry.text, secrets, null), outcome: "dropped" as const }));
  deps.journal?.(`summary privacy check: ${gated.outcome}`, `${read ? read.items.length : "no"} private telling(s) read, ${held.length} held item(s), `
    + `${entry.text.length} -> ${gated.text.length} characters`);
  return gated.text === entry.text ? entry : { ...entry, text: gated.text };
}
