import type { Feature } from "./registry";
import { authorGuideDoc } from "./guideLinks";
import { drawerAt, featureAt } from "./where";


export const GAME_FEATURES: readonly Feature[] = [
  {
    id: "journal", name: "Journal", area: "play", audience: "player",
    oneLine: "A story sheet page with your quests and a log of what happened, for stories that keep quests.",
    what: "The main line lists the places you have reached and what you are doing now. Side quests show once you find them, with their steps and progress, "
      + "and a quest you leave behind stays in the list. The log names what you did, where the story moved and the public checks. A swipe takes all of it back.",
    where: drawerAt("#so-open-journal", "Journal"),
    settings: ["display.presence.journal"], doc: "player/drawer-and-hud.md", status: "shipped", needs: ["story"],
    isOn: (settings) => settings.display.presence.journal,
  },
  {
    id: "stat-sheet", name: "Stat sheet", area: "play", audience: "player",
    oneLine: "A story sheet page with what you carry and the meters the story shows in the open.",
    what: "Only what the author made public shows: items once you have them, counts, meters and words such as \"Hurt\". Nothing hidden is ever sent to the panel.",
    where: drawerAt("#so-open-stat-sheet", "Stat sheet"),
    settings: ["display.presence.statSheet"], doc: "player/drawer-and-hud.md", status: "shipped", needs: ["story"],
    isOn: (settings) => settings.display.presence.statSheet,
  },
  {
    id: "story-panels", name: "Story panels", area: "play", audience: "player",
    oneLine: "Extra panels a story adds, such as a clock that fills, a board of quests, a wall of clues or a map.",
    what: "Each panel shows one thing the author chose, from what you have already seen: a clue or a place appears once you have found it. "
      + "A button on a clue or a place puts a line in the box where you type; nothing is sent until you send it. You can move each panel and close it; a story can switch them off.",
    where: drawerAt("#so-open-widgets", "Story panels"),
    settings: ["display.presence.widgets"], doc: "player/drawer-and-hud.md", status: "shipped", needs: ["story"],
    isOn: (settings) => settings.display.presence.widgets,
  },
  {
    id: "story-made-panels", name: "Story-made panels", area: "play", audience: "player",
    oneLine: "A panel page a story brings, run shut off from SillyTavern.",
    what: "The page sees only what its plain panel shows, cannot read your chats or settings or fetch anything, and can only put one of the story's own lines in the box where you type. "
      + "One that tries to open another page is closed. Off, you see the plain panel.",
    where: drawerAt("#so-open-widgets", "Story panels"),
    settings: ["display.presence.htmlWidgets"], doc: "player/drawer-and-hud.md", status: "shipped", needs: ["story"],
    isOn: (settings) => settings.display.presence.htmlWidgets,
  },
  {
    id: "quest-resolutions", name: "Quest resolutions", area: "authoring", audience: "author",
    oneLine: "A quest closes on the ending the story names, and each ending can bring its own consequences.",
    what: "An author can give a quest several endings besides done and failed, each with its own gate, and consequences that apply once when it closes, some only if a method clause holds. "
      + "When two endings could close at once, the story's precedence decides, never the order they were written in. The player sees only the ending reached and the consequences it applied. "
      + "Off, only done_when, failed_when and the reward count; authored endings and consequences are ignored and nothing is applied in their place. A swipe takes a close back.",
    where: featureAt("questResolutions", "enabled", "Quest resolutions"),
    settings: [], guideTopic: "quest-resolutions", doc: authorGuideDoc("quest-resolutions"), status: "experimental", needs: ["story"],
  },
  {
    id: "story-record", name: "Story record", area: "authoring", audience: "author",
    oneLine: "An author's list of what happened at each reply, why, who heard and what is still open.",
    what: "Author view's Record tab lists each change the story made: a place reached, a quest closed and on which ending, a consequence applied, a faction move, an echo or a rumor that landed. "
      + "Each row names the player's line that decided it when exactly one did, otherwise the cause is unknown; the host effects it switched on; who was told; and what it opened or closed. "
      + "It is built from what the chat already keeps, nothing new is saved, and a swipe changes it like everything else. Players never see it.",
    where: featureAt("storyRecord", "enabled", "Story record"),
    settings: [], guideTopic: "quest-resolutions", doc: authorGuideDoc("quest-resolutions"), status: "experimental", needs: ["story"],
  },
  {
    id: "situations", name: "Quest situations", area: "authoring", audience: "author",
    oneLine: "A quest can say what is at stake and who wants what, so the world around it has a will of its own.",
    what: "An author can give a quest stakes, stakeholders (a cast member or a faction, each with what they want) and the codex facts that belong to it. "
      + "Each stakeholder's want reaches only that character's private notes (a faction's, its members'), "
      + "and the story director reads the stakes and wants through the same secret filter as everything it reads. "
      + "Players never see stakes or wants. Off, none of it reaches a prompt; the quest plays as before.",
    where: featureAt("situations", "enabled", "Quest situations"),
    settings: [], guideTopic: "situations", doc: authorGuideDoc("situations"), status: "experimental", needs: ["story"],
  },
  {
    id: "situation-pressures", name: "Quest pressures", area: "authoring", audience: "author",
    oneLine: "Something around a quest gets worse while nobody resolves it, on events and story time, never on talk alone.",
    what: "A quest pressure counts up each time an authored event happens (a gate becoming true) or as story time passes, and down on its own recede rules. "
      + "At each threshold the world moves on once: it can switch lorebook entries, set code qualities, change the cast or have a character speak, and gates can read the value. "
      + "A threshold never makes a promise or fails a quest the player did not take up. The player sees a pressure only on a clock panel the author binds to it. Off, pressures stay where they are.",
    where: featureAt("situationPressures", "enabled", "Quest pressures"),
    settings: [], guideTopic: "quest-pressures", doc: authorGuideDoc("quest-pressures"), status: "experimental", needs: ["story"],
  },
  {
    id: "check-push", name: "Push a missed check", area: "play", audience: "player",
    oneLine: "After a public check misses, a Push chip lets the player try once more, at a cost the story names.",
    what: "When a public check misses, the chips under the last reply add \"Push: <check>\", with the cost when the story names one. "
      + "A click puts a fixed line in the box where the player types; nothing is sent. "
      + "If the player sends that line while the check still stands missed in the same visit, the next reply's turn rolls the check once more, with seeded dice of its own; "
      + "the new result replaces the miss from then on. What the miss already caused stays. Once per check per visit, never for a hidden check, no model call. "
      + "A second miss costs what the story names for a push, or its weak-success cost; never a stat by default. A swipe takes a push back.",
    where: featureAt("checkPush", "enabled", "Push a missed check"),
    settings: [], guideTopic: "check-dice", doc: authorGuideDoc("check-dice"), status: "experimental", needs: ["story"],
  },
  {
    id: "check-pending", name: "Wait for the roll", area: "play", audience: "player",
    oneLine: "While a check waits for the player's try, replies stop at the attempt instead of guessing how it ends.",
    what: "A check rolls once the story has read the player's attempt, which is after the reply to that attempt is written. "
      + "While a public check waits for its attempt, each reply is told to show the attempt begin and stop before it is clear whether it works; "
      + "a later reply is told the outcome as it fell. No model call; the list comes from the story state, so a swipe puts it back as it was. Hidden checks are not listed.",
    where: featureAt("checkPending", "enabled", "Wait for the roll"),
    settings: [], guideTopic: "checks", doc: authorGuideDoc("checks"), status: "experimental", needs: ["story"],
  },
  {
    id: "codex", name: "People and Places", area: "play", audience: "player",
    oneLine: "Journal pages that fill in with the people and places you have learned about.",
    what: "A person or a place shows only once you have learned something about it, and each line appears the moment the story says you learned it. "
      + "Nothing you have not learned is sent to the page, and the counts are only of what shows. A swipe of the reply that taught it takes it back. A story can switch the pages off.",
    where: drawerAt("#so-open-journal", "Journal › People / Places"),
    settings: [], guideTopic: "codex", doc: authorGuideDoc("codex"), status: "shipped", needs: ["story"],
  },
  {
    id: "observations", name: "Things you notice", area: "play", audience: "player",
    oneLine: "Small details the story lets you notice, on the story card when they land and in the Journal after.",
    what: "A line shows only once the story says you noticed it; some need a quiet roll you never see, and a miss is final. "
      + "It says what is there to see, never what you feel, think or should do, and no character or narrator is told. A swipe of the reply that showed it takes it back. A story can switch it off.",
    where: drawerAt("#so-open-journal", "Journal › Noticed"),
    settings: [], guideTopic: "observations", doc: authorGuideDoc("observations"), status: "shipped", needs: ["story"],
  },
  {
    id: "scene-card", name: "Here now", area: "play", audience: "player",
    oneLine: "A small card a story can place: where you are, when, and who you have met is with you.",
    what: "The card shows the place, the time when the story shows it, and the cast members with you whom you have already met, each with a link to their page. "
      + "Someone you have not met is not on it at all. It shows only in stories that place it.",
    where: drawerAt("#so-open-widgets", "Story panels"),
    settings: [], guideTopic: "widget-scene", doc: authorGuideDoc("widget-scene"), status: "shipped", needs: ["story"],
  },
  {
    id: "public-sheet-narration", name: "The narrator sees your sheet", area: "play", audience: "author",
    oneLine: "What your stat sheet shows also reaches the narrator, so it does not deny an item you carry.",
    what: "Only narrator-type characters hear it, on their own turns, in the same words the sheet shows, with a short list of what just happened. "
      + "Other characters never get it. A story can keep any line out.",
    where: { selector: "#so-studio-modal", label: "Studio › Game", surface: "studio" },
    settings: [], guideTopic: "display-narrate", doc: authorGuideDoc("display-narrate"), status: "shipped", needs: ["story"],
  },
  {
    id: "quests", name: "Quests, checks and panels", area: "authoring", audience: "author",
    oneLine: "Side quests, visible stats, dice checks and milestones a story declares.",
    what: "A quest's status comes from the story's own state, never from a stored list, so a swipe or a reopened chat shows the same quests. "
      + "A check rolls a seeded die once per visit; a reward switches lore or cast once and is taken back when the reply that earned it is.",
    where: { selector: "#so-studio-modal", label: "Studio › Game", surface: "studio" },
    settings: [], guideTopic: "quests", doc: authorGuideDoc("quests"), status: "experimental", needs: ["story"],
  },
];
