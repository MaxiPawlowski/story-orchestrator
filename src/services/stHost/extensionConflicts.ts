import { isRecord } from "@utils/guards";
import { vectorsWorldInfoOn } from "./vectorsWorldInfo";
import { EJS_TEMPLATE_FOLDER } from "./templateGuard";

export type ExtensionConflict = "stepped-thinking-separated" | "presence" | "prompt-inspector" | "vectors-world-info" | "cc-send-if-empty" | "nemo-lorebook-spacing" | "recast-autorun"
  | "worldsapart" | "deslopper-rewrite-saved" | "deep-swipe" | "echocore" | "ejs-template" | "story-tracker" | "ptmt-layout" | "seeker-persona-stage"
  | "reply-tracker-footer";

export interface ExtensionConflictHost {
  settings: unknown;
  manifest?: (name: string) => unknown;
  storage?: (key: string) => string | null;
  mainApi?: unknown;
  chatCompletion?: unknown;
}

type Settings = Record<string, unknown> | undefined;

interface KnownExtension {
  id: ExtensionConflict;
  folders: readonly string[];
  settingsKey?: string;
  formerSettingsKey?: string;
  on: (settings: Settings, storage: (key: string) => string | null) => boolean;
}

// Stepped Thinking b79df5e (3.2.0): settings at extension_settings["st-stepped-thinking"] (index.js:27);
// `is_shutdown` stops every listener (thinking/engine.js:46), `mode` "separated" is the deprecated mode that
// posts thoughts as chat messages (thinking/mode.js:98, 600-639), "embedded" keeps them out of the chat;
// thinking runs while `is_enabled` or a character's own `is_setting_enabled` + `is_thinking_enabled` (engine.js:477-490).
const characterThinks = (settings: Settings): boolean => Array.isArray(settings?.character_settings)
  && settings.character_settings.some((entry) => isRecord(entry) && entry.is_setting_enabled === true && entry.is_thinking_enabled === true);

const separatedThinking = (settings: Settings): boolean => Boolean(settings)
  && settings?.is_shutdown !== true
  && settings?.mode === "separated"
  && (settings?.is_enabled !== false || characterThinks(settings));

// Presence 5c97180 (3.1.1): settings at extension_settings.Presence (index.js:8, 12), `enabled` defaults true (:14);
// active in a group only (isActive, :67-69), where it hides unwitnessed messages on GROUP_MEMBER_DRAFTED (:203-219).
const presenceOn = (settings: Settings): boolean => settings?.enabled !== false;

// Prompt Inspector 97a9fd9: the inspect toggle is localStorage "promptInspectorEnabled" (index.js:55-62), and while
// it is "true" every non-dry Generate waits on its popup (GENERATE_AFTER_COMBINE_PROMPTS / CHAT_COMPLETION_PROMPT_READY, :64-126).
const inspecting = (_settings: Settings, storage: (key: string) => string | null): boolean => storage("promptInspectorEnabled") === "true";

// NemoPresetExt 6.0.27 (cc54c5e): initializeExtension always calls initializeLorebookSpacing (content.js:116), whose
// WORLDINFO_ENTRIES_LOADED listener rewrites every multiword plaintext key on the scan copies to a regex
// (features/lorebook-spacing/runtime.js:7-14, matching.js:26-31); no setting turns it off, so loaded = on.
const nemoSpacing = (): boolean => true;

// Recast (closuretxt/recast-post-processing): settings at extension_settings.Recast (index.js:26-28), `enabled` and `autorun` default true
// (settings/settingsManager.js:8-9); with both on it rewrites every received reply (index.js:830, 1404, MESSAGE_RECEIVED :1538).
const recastAutorun = (settings: Settings): boolean => settings?.enabled !== false && settings?.autorun !== false;

// ST installs a Git extension into a folder named after the repo (src/endpoints/extensions.js:122), so `folders` are repo names.
// Each row below was read in the clone under C:/dev/st-extensions-research/<name>/source; nothing was run.

// WorldsApart ddf262a (github.com/siliconlotus/st-worldsapart): settings at extension_settings.worldsApart (extension/state.mjs:5, 74-77),
// `enabled` defaults true (state.mjs:8); while on it blanks keyword entries' keys, sets ignoreBudget on the scan copies and cuts
// core's activated set (worldsapart.js:1143-1165, 1116-1121; docs/matching-architecture.md:15-36).
const worldsApartOn = (settings: Settings): boolean => settings?.enabled !== false;

