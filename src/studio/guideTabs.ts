import type { GuideTopicId } from "@copilot/guideTopics";
import type { StudioTab } from "./studioNav";

export const STUDIO_TAB_GUIDE: Partial<Record<StudioTab, readonly GuideTopicId[]>> = {
  features: ["feature-policies", "codex", "codex-returns", "observations"],
  story: ["story-basics", "briefing", "player", "requirements", "arc-template", "living-director", "scene-test", "director-candidates", "branching"],
  world: ["stagecraft", "lore-select", "lore-while", "lore-entries", "lore-content"],
  presentation: ["presentation", "visual-packs", "story-polish", "background", "stage-transition", "backdrop"],
  rules: ["arc-bridges", "scene-read", "house-rules"],
  chapters: ["chapters", "consequences", "outcome", "carry-from"],
  qualities: ["qualities", "quality-rubric", "latching", "quality-reads", "chance-roll"],
  checkpoints: [
    "checkpoints", "objective-agency", "open-stretches", "tension", "stuck-leads", "approach-lore", "discoveries",
    "guidance", "drives-motives", "author-note", "world-info", "preset", "background", "stage-transition",
    "backdrop", "scenario", "cast-changes",
    "opening-scene", "npc-replies", "talk-control", "talk-pacing", "convergence", "experimental-effects",
  ],
  transitions: ["gates", "transitions", "convergence"],
  roster: ["roster", "roster-polish", "drives-motives", "inner-voice", "private-memories", "opening-scene", "character-life", "adaptive-agendas", "factions", "relationship-labels",
    "commitments", "cues", "topics", "story-time", "living-cards", "poses"],
  sprites: ["poses"],
  game: ["quests", "quest-resolutions", "quest-consequences", "situations", "quest-pressures",
    "situation-recipes", "checks", "check-dice", "offers", "widgets", "clues-and-maps", "html-panels", "widget-scene", "display-narrate", "display-warn",
    "rumors", "patterns", "norms", "echoes"],
};
