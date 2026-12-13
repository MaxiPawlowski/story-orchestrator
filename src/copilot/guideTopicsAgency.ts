import type { GuideTopic } from "./guideTopics";

export const AGENCY_TOPICS = {
  "objective-agency": {
    title: "Objectives and player agency",
    fields: "checkpoints[].agency, objective_block",
    text: "agency.objective_kind: world_pressure (the world presses on its own) or player_action (the world sets up the choice and stops). "
      + "Defaults: narration never writes the player accepting, refusing or acting, nor decides what they feel. alternate: a beat to recover to on refusal "
      + "(never the beat itself). player_attempts_only: the world decides whether the attempt works. skip: false takes Skip ahead away here. "
      + "decisive_act player|any (absent: player at a critical/peak target or a beat with a check): companions set the act up, the player lands it; "
      + "a climax fight or risk gets a check (climax-without-check). objective_block: off stops the objective line.",
  },
} as const satisfies Record<string, GuideTopic>;

export const DISCOVERY_TOPICS = {
  discoveries: {
    title: "Discoveries",
    fields: "checkpoints[].discoveries",
    text: "discoveries: [\"people:<entry>.<fact>\" | \"places:<entry>.<fact>\"], 1-6, in order. The next fact is the first not yet known; it is offered "
      + "(one line in the narrator's direction: let the player find this if their effort earns it, nothing beyond it) once the player's turns in the beat hold "
      + "more efforts (a question or an investigation verb) than facts already found, and stays on offer until its own known_when latches. Unknown-entity "
      + "and held-secret text is never offered; the stuck ladder's first lead waits while one is on offer. Keep later facts' lore out with lore_while on "
      + "the earlier fact's latch (discovery-in-open-lore). Setting pacing.discoveries.",
  },
} as const satisfies Record<string, GuideTopic>;

export const AGENCY_DIAGNOSTIC_TOPICS = {
  "agency-alternate-unknown": "objective-agency",
  "agency-alternate-is-self": "objective-agency",
  "climax-without-check": "objective-agency",
  "discovery-in-open-lore": "discoveries",
} as const;
