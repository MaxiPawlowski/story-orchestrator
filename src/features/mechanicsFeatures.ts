import type { Feature } from "./registry";
import { authorGuideDoc } from "./guideLinks";
import { settingsAt } from "./where";

export const MECHANICS_FEATURES: readonly Feature[] = [
  {
    id: "side-pass-hygiene", name: "Side passes", area: "setup", audience: "author",
    oneLine: "The background model calls around each reply wait less and run only when they can matter.",
    what: "Seven switches, each keeping its feature on: the lore pick waits at most 1.5 seconds a turn; the speaker director's model call runs only "
      + "when the judge and the rules have not chosen, beside the judge rather than after it; a reply never waits twice for the inner voice, "
      + "nor for one still being prepared after its wait has passed; on a plain llama.cpp server with two slots, background calls use their own slot so the reply's cache is kept; "
      + "passes whose output nobody uses in this chat run less often; judge calls a reply waits on go ahead of background judge checks; "
      + "and a stall re-check that keeps finding nothing waits longer each time.",
    where: settingsAt("#so-side-pass-lore-budget", "Models › Side passes"),
    settings: ["sidePass.loreBudget", "sidePass.directorSkip", "sidePass.innerWait", "sidePass.sideSlot", "sidePass.cadence", "sidePass.judgeLanes", "sidePass.stallBackoff"],
    doc: "setup/settings-reference.md", status: "shipped", needs: ["story"],
  },
  {
    id: "seeded-lore-chance", name: "Same lore on a swipe", area: "world", audience: "author",
    oneLine: "A story lorebook entry with a trigger chance gives the same answer for every swipe and replay of one turn.",
    what: "SillyTavern rolls an entry's trigger chance afresh on every generation, so a swipe could get different lore than the reply it replaces. For the "
      + "lorebooks of the story this chat plays, the extension decides that chance once per turn from a seed, on the scan copy only; the lorebook file is not "
      + "changed. Sticky entries keep SillyTavern's own roll. Inclusion groups that pick at random are named in Repair. No model call.",
    where: settingsAt("#so-wi-seeded-chance", "World & lore › Same lore on a swipe"),
    settings: ["worldInfo.seededChance"], doc: "setup/settings-reference.md", status: "shipped", needs: ["story"],
  },
  {
    id: "cross-voice-trim", name: "Cut lines written for someone else", area: "characters", audience: "player",
    oneLine: "A reply that goes on to write another character's lines, or yours, is cut where those lines begin.",
    what: "Right after a reply arrives, before the story reads it, the reply is cut at the first line headed with another character's name or yours; "
      + "a reply that opens with such a line loses only that line and the spoken lines under it. A paragraph that gives quoted words to a cast member "
      + "who is in the group and speaks on their own turn (\"Go,\" Name said) is removed too; in the narrator's reply also a quote after that member's own line "
      + "(Name shrugs. \"Fine,\" he says), with that lead-in. The narrator's reply also loses each sentence where such a member acts (Name nods); "
      + "one that only places them stays. With a narrator in the group, a member's reply loses a sentence telling how the world answers "
      + "(the arrow strikes, more foes round the corner), and the narrator's reply one that retells what a member already told this round. "
      + "Your own words echoed back are kept. A reply that would be left nearly empty is kept as written and noted in the story log. "
      + "A reply that opens with its speaker's name before its first action (Name *walks in*) has the name moved inside it. Thinking is never changed. No model call.",
    where: settingsAt("#so-cross-voice-trim", "Speaker direction › Cut lines written for someone else"),
    settings: ["talk.crossVoiceTrim"], doc: "setup/settings-reference.md", status: "shipped", needs: ["group-chat", "story"],
  },
  {
    id: "prose-repairs", name: "Fewer looks, stares and dashes", area: "characters", audience: "player",
    oneLine: "Trims the two prose habits measured most often in replies: looks tacked onto sentences, and dashes.",
    what: "Right after a reply arrives, before the story reads it, two repairs run, each with its own switch. A look added after a comma "
      + "(\"…, her gaze fixed on the door\") is cut, so the sentence ends at its action; a look that is the sentence itself stays. The narration keeps "
      + "one dash or dash pair, and the others become commas, or a full stop where a new sentence starts. Spoken lines, a line of yours and thinking "
      + "are never changed; a swipe gets the repairs again. A third switch gives older replies the same repairs in the copy the model is sent "
      + "(saved text never changes), so old habits stop teaching it. No model call. On by default; its blind ratings are still owed.",
    where: settingsAt("#so-gaze-repair", "Speaker direction › Fewer looks and stares"),
    settings: ["talk.gazeRepair", "talk.dashRepair", "talk.historyRepair"], doc: "setup/settings-reference.md", status: "shipped", needs: ["group-chat", "story"],
  },
  {
    id: "dry-names", name: "Protect names from the repetition penalty", area: "characters", audience: "player",
    oneLine: "The DRY repetition penalty no longer bends the cast's names into misspellings.",
    what: "DRY penalises repeating a stretch of text it has seen before, and a name the story uses often can come out misspelled. For each reply in "
      + "the story's chat, the cast's names, their given names and aliases and your name are added to the request's own DRY sequence breakers. "
      + "Only when the request already uses DRY (Text Completion); your preset is not changed.",
    where: settingsAt("#so-dry-names", "Speaker direction › Protect names from the repetition penalty"),
    settings: ["talk.dryNames"], doc: "setup/settings-reference.md", status: "shipped", needs: ["group-chat", "story"],
  },
  {
    id: "lore-budget-evidence", name: "Lore cut by the budget", area: "world", audience: "author",
    oneLine: "Records which story lore entries matched but did not fit SillyTavern's lore budget, and warns when the budget has no cap.",
    what: "Each reply's World Info scan is watched, read only. A story lorebook entry that matched but was cut because the lore budget ran out is "
      + "listed in the Author console under Cut by budget, and Repair names it once it is cut in 2 of the last 10 replies, with the book that used "
      + "the budget. Repair also notes when SillyTavern's lore budget has no cap and this story's lorebooks are large. Nothing is changed for you.",
    where: settingsAt("#so-wi-budget-evidence", "World & lore › Record lore cut by the budget"),
    settings: ["worldInfo.budgetEvidence"], doc: "setup/settings-reference.md", status: "shipped", needs: ["story"],
  },
  {
    id: "lore-lexical", name: "Word-match lore", area: "world", audience: "author",
    oneLine: "Matches lore entries against the recent chat by their words: a fallback when the judge is silent, a shortlist for the judge and a tie-break.",
    what: "A word-match score (BM25 over each entry's title, keys and text against the recent chat, the newest line counting double) helps lore "
      + "selection three ways, each with its own switch: when the judge cannot answer, the two best matches are forced instead of none; with more "
      + "than 12 entries, the judge is asked only about the 12 best matches (off by default: it dropped about half of the judge's picks); "
      + "and when the judge rates two entries the same, the better match goes first. No model call.",
    where: settingsAt("#so-wi-lexical-fallback", "World & lore › Word-match lore when the judge is silent"),
    settings: ["worldInfo.lexicalFallback", "worldInfo.lexicalPrefilter", "worldInfo.lexicalTiebreak"], doc: "setup/settings-reference.md", status: "shipped", needs: ["story"],
  },
  {
    id: "lore-hold-round", name: "Keep the lore picks for a round", area: "world", audience: "author",
    oneLine: "Lore is chosen once per message of yours and kept while the other characters reply.",
    what: "Before, the judge was asked about lore before every character's reply. Now its answer is kept for the round, until your next message, a "
      + "change of checkpoint, or a lore entry newly named in the chat. Each character still gets only the entries meant for them. Fewer judge calls.",
    where: settingsAt("#so-wi-hold-round", "World & lore › Keep the lore picks for a round"),
    settings: ["worldInfo.holdRound"], doc: "setup/settings-reference.md", status: "shipped", needs: ["story"],
  },
  {
    id: "lore-prefer-known", name: "Prefer lore you have met", area: "world", audience: "author",
    oneLine: "Lore about people, places and things you have not met ranks a little lower.",
    what: "An entry that names someone or something in the story's codex you have not met yet loses a little of the judge's rating before the cut, and "
      + "is never forced by word match alone. Characters may still know it; this only makes it less likely to be put in front of them.",
    where: settingsAt("#so-wi-prefer-known", "World & lore › Prefer lore you have met"),
    settings: ["worldInfo.preferKnown"], doc: "setup/settings-reference.md", status: "shipped", needs: ["story"],
  },
  {
    id: "lore-lifetime", name: "Lore ends with its chapter", area: "world", audience: "author",
    oneLine: "Lore a checkpoint switches on ends with its chapter, or at a checkpoint the story names, unless it is marked lasting.",
    what: "A checkpoint's lore switch now has an end. By default it lasts until the story leaves that checkpoint's chapter; `until` names the checkpoint "
      + "where it ends instead, and `lasting` keeps it on. The chat's lore is still rebuilt from its path, so swipes, rollbacks and reopening agree. "
      + "Studio warns when the lore switched on along one path is larger than about 2,500 tokens.",
    where: settingsAt("#so-wi-lore-lifetime", "World & lore › Lore ends with its chapter"),
    settings: ["worldInfo.loreLifetime"], doc: "setup/settings-reference.md", status: "shipped", needs: ["story"],
  },
  {
    id: "lore-while", name: "Lore while a gate holds", area: "world", audience: "author",
    oneLine: "A story's lore_while rows switch lorebook entries on (or off) while a gate holds, and back when it stops.",
    what: "Each row names a gate over the story's qualities and the entries it switches. The scan checks the gate against the current state every reply, "
      + "so the entry comes and goes with the state; swipes, rollbacks and reopening agree because the state does. The entries rest off in their files.",
    where: settingsAt("#so-wi-lore-while", "World & lore › Lore while a gate holds"),
    settings: ["worldInfo.loreWhile"], guideTopic: "lore-while", doc: authorGuideDoc("lore-while"), status: "shipped", needs: ["story"],
  },
  {
    id: "lore-editor-merge", name: "Lorebook editor keeps story writes", area: "world", audience: "player",
    oneLine: "A save from SillyTavern's lorebook editor keeps what the story wrote to that book meanwhile.",
    what: "SillyTavern's editor saves the whole book from the copy it shows, which could undo a lore change the story made after the editor opened it. "
      + "Its saves now go through the story's conditional save: when the book moved, the two versions are merged entry by entry, the editor winning where both changed one entry, "
      + "and the editor is redrawn from the merged book. This changes SillyTavern's own save.",
    where: settingsAt("#so-wi-editor-merge", "World & lore › Keep story lore when you edit a lorebook"),
    settings: ["worldInfo.editorMerge"], doc: "setup/settings-reference.md", status: "shipped", needs: [],
  },
  {
    id: "lore-state", name: "Scene state for lore", area: "world", audience: "author",
    oneLine: "The lore pick hears where you are, who is on stage, open quests and what you have met, and nicknames find their entries.",
    what: "The lore judge's question and the word match get a short scene state: the place, the members on stage with their other names, open quest "
      + "titles and the codex names you have met. A lore entry keyed on a name also fires on that character's or place's other names from the story, "
      + "on the scan's own copy only. No model call is added.",
    where: settingsAt("#so-wi-lore-state", "World & lore › Tell the lore pick where you are"),
    settings: ["worldInfo.loreState", "worldInfo.loreAliases"], doc: "setup/settings-reference.md", status: "shipped", needs: ["story"],
  },
  {
    id: "path-arc", name: "Pace by the road ahead", area: "authoring", audience: "author",
    oneLine: "The dramatic shape follows the turning points left on the way to an ending, and eases off after a climax.",
    what: "Where a beat has no tension target of its own, the story's dramatic shape is read at how far along the road the chat is: the turning points already "
      + "passed against those left on the shortest way to an ending, plus how long the current scene has run against its target length. It never goes back. "
      + "After the tension stayed critical for two readings and then fell, the pacing note does not push for more for three replies, unless the beat is "
      + "written as the peak. No model call. Not rated yet.",
    where: settingsAt("#so-authoring-path-arc", "Authoring › Prompt trials"),
    settings: ["pacing.pathArc"], guideTopic: "tension", doc: authorGuideDoc("tension"), status: "shipped", needs: ["story"],
  },
  {
    id: "stuck-ladder", name: "Help a stuck player with leads", area: "authoring", audience: "author",
    oneLine: "A gated scene that has stopped moving gets its authored leads one at a time, as world pressure.",
    what: "When no quality an exit of the current scene reads has changed for the scene's stuck_after player turns (6 by default), the narrator's private "
      + "direction carries the scene's first lead as something the world may make available; every three more quiet turns, the next lead; past the last one, "
      + "a general nudge toward the objective. Any change to a watched quality starts the count again. It never moves the story on and makes no model call. "
      + "Not rated yet.",
    where: settingsAt("#so-authoring-stuck-ladder", "Authoring › Prompt trials"),
    settings: ["pacing.stuckLadder"], guideTopic: "stuck-leads", doc: authorGuideDoc("stuck-leads"), status: "shipped", needs: ["story"],
  },
  {
    id: "hold-step-down", name: "Ease the pacing note after a long hold", area: "authoring", audience: "author",
    oneLine: "A beat that has sat at its tension target for a while stops hearing its level restated every reply.",
    what: "A trial, off until it is rated. While the tension holds near the target, every reply's pacing note says \"keep the tension near <level>\". "
      + "When the last six tension readings at the current checkpoint all sat within the drift threshold of the target, the note drops the level and asks for "
      + "one concrete development instead (someone acts, something arrives, something comes out). Escalate and ease notes are unchanged. No model call.",
    where: settingsAt("#so-authoring-hold-step-down", "Authoring › Prompt trials"),
    settings: ["pacing.holdStepDown"], guideTopic: "tension", doc: authorGuideDoc("tension"), status: "off-by-default", needs: ["story"],
  },
  {
    id: "hold-threshold", name: "Hold the next scene's threshold", area: "authoring", audience: "author",
    oneLine: "While an exit is one step away, the narrator brings the player to the next scene and leaves that scene to play out on screen.",
    what: "Derived each boundary from the story's values (no model call): an exit of the current scene is near when one of its read leaves already holds and at most "
      + "one read leaf is still open, when the scene judge already reads play heading there, or when a queued write would fire it. While one is near, the narrator's "
      + "private direction names the target scene by its public name and asks to stop at its threshold. Not on urgent exits, nor for an open stretch's arrival "
      + "(its pull says that); skipped when the name is an unknown entity or restates a held secret. On by default (owner 2026-12-12); not rated yet.",
    where: settingsAt("#so-authoring-hold-threshold", "Authoring › Prompt trials"),
    settings: ["pacing.holdThreshold"], guideTopic: "approach-lore", doc: authorGuideDoc("approach-lore"), status: "shipped", needs: ["story"],
  },
  {
    id: "decisive-act", name: "Leave the decisive act to the player", area: "authoring", audience: "author",
    oneLine: "At a climax companions help set the decisive act up, and the act that settles the scene stays the player's.",
    what: "Each beat has agency.decisive_act: player or any. Absent, it is derived: player on a beat whose tension target is critical or peak, or one with a check "
      + "(its own checks or a check on one of its exits), any elsewhere. While it is player, the guidance block carries one line saying the act that settles the "
      + "scene is the player's, and each companion's inner-beat task adds that they help set it up and leave the act to the player. No model call. "
      + "On by default (owner 2026-12-12); not rated yet.",
    where: settingsAt("#so-authoring-decisive-act", "Authoring › Prompt trials"),
    settings: ["pacing.decisiveAct"], guideTopic: "objective-agency", doc: authorGuideDoc("objective-agency"), status: "shipped", needs: ["story"],
  },
  {
    id: "discoveries", name: "Hand out discoveries by effort", area: "authoring", audience: "author",
    oneLine: "A beat's codex facts are found one at a time, each earned by the player's question or investigation.",
    what: "checkpoints[].discoveries lists 1-6 codex facts in order. Derived each turn (no model call): the next fact is the first not yet known; it is on offer "
      + "once the player's in-character turns in the beat hold more efforts (a question, or an investigation verb from a small English list) than facts found, "
      + "and stays on offer until its own known_when latches. While on offer the guidance block carries one line: let the player find it if their effort earns "
      + "it, nothing beyond it. Unknown-entity and held-secret text is never offered; the stuck ladder's first lead waits. On by default (owner 2026-12-12); not rated yet.",
    where: settingsAt("#so-authoring-discoveries", "Authoring › Prompt trials"),
    settings: ["pacing.discoveries"], guideTopic: "discoveries", doc: authorGuideDoc("discoveries"), status: "shipped", needs: ["story"],
  },
  {
    id: "pacing-engagement", name: "Tell a stalled scene from an engaged one", area: "authoring", audience: "author",
    oneLine: "Before pacing pushes a quiet scene on, it reads why the scene is quiet and answers that instead.",
    what: "A scene where no exit has moved is classed from what the story already records, first match wins: an aftermath (a climax just eased or a "
      + "resolution landed) and a relationship scene (a feeling, mood or label moved, or a promise was made) are left alone, with no lead and no pull; a "
      + "pressure that crossed a threshold is shown through its consequence; a player's question gets the next lead as information, not pressure; only a "
      + "scene repeating itself (nothing new remembered, same place) gets the usual stuck leads. The strongest open-stretch pull (only at the stretch's "
      + "turn limit) names the pressure or that deadline, never someone invented urging. No model call. Not rated yet.",
    where: settingsAt("#so-authoring-engagement", "Authoring › Prompt trials"),
    settings: ["pacing.engagement"], guideTopic: "stuck-leads", doc: authorGuideDoc("stuck-leads"), status: "shipped", needs: ["story"],
  },
  {
    id: "living-leads", name: "Several ways into a written turning point", area: "authoring", audience: "author",
    oneLine: "Each turning point the living director writes can be reached two or three different ways.",
    what: "The living director answers the way into its next turning point as two or three leads that differ in kind (a place, a person, an object or a choice); "
      + "any one of them, or the usual few turns of pace, heads the story there. Still one move per reply, and every lead is checked: none may already be true, "
      + "each must be reachable, and at most two new story values count across all of them. No extra model call. Not rated yet.",
    where: settingsAt("#so-authoring-living-leads", "Authoring › Prompt trials"),
    settings: ["stagecraft.livingLeads"], guideTopic: "living-director", doc: authorGuideDoc("living-director"), status: "experimental", needs: ["story", "group-chat", "memory-profile"],
  },
  {
    id: "director-candidates", name: "Answer the player's acts first", area: "authoring", audience: "author",
    oneLine: "The living director writes the world's answer to what changed, chosen in code, instead of always heading to the next stop.",
    what: "Before the living director writes a turning point, code lists up to six things the world could answer now: a consequence of a quest the player "
      + "closed, a relationship that moved two steps or more, or room to explore or recover after a peak. Fixed weights favour a player's own act and "
      + "penalise the kind chosen in the last three; a seeded tie-break keeps it repeatable. The director writes that answer and must name it. The choice and "
      + "its reasons show in Author view only, never to the player. No extra model call. Not rated yet.",
    where: settingsAt("#so-authoring-living-candidates", "Authoring › Prompt trials"),
    settings: ["stagecraft.livingCandidates"], guideTopic: "director-candidates", doc: authorGuideDoc("director-candidates"), status: "experimental",
    needs: ["story", "group-chat", "memory-profile"],
  },
];
