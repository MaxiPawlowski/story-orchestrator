import type { HeldSecret } from "./heldSecrets";
import type { HeldItem } from "./summaryPrivacy";
import { contentWords, RESTATE_MIN_SHARED_WORDS } from "./words";

export function privacySecrets(items: readonly HeldItem[], cast: readonly string[]): HeldSecret[] {
  const names = new Set([...cast, ...items.flatMap((item) => [item.holder, item.hiddenFrom ?? ""])].flatMap((name) => [...contentWords(name)]));
  return items.flatMap((item, at) => {
    const kept = new Set([...contentWords(item.content)].filter((word) => !names.has(word)));
    const hiddenFrom = item.hiddenFrom ? [item.hiddenFrom] : [];
    return kept.size < RESTATE_MIN_SHARED_WORDS ? [] : [{ entryId: `privacy-${at}`, phrasings: [kept], knowers: new Set<string>(), onlyFrom: null, hiddenFrom }];
  });
}
