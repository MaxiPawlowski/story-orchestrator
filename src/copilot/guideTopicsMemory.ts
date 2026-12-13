import type { GuideTopic } from "./guideTopics";

export const MEMORY_TOPICS = {
  "inner-voice": {
    title: "Inner voice",
    fields: "memory.innerBeat, memory.harvestReasoning, spikes.thoughtCarry",
    text: "A beat is a one-line private intent for each likely speaker, built on the player's newest line, a different move from its last two; "
      + "a narrator's beat is about the world only, third person, naming no self-voiced member. With none fresh, the carried thought reuses that "
      + "character's own stated aim from its last reasoning (no call, own block only). Author drives and motives; the carry needs a thinking reply model.",
  },
  "private-memories": {
    title: "Private memories",
    fields: "memory.rowAudience, memory.truthAuthority",
    text: "A row tagged character= reaches only that member's prompt in every tier; never the shared prompt, mirror, canon, chapters or the player's Memory tab. "
      + "A tag naming nobody in the roster hides the row from everyone. truthAuthority: a row from a narrator/member line naming what no story source knows "
      + "stays provisional (memory only; not canon, chapters, warden facts, mirror) until the player names it or the author locks/edits it.",
  },
} as const satisfies Record<string, GuideTopic>;
