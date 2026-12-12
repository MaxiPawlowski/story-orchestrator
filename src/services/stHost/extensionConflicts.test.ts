import { extensionConflictsWith, KNOWN_EXTENSIONS, vectorsWorldInfoOn, type ExtensionConflictHost } from "./extensionConflicts";

const ALL_FOLDERS = KNOWN_EXTENSIONS.flatMap((known) => known.folders);

const host = (settings: Record<string, unknown>, options: { installed?: string[]; storage?: Record<string, string> } = {}): ExtensionConflictHost => {
  const installed = new Set(options.installed ?? ALL_FOLDERS);
  return {
    settings: { disabledExtensions: [], ...settings },
    manifest: (name) => (installed.has(name) ? { display_name: name } : null),
    storage: (key) => options.storage?.[key] ?? null,
  };
};

const separated = { "st-stepped-thinking": { is_shutdown: false, is_enabled: true, mode: "separated", character_settings: [] } };

describe("stHost extensionConflicts: which known extensions work against a story", () => {
  it("Stepped Thinking fires only in its deprecated Separated mode", () => {
    expect(extensionConflictsWith(host(separated))).toContain("stepped-thinking-separated");
    expect(extensionConflictsWith(host({ "st-stepped-thinking": { ...separated["st-stepped-thinking"], mode: "embedded" } }))).not.toContain("stepped-thinking-separated");
    expect(extensionConflictsWith(host({ "st-stepped-thinking": { ...separated["st-stepped-thinking"], is_shutdown: true } }))).not.toContain("stepped-thinking-separated");
  });

  it("Stepped Thinking switched off globally still fires when a character turns thinking on", () => {
    const off = { ...separated["st-stepped-thinking"], is_enabled: false };
    expect(extensionConflictsWith(host({ "st-stepped-thinking": off }))).not.toContain("stepped-thinking-separated");
    const character = { ...off, character_settings: [{ avatar: "a.png", is_setting_enabled: true, is_thinking_enabled: true }] };
    expect(extensionConflictsWith(host({ "st-stepped-thinking": character }))).toContain("stepped-thinking-separated");
  });

  it("Presence fires while enabled, with its default on when it has no settings yet", () => {
    expect(extensionConflictsWith(host({ Presence: { enabled: true } }))).toContain("presence");
    expect(extensionConflictsWith(host({}))).toContain("presence");
    expect(extensionConflictsWith(host({ Presence: { enabled: false } }))).not.toContain("presence");
  });

  it("Prompt Inspector fires only while its inspect toggle is on", () => {
    expect(extensionConflictsWith(host({}, { storage: { promptInspectorEnabled: "true" } }))).toContain("prompt-inspector");
    expect(extensionConflictsWith(host({}, { storage: { promptInspectorEnabled: "false" } }))).not.toContain("prompt-inspector");
    expect(extensionConflictsWith({ ...host({}), storage: () => { throw new Error("blocked"); } })).not.toContain("prompt-inspector");
  });

  it("control: a disabled or missing extension never fires, whatever its settings say", () => {
    const everything = { ...separated, Presence: { enabled: true } };
    const storage = { promptInspectorEnabled: "true" };
    expect(extensionConflictsWith(host({ ...everything, disabledExtensions: ALL_FOLDERS }, { storage }))).toEqual([]);
    expect(extensionConflictsWith(host(everything, { installed: [], storage }))).toEqual([]);
    expect(extensionConflictsWith({ settings: everything, storage: () => "true" })).toEqual([]);
    expect(extensionConflictsWith({ settings: null })).toEqual([]);
  });

  it("v2.9 03: Recast is reported while it auto-runs (both switches default on), never with Auto-run or itself off", () => {
    const quietSettings = { Presence: { enabled: false } };
    const only = ["third-party/recast-post-processing"];
    expect(extensionConflictsWith(host(quietSettings, { installed: only }))).toEqual(["recast-autorun"]);
    expect(extensionConflictsWith(host({ ...quietSettings, Recast: { enabled: true, autorun: true } }, { installed: only }))).toEqual(["recast-autorun"]);
    expect(extensionConflictsWith(host({ ...quietSettings, Recast: { autorun: false } }, { installed: only }))).toEqual([]);
    expect(extensionConflictsWith(host({ ...quietSettings, Recast: { enabled: false } }, { installed: only }))).toEqual([]);
    expect(extensionConflictsWith(host({ ...quietSettings, disabledExtensions: only }, { installed: only }))).toEqual([]);
  });

  it("v2.8 69 K2: NemoPresetExt is reported while it is loaded and enabled, never when disabled or missing", () => {
    const others = ALL_FOLDERS.filter((folder) => folder !== "third-party/NemoPresetExt");
    expect(extensionConflictsWith(host({ Presence: { enabled: false } }, { installed: ["third-party/NemoPresetExt"] }))).toEqual(["nemo-lorebook-spacing"]);
    expect(extensionConflictsWith(host({ disabledExtensions: ["third-party/NemoPresetExt"] }, { installed: ["third-party/NemoPresetExt"] }))).toEqual([]);
    expect(extensionConflictsWith(host({}, { installed: others }))).not.toContain("nemo-lorebook-spacing");
  });

  it("v2.8 69 K10: Chat Completion with send_if_empty set is reported; Text Completion, an empty or blank filler is not", () => {
    const quietSettings = { Presence: { enabled: false }, disabledExtensions: ALL_FOLDERS };
    const cc = (filler: unknown, mainApi = "openai") => ({ ...host(quietSettings), mainApi, chatCompletion: { send_if_empty: filler } });
    expect(extensionConflictsWith(cc("[Continue.]"))).toEqual(["cc-send-if-empty"]);
    expect(extensionConflictsWith(cc("[Continue.]", "textgenerationwebui"))).toEqual([]);
    expect(extensionConflictsWith(cc(""))).toEqual([]);
    expect(extensionConflictsWith(cc("   "))).toEqual([]);
    expect(extensionConflictsWith(cc(undefined))).toEqual([]);
  });

  it("Vector Storage World Info is read from its setting alone, the way exclusive lore select reads it", () => {
    expect(vectorsWorldInfoOn({ vectors: { enabled_world_info: true } })).toBe(true);
    expect(vectorsWorldInfoOn({ vectors: { enabled_world_info: false } })).toBe(false);
    expect(vectorsWorldInfoOn(undefined)).toBe(false);
    expect(extensionConflictsWith(host({ Presence: { enabled: false }, vectors: { enabled_world_info: true }, disabledExtensions: ["vectors", ...ALL_FOLDERS] }))).toEqual(["vectors-world-info"]);
  });
});

