import type { GuideTopic } from "./guideTopics";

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