// ST Deslopper cc1c5b7 (github.com/closuretxt/st-deslopper): settings at extension_settings.st_deslopper (core/constants.js:2; the
// earlier spelling st_desloper is carried over, :4, settings/settingsManager.js:55-56); `enabled` defaults true, `rewriteSaved` false
// (settingsManager.js:8, 11); only both on rewrites saved `mes` and saves with no message event (st/cleaner.js:34-37, st/rewrite.js:1-40).
const deslopperRewrites = (settings: Settings): boolean => settings?.enabled !== false && settings?.rewriteSaved === true;

// Deep Swipe 806521a (github.com/Rurijian/deep-swipe): settings at extension_settings["deep-swipe"] (config.js:16, 68), `enabled`
// defaults true (config.js:41); a swipe of an older message truncates `chat`, pushes an `extra.isDeepSwipeTemp` user row, generates and
// splices the tail back (deep-swipe.js:600-646, 703-740); auto-advance sets the old message's swipe_id/mes with no event (:893-899).
const deepSwipeOn = (settings: Settings): boolean => settings?.enabled !== false;

// EchoCore 03fcd90 (github.com/haide-D/SillyTavern-EchoCore, manifest name SillyTavern-GPT-SoVITS; README.md:107 clones into that
// folder, theme CSS assumes st-direct-tts: frontend/js/themes/*/ui.js:16): no master switch; its chat injector appends call transcripts
// to the last reply (`extra.appended_content`, frontend/js/chat_injector.js:360-368, 465-470) and re-emits MESSAGE_UPDATED +
// CHARACTER_MESSAGE_RENDERED (:506-513); its voice-tag prompt injector defaults on (frontend/js/prompt_injector.js:93). Loaded = on.
const echoCoreOn = (): boolean => true;

// ST-Prompt-Template 49bc7ed (github.com/zonde306/ST-Prompt-Template; its settings template is fetched from that folder, src/modules/ui.ts:128):
// settings at extension_settings.EjsTemplate (ui.ts:58-62), `enabled` defaults true (ui.ts:6), as does raw_message_evaluation_enabled (:16).
const ejsTemplateOn = (settings: Settings): boolean => settings?.enabled !== false;

// Story Tracker a5584b5 (github.com/virgilianshailer/story-tracker): settings at extension_settings["story-tracker"] (index.js:47, 195-197),
// `enabled` and `injectToContext` default true (:118, :125); with both on it injects its own time and place every turn (:862-865).
const storyTrackerInjects = (settings: Settings): boolean => settings?.enabled !== false && settings?.injectToContext !== false;

// ProbablyTooManyTabs f550d5f (github.com/IceFog72/SillyTavern-ProbablyTooManyTabs): no off switch short of disabling it; floating windows
// sit at z-index 10020 (style.css:5157-5161) and #bg1 is moved into #sheld (src/integrations/misc-helpers.ts:109-116). Loaded = on.
const ptmtOn = (): boolean => true;

// seeker 172667d (github.com/seeker24601/SillyTavern-seeker): persona sprites at extension_settings.personaSprites (persona-sprites.js:18, 89),
// `enabled` and `showInGroups` default true (:32-36), checked per scene at :275-279; the sprite is drawn in a body-level holder (:540-555).
const seekerPersonaStage = (settings: Settings): boolean => settings?.enabled !== false && settings?.showInGroups !== false;

// Simply LoreAndTracker 1d6018b (github.com/rivesatila/SillyTavern-Simply-LoreAndTracker, template folder index.js:665): settings at
// extension_settings.simply_lore_and_tracker (index.js:8), its directive entry is on while `disableConstraint` (misnamed, default true, :45, :318, :389);
// the directive makes the model end every reply with a status footer that stays in `mes`.
const trackerFooterOn = (settings: Settings): boolean => settings?.disableConstraint !== false;

export { vectorsWorldInfoOn };

