import { STORY_FEATURE_IDS } from "@engine/featurePolicy";
import { FEATURE_CONTROLS } from "@runtime/featureControls";
import { DEVICE_SETTING_PATHS } from "@runtime/deviceSettings";
import type { WorkspaceIntent } from "@runtime/workspaceNavigation";
import { FEATURE_INSTALL_HOMES, settingIntent, WORKSPACE_PAGES, workspaceCrumb } from "@runtime/workspaceRoutes";
import { deviceControlId } from "@runtime/deviceSettings";
import { AUTHOR_JUDGE_USES, BUILT_JUDGE_USES } from "@judge/settings";
import { JUDGE_USE_COPY } from "@judge/useCopy";
import { judgeUseControlId } from "@judge/useRows";
import { SETTING_COPY, type SettingCopy } from "./settingsCopy";

export interface SettingsSearchEntry {
  id: string;
  label: string;
  description: string;
  crumb: string;
  intent: WorkspaceIntent;
  text: string;
}

export const SETTING_CONTROLS: Record<string, string> = {
  "copilot.ask": "so-copilot-ask",
  "copilot.askStarters": "so-copilot-ask-starters",
  "copilot.tryLine": "so-copilot-try-line",
  "copilot.regexLint": "so-copilot-regex-lint",
  "copilot.situationRecipes": "so-copilot-situation-recipes",
  "copilot.enabled": "so-copilot-enabled",
  "display.announceTransitions": "so-announce-transitions",
  "display.briefing": "so-briefing-enabled",
  "display.briefingDraft": "so-briefing-draft",
  "display.compactThoughts": "so-compact-thoughts",
  "display.regenerateOwnRows": "so-regenerate-own-rows",
  "display.strayScriptRepair": "so-stray-script-repair",
  "display.hudEnabled": "so-hud-enabled",
  "display.inChat.because": "so-in-chat-because",
  "display.backdrop.enabled": "so-backdrop-enabled",
  "display.backdrop.effects": "so-backdrop-effects",
  "display.backdrop.parallax": "so-backdrop-parallax",
  "display.backdrop.loops": "so-backdrop-loops",
  "display.backdrop.intensity": "so-backdrop-intensity",
  "display.backdrop.dimBehindChat": "so-backdrop-dim",
  "display.inChat.chips": "so-in-chat-chips",
  "display.inChat.discovery": "so-in-chat-discovery",
  "display.inChat.dividers": "so-in-chat-dividers",
  "display.inChat.gateMeter": "so-in-chat-gate-meter",
  "display.inChat.questAccept": "so-in-chat-quest-accept",
  "display.inline.level": "so-inline-level",
  "display.inline.window": "so-inline-window",
  "display.inline.categories": "so-inline-categories",
  "display.playerSetup": "so-player-setup-enabled",
  "display.yourMove": "so-your-move-enabled",
  "extraction.fallbackProfileId": "so-extraction-fallback",
  "extraction.profileId": "so-extraction-profile",
  "extraction.profiles": "so-role-profiles",
  "image.automaticRoute": "so-image-automatic-route",
  "image.automation.everyN": "so-image-every-n",
  "image.automation.mode": "so-image-mode",
  "image.backend": "so-image-backend",
  "image.comfyUrl": "so-image-comfy-url",
  "image.directorProfileId": "so-image-profile",
  "image.enabled": "so-image-enabled",
  "image.safeMode": "so-image-safe-mode",
  "judge.enabled": "so-judge-enabled",
  "judge.driftSample": "so-judge-drift-sample",
  "diagnostics.feedback": "so-diagnostics-feedback",
  "judge.expansion.pick": "so-judge-expansion-pick",
  "judge.expansion.variants": "so-judge-expansion-variants",
  "memory.chapters.chronicleTokens": "so-chapter-budget",
  "memory.epistemicLedgerCapable": "so-epistemic-capable",
  "memory.copierFilter": "so-copier-filter",
  "memory.rowAudience": "so-row-audience",
  "memory.truthAuthority": "so-truth-authority",
  "sprites.blink": "so-sprite-blink",
  "sprites.breathing": "so-sprite-breathing",
  "sprites.effects": "so-sprite-effects",
  "sprites.enabled": "so-sprite-enabled",
  "sprites.focus": "so-sprite-focus",
  "sprites.liveHead": "so-live-head-enabled",
  "sprites.liveHeadFrames": "so-live-head-frames",
  "sprites.mouth": "so-sprite-mouth",
  "sprites.onDemand": "so-sprite-on-demand",
  "sprites.poses": "so-sprite-poses",
  "sprites.profileId": "so-sprite-profile",
  "sprites.stage": "so-sprite-stage",
  "talk.keepLastQuestion": "so-keep-last-question",
  "talk.gazeRepair": "so-gaze-repair",
  "talk.dashRepair": "so-dash-repair",
  "talk.historyRepair": "so-history-repair",
  "talk.crossVoiceTrim": "so-cross-voice-trim",
  "talk.dryNames": "so-dry-names",
  "worldInfo.gatingMode": "so-wi-gating-mode",
  "worldInfo.lorePins": "so-wi-lore-pins",
  "worldInfo.seededChance": "so-wi-seeded-chance",
  "worldInfo.budgetEvidence": "so-wi-budget-evidence",
  "worldInfo.lexicalFallback": "so-wi-lexical-fallback",
  "worldInfo.lexicalPrefilter": "so-wi-lexical-prefilter",
  "worldInfo.lexicalTiebreak": "so-wi-lexical-tiebreak",
  "worldInfo.holdRound": "so-wi-hold-round",
  "worldInfo.preferKnown": "so-wi-prefer-known",
  "worldInfo.loreLifetime": "so-wi-lore-lifetime",
  "worldInfo.loreWhile": "so-wi-lore-while",
  "worldInfo.loreState": "so-wi-lore-state",
  "worldInfo.loreAliases": "so-wi-lore-aliases",
  "worldInfo.editorMerge": "so-wi-editor-merge",
  "memory.historyNotes": "so-history-notes",
  "memory.outwardNarration": "so-outward-narration",
  "memory.memberWorldLine": "so-member-world-line",
  "memory.placeSceneBreak": "so-place-scene-break",
  "memory.meanwhileAway": "so-meanwhile-away",
  "memory.placeExpiry": "so-place-expiry",
  "memory.toldRetires": "so-told-retires",
  "memory.removalHold": "so-authoring-removal-hold",
  "memory.tellingCheck": "so-authoring-summary-privacy",
  "memory.recapOutsideWindow": "so-recap-outside-window",
  "memory.mentionLedger": "so-mention-ledger",
  "memory.strengthRetention": "so-strength-retention",
  "memory.stickyRecall": "so-sticky-recall",
  "memory.retrievalQuery": "so-retrieval-query",
  "memory.neighbourRead": "so-neighbour-read",
  "memory.readKeys": "so-read-keys",
  "memory.relationRows": "so-relation-rows",
  "memory.socialActs": "so-social-acts",
  "memory.durableField": "so-durable-field",
  "memory.focusedPasses": "so-focused-passes",
  "memory.permanentFacts": "so-permanent-facts",
  "memory.cleanContract": "so-clean-contract",
  "memory.constraintRecall": "so-constraint-recall",
  "talk.swipeContrast": "so-swipe-contrast",
  "talk.chunkTrim": "so-chunk-trim",
  "pacing.pathArc": "so-authoring-path-arc",
  "pacing.stuckLadder": "so-authoring-stuck-ladder",
  "pacing.holdStepDown": "so-authoring-hold-step-down",
  "pacing.holdThreshold": "so-authoring-hold-threshold",
  "pacing.decisiveAct": "so-authoring-decisive-act",
  "pacing.discoveries": "so-authoring-discoveries",
  "pacing.engagement": "so-authoring-engagement",
  "stagecraft.livingLeads": "so-authoring-living-leads",
  "stagecraft.livingCandidates": "so-authoring-living-candidates",
  "sidePass.loreBudget": "so-side-pass-lore-budget",
  "sidePass.directorSkip": "so-side-pass-director-skip",
  "sidePass.innerWait": "so-side-pass-inner-wait",
  "sidePass.sideSlot": "so-side-pass-side-slot",
  "sidePass.cadence": "so-side-pass-cadence",
  "sidePass.judgeLanes": "so-side-pass-judge-lanes",
  "sidePass.stallBackoff": "so-side-pass-stall-backoff",
};

