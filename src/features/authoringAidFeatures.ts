import type { Feature } from "./registry";
import { settingsAt } from "./where";
import { authorGuideDoc } from "./guideLinks";

export const AUTHORING_AID_FEATURES: readonly Feature[] = [
  {
    id: "play-feedback", name: "Play feedback ledger", area: "setup", audience: "author",
    oneLine: "Swipes, edits, regenerates, deletes, empty sends and flags are counted per turn, so a report can tie them to features.",
    what: "Each row names its turn, checkpoint, reply model and the switches that were off. Flag (or /cp case in Author view) also keeps the "
      + "turn's timings and story blocks, which so-flag-fixture turns into a replayable test case in the private sessions folder. No model call, no prompt reads it.",
    where: settingsAt("#so-diagnostics-feedback", "Diagnostics › Count swipes, edits and flags"),
    settings: ["diagnostics.feedback"], doc: "setup/settings-reference.md", status: "shipped",
    isOn: (settings) => settings.diagnostics.feedback,
  },
  {
    id: "ask", name: "Ask", area: "setup", audience: "player",
    oneLine: "Ask about Story Orchestrator, SillyTavern or your story. It only reads.",
    what: "Answers from the guide and SillyTavern know-how. While you play it knows only what you have seen; in Author view it reads the whole story.",
    where: settingsAt("#so-copilot-ask", "Authoring › Ask questions"),
    settings: ["copilot.ask"], doc: "setup/README.md", status: "shipped", needs: ["memory-profile"],
    isOn: (settings) => settings.copilot.ask,
  },
  {
    id: "ask-starters", name: "Ask starter questions", area: "setup", audience: "player",
    oneLine: "Ask offers \"Where am I?\", \"What happened?\" and \"What is still open?\" while you play.",
    what: "Each starter shows only when the story has something you have seen to say about it. A click fills the question box; you still press Ask.",
    where: settingsAt("#so-copilot-ask-starters", "Authoring › Starter questions in Ask"),
    settings: ["copilot.askStarters"], doc: "setup/README.md", status: "shipped", needs: ["story"],
    isOn: (settings) => settings.copilot.ask && settings.copilot.askStarters,
  },
  {
    id: "try-line", name: "Try a line", area: "authoring", audience: "author",
    oneLine: "Type one player line in the Studio and see which character topics it raises and which commitment evidence it passes.",
    what: "Diagnostics in the Studio holds the box. It runs the same code the story runs on a real line: a character topic's keys, and each quality's "
      + "commitment evidence, with the reason a line is held. No model call.",
    where: settingsAt("#so-copilot-try-line", "Authoring › Try a line in the Studio"),
    settings: ["copilot.tryLine"], guideTopic: "quality-reads", doc: authorGuideDoc("quality-reads"), status: "shipped",
    isOn: (settings) => settings.copilot.tryLine,
  },
  {
    id: "regex-key-lint", name: "Risky pattern keys", area: "authoring", audience: "author",
    oneLine: "Warns about a lorebook pattern key that can match an empty message or that nests repeats.",
    what: "A key such as /a*/ matches every message, so its entry is always in; a key such as /(a+)+/ can stall the scan on a long message. "
      + "The wizard's lorebook cards say so before you apply them.",
    where: settingsAt("#so-copilot-regex-lint", "Authoring › Warn about risky pattern keys"),
    settings: ["copilot.regexLint"], doc: "setup/README.md", status: "shipped",
    isOn: (settings) => settings.copilot.regexLint,
  },
  {
    id: "situation-recipes", name: "Situation recipes", area: "authoring", audience: "author",
    oneLine: "The wizard can start a quest from one of six situation recipes, each with 2-4 endings and what each costs.",
    what: "Rival claims, a disputed truth, a costly rescue, a negotiation, a promise under pressure and a chance that runs out. The wizard names them when you ask "
      + "for a quest and asks which fits; the one you pick arrives as a quest with invented example content that you rename. The guide lists them too.",
    where: settingsAt("#so-copilot-situation-recipes", "Authoring › Situation recipes in the wizard"),
    settings: ["copilot.situationRecipes"], guideTopic: "situation-recipes", doc: authorGuideDoc("situation-recipes"), status: "shipped",
    isOn: (settings) => settings.copilot.situationRecipes,
  },
];
