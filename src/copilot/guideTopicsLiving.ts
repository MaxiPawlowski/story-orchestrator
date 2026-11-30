import type { GuideTopic } from "./guideTopics";

export const LIVING_TOPICS = {
  "scene-test": {
    title: "Scene test",
    fields: "living.scene_test, chaos, min_gap",
    text: "living.scene_test {chaos: {from: \"tension\"}, min_gap 0-5 (default 2)}: before the director writes a turning point, one seeded draw (chat, story, turning point, "
      + "the turn it was first planned) gives expected, altered or interrupt; odds (chaos+1)/7 with chaos = smoothed tension 0-4, interrupt 40% of the unexpected. "
      + "Altered: exactly one of place, cast, timing or an obstacle changes. Interrupt: a world event advances an open thread first; within min_gap turning points of "
      + "the last interrupt it becomes altered. Frozen once, never re-rolled; author-only; never the player's act; not on liv_open.",
  },
  "director-candidates": {
    title: "What the world answers now",
    fields: "stagecraft.livingCandidates",
    text: "Install switch, no authored field: before the living director writes a turning point, code lists up to 6 candidates (a quest consequence since the "
      + "last turning point, a relationship axis moved 2+ steps, room to recover after a peak), scores them with fixed weights (player cause +3, urgency, "
      + "-1.5 per same kind in the last 3, +0.5 for the scene test's thread), breaks ties with a seeded draw and freezes the choice. The director writes the "
      + "chosen answer and must name it. No candidate = the old prompt. Author view only.",
  },
  branching: {
    title: "Branches that follow the player",
    fields: "features.branching, features.prefetch, stagecraft.branchingEnabled, stagecraft.prefetchEnabled, judge.uses.divergence",
    text: "Authored turning points with exits and an anchor after them; never where the living director writes. Once per committed player turn the judge "
      + "reads whether it fits an exit (questions, talk, OOC never count); 2 'none' in a row at p>=0.8, or one at p>=0.97, writes liv_b<n>_way, rejoining "
      + "the next anchor. Prefetch writes one way out ahead. One live branch per turning point. Its way in is an observable state, never what the player "
      + "asks. Unmet 24 boundaries, or passed by a later reading, it retires (rollback-safe). features.branching/prefetch off declines it.",
  },
} as const satisfies Record<string, GuideTopic>;