const AUTHOR_SETTINGS: ReadonlySet<string> = new Set(["worldInfo.lorePins", "worldInfo.seededChance", "worldInfo.budgetEvidence", "worldInfo.lexicalFallback",
  "worldInfo.lexicalPrefilter", "worldInfo.lexicalTiebreak", "worldInfo.holdRound", "worldInfo.preferKnown",
  "worldInfo.loreLifetime", "worldInfo.loreWhile", "worldInfo.loreState", "worldInfo.loreAliases", "memory.historyNotes", "memory.outwardNarration", "talk.swipeContrast", "talk.chunkTrim",
  "memory.memberWorldLine", "memory.toldRetires", "memory.removalHold", "memory.tellingCheck", "memory.placeExpiry", "memory.meanwhileAway", "memory.placeSceneBreak",
  "memory.mentionLedger", "memory.strengthRetention", "memory.stickyRecall", "memory.retrievalQuery", "memory.recapOutsideWindow", "pacing.pathArc",
  "pacing.stuckLadder", "pacing.engagement", "pacing.holdStepDown", "pacing.holdThreshold", "pacing.decisiveAct", "pacing.discoveries", "stagecraft.livingLeads", "stagecraft.livingCandidates",
  "memory.neighbourRead", "memory.readKeys", "memory.relationRows", "memory.socialActs", "memory.durableField", "memory.focusedPasses", "memory.permanentFacts",
  "memory.constraintRecall", "sidePass.loreBudget", "sidePass.directorSkip", "sidePass.innerWait", "sidePass.sideSlot", "sidePass.cadence", "sidePass.judgeLanes", "sidePass.stallBackoff",
  "memory.cleanContract", "judge.driftSample", "diagnostics.feedback"]);