// Chat Completion's "Replace empty message" (oai_settings.send_if_empty, st-context.js:227 chatCompletionSettings; main_api
// "openai", st-context.js:200): when the last chat prompt message is the assistant's, ST appends it as a user message
// (openai.js:930-931), so a /trigger right after another reply carries a filler line in the prompt only.
const ccFillerOn = (host: ExtensionConflictHost): boolean => host.mainApi === "openai" && isRecord(host.chatCompletion)
  && typeof host.chatCompletion.send_if_empty === "string" && host.chatCompletion.send_if_empty.trim() !== "";

export const KNOWN_EXTENSIONS: readonly KnownExtension[] = [
  { id: "stepped-thinking-separated", folders: ["third-party/st-stepped-thinking"], settingsKey: "st-stepped-thinking", on: separatedThinking },
  { id: "presence", folders: ["third-party/SillyTavern-Presence"], settingsKey: "Presence", on: presenceOn },
  { id: "prompt-inspector", folders: ["third-party/Extension-PromptInspector"], on: inspecting },
  { id: "nemo-lorebook-spacing", folders: ["third-party/NemoPresetExt"], on: nemoSpacing },
  { id: "recast-autorun", folders: ["third-party/recast-post-processing"], settingsKey: "Recast", on: recastAutorun },
  { id: "worldsapart", folders: ["third-party/st-worldsapart"], settingsKey: "worldsApart", on: worldsApartOn },
  { id: "deslopper-rewrite-saved", folders: ["third-party/st-deslopper"], settingsKey: "st_deslopper", formerSettingsKey: "st_desloper", on: deslopperRewrites },
  { id: "deep-swipe", folders: ["third-party/deep-swipe"], settingsKey: "deep-swipe", on: deepSwipeOn },
  { id: "echocore", folders: ["third-party/SillyTavern-EchoCore", "third-party/SillyTavern-GPT-SoVITS", "third-party/st-direct-tts"], on: echoCoreOn },
  { id: "ejs-template", folders: [EJS_TEMPLATE_FOLDER], settingsKey: "EjsTemplate", on: ejsTemplateOn },
  { id: "story-tracker", folders: ["third-party/story-tracker"], settingsKey: "story-tracker", on: storyTrackerInjects },
  { id: "ptmt-layout", folders: ["third-party/SillyTavern-ProbablyTooManyTabs"], on: ptmtOn },
  { id: "seeker-persona-stage", folders: ["third-party/SillyTavern-seeker"], settingsKey: "personaSprites", on: seekerPersonaStage },
  { id: "reply-tracker-footer", folders: ["third-party/SillyTavern-Simply-LoreAndTracker"], settingsKey: "simply_lore_and_tracker", on: trackerFooterOn },
];

const safeStorage = (storage: ExtensionConflictHost["storage"]) => (key: string): string | null => {
  try {
    return storage?.(key) ?? null;
  } catch {
    return null;
  }
};

// Loaded = getExtensionManifest finds it (extensions.js:524-530, st-context.js:300) and the folder is not in
// disabledExtensions (extensions.js:513, 626).
const loaded = (host: ExtensionConflictHost, disabled: ReadonlySet<string>, folders: readonly string[]): boolean =>
  folders.some((folder) => !disabled.has(folder) && typeof host.manifest === "function" && Boolean(host.manifest(folder)));

const settingsOf = (root: Record<string, unknown>, known: KnownExtension): Settings => {
  const key = [known.settingsKey, known.formerSettingsKey].find((name) => name && isRecord(root[name]));
  return key ? root[key] as Record<string, unknown> : undefined;
};

export function extensionConflictsWith(host: ExtensionConflictHost): ExtensionConflict[] {
  if (!isRecord(host.settings)) return [];
  const root = host.settings;
  const disabled = new Set(Array.isArray(root.disabledExtensions) ? root.disabledExtensions.filter((name): name is string => typeof name === "string") : []);
  const storage = safeStorage(host.storage);
  const found = KNOWN_EXTENSIONS.filter((known) => {
    if (!loaded(host, disabled, known.folders)) return false;
    return known.on(settingsOf(root, known), storage);
  }).map((known) => known.id);
  return [...found, ...(vectorsWorldInfoOn(root) ? ["vectors-world-info" as const] : []), ...(ccFillerOn(host) ? ["cc-send-if-empty" as const] : [])];
}
