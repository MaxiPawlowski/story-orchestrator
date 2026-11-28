import type { GuideTopic } from "./guideTopics";

export const CHECK_TOPICS = {
  checks: {
    title: "Checks",
    fields: "checkpoints[].checks[], transitions[].check, roll, modifiers[], narrate, outcome, twist, when, hint, hint_when",
    text: "A seeded roll once per visit: {id, label, quality (code bool), roll {sides, target, dice}, modifiers [{q, v, add, label}], narrate public|hidden}. "
      + "Total = dice + holding modifiers; quality = total >= target. outcome {quality, bands: margin, partial_margin} writes miss|weak|strong; "
      + "twist {quality}: all dice equal. A transition check is tried when its other gate parts hold. A checkpoint check with when (gate on declared keys, "
      + "not its own) waits until when holds, rolls once a visit; a swipe undoes it. The next reply is told the outcome; public adds a chip. "
      + "Pending public: replies stop at the attempt (checkPending). "
      + "Public modifier hint: help, no dice; hint_when gates it.",
  },
} as const satisfies Record<string, GuideTopic>;

export const CHECK_DICE_TOPICS = {
  "check-dice": {
    title: "Check costs, advantage and pushes",
    fields: "outcome.costs, outcome.twist_cue, advantage, push_cost",
    text: "outcome.costs (1-4 lines, 120): a weak success names one, picked by a seeded draw per visit; none named without costs. "
      + "outcome.twist_cue (2+ dice): what a twist means. Narration only. Naming a place or person the player may not know warns (check-cost-names-unknown). "
      + "advantage (-4..4, not 0): extra dice, keep the `dice` highest (negative: lowest); twist counts kept dice. "
      + "After a public miss a Push chip fills a fixed line; sent while it stands missed, the check rolls once more (push:<id> dice), once a visit, no model. "
      + "A push miss costs push_cost (public, 120) or the weak cost.",
  },
} as const satisfies Record<string, GuideTopic>;