const firstSentence = (text: string): string => /^(.+?[.!?])(\s|$)/.exec(text)?.[1] ?? text;
const copyOf = (key: string): SettingCopy | undefined => (SETTING_COPY as Record<string, SettingCopy>)[key];

const entry = (id: string, label: string, description: string, intent: WorkspaceIntent, leaf = label): SettingsSearchEntry => {
  const crumb = workspaceCrumb(intent, leaf);
  return { id, label, description, crumb, intent, text: `${label} ${description} ${crumb}`.toLowerCase() };
};

export const buildSettingsIndex = (authorView: boolean): SettingsSearchEntry[] => {
  const pages = WORKSPACE_PAGES.orchestrator.map((page) =>
    entry(`page:${page.id}`, page.label, page.description ?? "", { context: "orchestrator", page: page.id }, page.label));
  const listed = STORY_FEATURE_IDS.filter((feature) => !FEATURE_INSTALL_HOMES[feature]);
  const featurePaths = new Set(listed.flatMap((feature) => FEATURE_CONTROLS[feature].controls.map((control) => control.path)));
  const features = listed.flatMap((feature) => {
    const config = FEATURE_CONTROLS[feature];
    return config.controls.map((control) => {
      const copy = copyOf(control.path);
      const label = control.field === "enabled" ? config.name : `${config.name}: ${control.label}`;
      const intent: WorkspaceIntent = { context: "orchestrator", page: "features", feature, control: `so-feature-${feature}-${control.field}` };
      return entry(`feature:${feature}.${control.field}`, label, control.field === "enabled" ? config.description : firstSentence(copy?.help ?? config.description),
        intent, control.field === "enabled" ? config.name : `${config.name} › ${control.label}`);
    });
  });
  const settings = Object.entries(SETTING_CONTROLS).filter(([key]) => !featurePaths.has(key) && (authorView || !AUTHOR_SETTINGS.has(key))).flatMap(([key, control]) => {
    const copy = copyOf(key);
    return copy ? [entry(`setting:${key}`, copy.label, firstSentence(copy.help), settingIntent(control))] : [];
  });
  const judge = BUILT_JUDGE_USES.filter((use) => authorView || !AUTHOR_JUDGE_USES.includes(use)).map((use) =>
    entry(`judge:${use}`, JUDGE_USE_COPY[use].label, firstSentence(JUDGE_USE_COPY[use].description), { context: "orchestrator", page: "judge", control: judgeUseControlId(use) }));
  const device = DEVICE_SETTING_PATHS.flatMap((path) => {
    const copy = copyOf(path);
    const control = deviceControlId(path);
    return copy ? [entry(`device:${path}`, `${copy.label} on this device`, "Use a different value in this browser only.", settingIntent(control))] : [];
  });
  return [...pages, ...features, ...settings, ...judge, ...device];
};

export const searchSettings = (index: readonly SettingsSearchEntry[], query: string, limit = 12): SettingsSearchEntry[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return index.filter((item) => words.every((word) => item.text.includes(word)))
    .map((item) => ({ item, score: words.reduce((sum, word) => sum + (item.label.toLowerCase().includes(word) ? 2 : 0), 0) }))
    .sort((left, right) => right.score - left.score).slice(0, limit).map(({ item }) => item);
};
