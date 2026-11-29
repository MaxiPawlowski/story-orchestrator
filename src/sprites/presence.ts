import type { SpriteChatMessage } from "@services/stHost/sprites";

export const RECENT_REPLIES = 4;

export function recentSpeakers(length: number, message: (id: number) => SpriteChatMessage | null | undefined,
  reads: (message: SpriteChatMessage) => ReadonlyArray<{ who: string }>, narration: string, replies = RECENT_REPLIES): Set<string> {
  const recent = new Set<string>();
  let counted = 0;
  for (let id = length - 1; id >= 0 && counted < replies; id -= 1) {
    const entry = message(id);
    if (!entry || entry.isUser || entry.isSystem) continue;
    counted += 1;
    recent.add(entry.name);
    for (const read of reads(entry)) recent.add(read.who === narration ? entry.name : read.who);
  }
  return recent;
}
