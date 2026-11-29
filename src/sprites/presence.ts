import type { SpriteChatMessage } from "@services/stHost/sprites";

export const RECENT_REPLIES = 4;

export function recentSpeakers(length: number, message: (id: number) => SpriteChatMessage | null | undefined,
  reads: (message: SpriteChatMessage) => ReadonlyArray<{ who: string }>, narration: string, cast: ReadonlyArray<{ name: string }>,
  faced: ReadonlySet<string> = new Set(), replies = RECENT_REPLIES): Set<string> {
  const recent = new Set<string>(faced);
  let counted = 0;
  for (let id = length - 1; id >= 0 && counted < replies; id -= 1) {
    const entry = message(id);
    if (!entry || entry.isUser || entry.isSystem) continue;
    counted += 1;
    recent.add(entry.name);
    for (const read of reads(entry)) recent.add(read.who === narration ? entry.name : read.who);
  }
  return cast.some((actor) => recent.has(actor.name)) ? recent : new Set();
}

export const cue = (name: string, speaking: string | null, standing: string | null, recent: ReadonlySet<string>) =>
  ({ speaking: name === speaking || name === standing, present: recent.size ? recent.has(name) : undefined });
