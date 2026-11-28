import type { GuideTopic } from "./guideTopics";

export const AGENDA_TOPICS = {
  "adaptive-agendas": {
    title: "Adaptive agendas",
    fields: "roster[].agenda[].priority, methods[], id, steps, when, abandon_when, limit, ends[], label, steps[].asks",
    text: "agenda {priority 1-5, methods [{id, steps, when?, abandon_when?, limit?}] (at most 3; replaces steps), ends [{id, when, label?}] (first listed wins)}. "
      + "In code at a turn: the first way whose when holds and abandon_when does not is taken; abandon_when on the way in use latches agenda_<m>_<a>_left_<way> "
      + "and it is never taken again. An end latches agenda_<m>_<a>_end and stops the plan; never faction membership. steps[].asks: member id or player adds "
      + "\"you could ask\". Aim, way, limit and asks reach only that member (top 2 by priority). Switch off: ways pause.",
  },
} as const satisfies Record<string, GuideTopic>;