describe("v3.0 58: rows for the 2026-11-15 and 2026-11-27 harvests, each read from its clone", () => {
  const only = (folder: string, settings: Record<string, unknown> = {}) => extensionConflictsWith(host({ Presence: { enabled: false }, ...settings }, { installed: [folder] }));
  const off = (folder: string, settings: Record<string, unknown> = {}) => extensionConflictsWith(host({ Presence: { enabled: false }, disabledExtensions: [folder], ...settings }, { installed: [folder] }));

  it("G1 WorldsApart: reported while enabled (default true), never when switched off or disabled", () => {
    expect(only("third-party/st-worldsapart")).toEqual(["worldsapart"]);
    expect(only("third-party/st-worldsapart", { worldsApart: { enabled: true } })).toEqual(["worldsapart"]);
    expect(only("third-party/st-worldsapart", { worldsApart: { enabled: false } })).toEqual([]);
    expect(off("third-party/st-worldsapart")).toEqual([]);
  });

  it("G2 ST Deslopper: reported only in its opt-in rewrite-saved mode with the master switch on", () => {
    expect(only("third-party/st-deslopper")).toEqual([]);
    expect(only("third-party/st-deslopper", { st_deslopper: { enabled: true, rewriteSaved: false } })).toEqual([]);
    expect(only("third-party/st-deslopper", { st_deslopper: { enabled: true, rewriteSaved: true } })).toEqual(["deslopper-rewrite-saved"]);
    expect(only("third-party/st-deslopper", { st_deslopper: { rewriteSaved: true } })).toEqual(["deslopper-rewrite-saved"]);
    expect(only("third-party/st-deslopper", { st_deslopper: { enabled: false, rewriteSaved: true } })).toEqual([]);
    expect(only("third-party/st-deslopper", { st_desloper: { enabled: true, rewriteSaved: true } })).toEqual(["deslopper-rewrite-saved"]);
    expect(off("third-party/st-deslopper", { st_deslopper: { enabled: true, rewriteSaved: true } })).toEqual([]);
  });

  it("G3 Deep Swipe: reported while enabled (default true)", () => {
    expect(only("third-party/deep-swipe")).toEqual(["deep-swipe"]);
    expect(only("third-party/deep-swipe", { "deep-swipe": { enabled: false } })).toEqual([]);
    expect(off("third-party/deep-swipe")).toEqual([]);
  });

  it("G4 EchoCore: reported while loaded, under either folder its install instructions produce", () => {
    expect(only("third-party/SillyTavern-EchoCore")).toEqual(["echocore"]);
    expect(only("third-party/SillyTavern-GPT-SoVITS")).toEqual(["echocore"]);
    expect(only("third-party/st-direct-tts")).toEqual(["echocore"]);
    expect(off("third-party/SillyTavern-GPT-SoVITS")).toEqual([]);
  });

  it("G5 Prompt Template (EJS): reported while enabled (default true)", () => {
    expect(only("third-party/ST-Prompt-Template")).toEqual(["ejs-template"]);
    expect(only("third-party/ST-Prompt-Template", { EjsTemplate: { enabled: false } })).toEqual([]);
    expect(off("third-party/ST-Prompt-Template")).toEqual([]);
  });

  it("G6 Story Tracker: reported while enabled and injecting its context (both default true)", () => {
    expect(only("third-party/story-tracker")).toEqual(["story-tracker"]);
    expect(only("third-party/story-tracker", { "story-tracker": { enabled: true, injectToContext: false } })).toEqual([]);
    expect(only("third-party/story-tracker", { "story-tracker": { enabled: false, injectToContext: true } })).toEqual([]);
  });

  it("G7 ProbablyTooManyTabs: reported while loaded (no off switch of its own)", () => {
    expect(only("third-party/SillyTavern-ProbablyTooManyTabs")).toEqual(["ptmt-layout"]);
    expect(off("third-party/SillyTavern-ProbablyTooManyTabs")).toEqual([]);
  });

  it("G8 seeker: reported while persona sprites are on and shown in groups (both default true)", () => {
    expect(only("third-party/SillyTavern-seeker")).toEqual(["seeker-persona-stage"]);
    expect(only("third-party/SillyTavern-seeker", { personaSprites: { enabled: false } })).toEqual([]);
    expect(only("third-party/SillyTavern-seeker", { personaSprites: { enabled: true, showInGroups: false } })).toEqual([]);
  });

  it("38 H6 Simply LoreAndTracker: reported while its footer directive is on (disableConstraint, default true)", () => {
    expect(only("third-party/SillyTavern-Simply-LoreAndTracker")).toEqual(["reply-tracker-footer"]);
    expect(only("third-party/SillyTavern-Simply-LoreAndTracker", { simply_lore_and_tracker: { disableConstraint: true } })).toEqual(["reply-tracker-footer"]);
    expect(only("third-party/SillyTavern-Simply-LoreAndTracker", { simply_lore_and_tracker: { disableConstraint: false } })).toEqual([]);
    expect(off("third-party/SillyTavern-Simply-LoreAndTracker")).toEqual([]);
  });
});
