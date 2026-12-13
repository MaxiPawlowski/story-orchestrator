export const QUEST_GUIDE_TOPICS = {
  quests: {
    title: "Quests and milestones",
    fields: "quests[], visible_when, offered_when, done_when, failed_when, steps[], optional, alternative_of, requires, progress, labels, giver, reward, promise, milestones[]",
    text: "Lifecycle is computed every turn: hidden until visible_when (the acceptance), offered while offered_when holds, then active; it closes once on a resolution and latches. "
      + "done_when is the resolution done, failed_when the resolution failed (failed wins), reward a consequence of done. done_when defaults to every required step: optional steps are "
      + "skipped, alternative_of groups need one. requires: an id (its done) or {quest, resolution: [ids]}. Milestones {id, title, when, secret}.",
  },
  "quest-resolutions": {
    title: "Quest resolutions",
    fields: "resolutions[], id, when, label, recap, from, precedence, hold_when_ambiguous, quest_<id>_closed",
    text: "resolutions [{id, when, label, recap, from, consequences}] name how a quest can end, beside done and failed; label is player copy shown only once reached. "
      + "from [active] by default; offered lets the player decline. Time alone never closes an offered quest, except a neutral id lapsed. Two endings that can both hold need "
      + "precedence [ids], first wins, unless one key's literals tell them apart; hold_when_ambiguous keeps the quest open instead. Gates read quest_<id>_closed (== or in).",
  },
  "quest-consequences": {
    title: "Quest consequences",
    fields: "consequences[], when, set, effects, label, visible_when",
    text: "consequences [{id, when, set, effects, label, visible_when}] apply once, at the close, read against that boundary: when is the method clause (\"if violence was used\"); "
      + "false then, never later. set writes declared code qualities (adds summed once, never faction standing: gate a faction move on the resolution); effects switch world_info, "
      + "cast_changes, npc_replies (onEnter). The player sees label once applied and visible_when holds. Other quests see them next boundary.",
  },
  situations: {
    title: "Quest situations",
    fields: "stakes, stakeholders[], who, wants, discoveries[]",
    text: "A quest is also a situation: stakes (author copy, at most 400 characters) says what is at stake; stakeholders [{who, wants}] name a roster id or a faction id and what "
      + "they want there. A want reaches only that character's private notes (a faction's want, its members'), stakes go with it and to the story director, all through the "
      + "secret filter, only while the quest is open; never a player surface. discoveries [\"people:<entry>.<fact>\" or \"places:<entry>.<fact>\"] name the codex facts that belong to it.",
  },
  "quest-pressures": {
    title: "Quest pressures",
    fields: "pressures[], id, label, max, advance, recede, every, parts, days, at, value, visible_when, pressure_<quest>_<id>",
    text: "Int 0..max, moves while the quest is open. Rules: {when: gate} counts each time it turns true; {every: {parts|days}} counts story time (needs the clock). "
      + "Never talk alone: gates on message_count, turns, elapsed or waits are refused. at [{value, label, set, effects}] latches once: set writes code qualities "
      + "(no standing, quest latch, promise or pressure), effects world_info, cast_changes, npc_replies. Player sees it only on a clock widget bound to it, while visible_when holds.",
  },
  "situation-recipes": {
    title: "Situation recipes",
    fields: "quests[], resolutions[], consequences[], author_note",
    text: "Six starting points for a side quest: competing claimants, a contested truth, a costly rescue, a negotiation, a promise under pressure, an expiring opportunity. "
      + "Each has stakeholder slots, the pressure if ignored, and 2-4 endings with a cost and an aftermath feature. readSituation shows one; applySituation adds its quest and keys "
      + "(prefixed by the quest id) with invented content to rename. giver becomes the quest giver, other slots go to author_note, the pressure to pressures.ignored. A starting point, never a quota.",
  },
} as const;
