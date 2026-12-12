import { CHECKS, isDismissed, runCheck, withDismissal, type Check } from "./checks";
import { beforeYouStart, installFindings, nextRepairStep, playFindings, repairSteps, setupAlert, setupCounts, setupFindings, viewerRepairStep } from "./repair";
import { createSaveHealth } from "./saveHealth";
import { loopbackUrl } from "./imageHealth";
import { hudSetupText, hudSetupTitle } from "./pipeline";
import { FEATURES } from "@features/registry";
import { jargonIn } from "@features/jargon";
import type { RuntimeSnapshot } from "./types";

const quiet = (overrides: Record<string, unknown> = {}): RuntimeSnapshot => ({
  storyId: "s",
  extraction: { settings: { enabled: true, profileId: "p" } },
  requirements: { ready: true, missingPersonas: [], missingMembers: [], missingLorebooks: [] },
  saveHealth: createSaveHealth(),
  ui: { authorView: false },
  ...overrides,
}) as unknown as RuntimeSnapshot;

const IMAGE_HEALTH = { enabled: true, backend: "comfy", automation: "story", service: "absent", detail: "ComfyUI did not answer.", source: null, missingModels: ["missing.safetensors"], broker: "none", promptProfileMissing: true,
  storyWorkflows: { wanted: ["SO-Portrait.json"], missing: ["SO-Portrait.json"], missingNodes: ["FaceDetailer"], comfySource: true } };

const everything = (overrides: Record<string, unknown> = {}): RuntimeSnapshot => quiet({
  extraction: { settings: { enabled: true, profileId: null } },
  roleRoutes: [
    { role: "director", label: "director", profileId: "d", state: "failed", detail: "boom", effort: "default" },
    { role: "read", label: "Story reads", profileId: "r", state: "not-answering", detail: "Story reads: the profile is not answering (402)", effort: "default", fallback: "Backup" },
  ],
  noGroup: { notice: "Stories play in group chats.", storyId: "s", storyTitle: "The Ruins" },
  requirements: {
    ready: false,
    missingMembers: ["Ghost", "Belle"], absentMembers: ["Ghost"], mutedMembers: ["Vael"],
    missingLorebooks: ["Gone", "Unscanned"], absentLorebooks: ["Gone"],
    missingPersonas: ["Apprentice", "Traveller"], absentPersonas: ["Apprentice"], missingFixedName: "Mara",
    slotConflict: { book: "My Notes", kind: "user-book" },
  },
  loreEvidence: { last: null, hiddenBooks: ["Sun Ruins"] },
  memory: { wiBook: { name: "Story Orchestrator - S - c1", chatId: "c1" }, chapters: [{ status: "degraded", playerTitle: "The Gate" }] },
  saveHealth: { ...createSaveHealth(), pendingBoundary: 7 },
  secretLeaks: ["Summarize"],
  thinkingSilent: true,
  contextOverServer: { set: 98304, served: 32768, url: "http://127.0.0.1:18888" },
  imageStory: { checkpoints: true, scenes: false },
  imageHealth: IMAGE_HEALTH,
  imageRetired: [{ where: "background", was: "flux1-dev-fp8.safetensors" }],
  spriteLookIssues: [{ name: "Arin", reason: "Choose a reference expression pack in Studio." }],
  staleArtwork: ["Arin"],
  spriteRecipe: { status: "missing", problem: "ComfyUI offers no Qwen Image 2.1 edit diffusion model.", source: null, waiting: ["Arin"] },
  spriteStage: { builtInExpressions: true, packIssues: [{ name: "Belle", reason: "no sprite pack on the card (so_sprites)" }], inventory: {} },
  gameAuthor: { quests: [], scopeOverflow: ["met_cartographer"], widgets: [], discoveryOverflow: ["heard_debt"], heldQuests: ["rescue"], consequenceConflicts: ["town_mood"] },
  sameCharacter: ["the captain"],
  patternsUnavailable: true,
  lifeAuthor: { rows: [], scopeOverflow: ["rel_arin_player_trust"], proposals: [] },
  wiGating: { mode: "scan", drift: [{ lorebook: "Ruins", comment: "CP2" }], missingKey: [] },
  globalStoryLore: ["Ruins Lore"],
  loreWeightedGroups: ["weather"],
  exampleDrops: ["Arin"],
  loreBudget: { chatId: "c1", scans: 10, starved: [{ book: "Ruins Lore", uid: 3, comment: "Gate", via: "forced", count: 3 }], consumer: "Atlas", lastCut: [], cap: 0, storyTokens: 4000 },
  orphanedLorebooks: [{ name: "Story Orchestrator - Old - c0", detail: "4 memories", label: "the old chat" }],
  stylesMissing: true,
  servedBuild: { running: "b".repeat(64), installed: "a".repeat(64) },
  stateSize: { blobChars: 9 * 1024 * 1024, libraryChars: 0 },
  libraryLost: { stories: ["ruins"], sessions: [], changed: [] },
  judgeRouteGaps: [{ key: "canonDraft", provider: "systemone-local", problem: "unmeasured" }],
  judgeBreaker: { reason: "quota", until: "2026-12-08T00:27:00.000Z", status: 402 },
  extensionConflicts: ["stepped-thinking-separated", "presence", "prompt-inspector", "vectors-world-info", "cc-send-if-empty", "nemo-lorebook-spacing", "recast-autorun",
    "worldsapart", "deslopper-rewrite-saved", "deep-swipe", "echocore", "ejs-template", "story-tracker", "ptmt-layout", "seeker-persona-stage", "reply-tracker-footer"],
  tunnelVisionBooks: [{ name: "Ruins Lore", suppressesScan: true, canWrite: true }],
  tavernOsRewrites: true,
  playerSetup: {
    storyId: "s", pending: false, needsPane: true, switched: true, record: { pending: false, avatarId: "mara.png", name: "Mara", lockFailed: "the chat did not take the persona lock" }, lockedName: "Mara",
    current: { avatarId: "belle.png", name: "Belle" }, castClash: "Belle", descriptionEmpty: true, injectOff: true, beforeFirstMessage: true,
  },
  ...overrides,
});

const EXCLUSIVE_VARIANTS: Record<string, Record<string, unknown>> = {
  "session-expired": { saveHealth: { ...createSaveHealth(), pendingBoundary: 7, lastOutcome: "unsaved", lastStatus: 403, consecutiveFailures: 290 } },
  "gpu-broker-absent": { imageHealth: { ...IMAGE_HEALTH, broker: null, localText: true } },
  "living-route-unavailable": {
    living: { canSave: false, author: null, due: true },
    roleRoutes: [{ role: "authoring", label: "Authoring", profileId: null, state: "not-configured", detail: "Authoring: the routed model is not offered.", effort: "default" }],
  },
};

const fired = (check: Check) => runCheck(check, everything(EXCLUSIVE_VARIANTS[check.id] ?? {}));

const REPAIR_ORDER = [
  "memory-model", "model-role", "story-needs-group",
  "cast-absent", "cast-unbound", "lore-absent", "lore-unscanned", "lore-hidden", "persona-absent", "persona-unselected", "memory-slot-taken", "save-unconfirmed", "persona-fit", "persona-lock",
  "model-role-outage", "context-over-server", "cast-muted", "transcript-copiers", "model-not-thinking", "tunnelvision-story-lore", "stepped-thinking-separated", "presence-hides-chat", "prompt-inspector-on", "two-polishers",
  "worldsapart-lore", "deslopper-rewrites-saved", "deep-swipe-rewinds", "echocore-appends", "ejs-template-runs", "reply-tracker-footer", "persona-switch", "persona-fit-cast", "lore-budget-starved", "library-lost-to-tab", "state-size-large", "chapter-unsummarized", "wi-gating-drift", "story-lore-global", "orphaned-lorebooks", "judge-route-uncalibrated", "judge-unavailable", "styles-missing",
  "images-on-no-service", "image-model-missing", "image-model-retired", "image-prompt-profile-missing", "story-workflow-missing", "picture-artwork-stale", "stage-pack-missing", "quest-scope-overflow", "relationship-scope-overflow",
  "discovery-scope-overflow", "patterns-unavailable",
];

const duplicateIds = (registry: readonly Check[]): string[] =>
  [...new Set(registry.map((check) => check.id).filter((id, index, ids) => ids.indexOf(id) !== index))];

const repairOrder = (registry: readonly Check[]): string[] =>
  repairSteps(everything({ ui: { authorView: true } }), registry).map((step) => step.check);

const swapped = (registry: readonly Check[], a: string, b: string): Check[] => {
  const ids = registry.map((check) => check.id);
  const copy = [...registry];
  [copy[ids.indexOf(a)], copy[ids.indexOf(b)]] = [copy[ids.indexOf(b)], copy[ids.indexOf(a)]];
  return copy;
};

describe("v2.7 plan 04: one check registry", () => {
  it("every check has a unique id and a known severity", () => {
    expect(duplicateIds(CHECKS)).toEqual([]);
    for (const check of CHECKS) expect(["blocks", "degrades", "info"]).toContain(check.severity);
  });

  it("every check fires on the complete fixture and states its consequence before its detail", () => {
    const results = CHECKS.map((check) => [check.id, fired(check)] as const);
    expect(results.filter(([, result]) => !result).map(([id]) => id)).toEqual([]);
    for (const [, result] of results) {
      expect(result?.consequence.trim().length).toBeGreaterThan(0);
      expect(result?.detail.trim().length).toBeGreaterThan(0);
    }
  });

  it("player copy uses no jargon word", () => {
    const offenders = CHECKS.flatMap((check) => {
      const player = fired(check)?.player;
      return player ? jargonIn(player).map((entry) => `${check.id}: ${entry.term}`) : [];
    });
    expect(offenders).toEqual([]);
  });

  it("names only features that exist", () => {
    const ids = new Set(FEATURES.map((feature) => feature.id));
    expect(CHECKS.filter((check) => check.feature && !ids.has(check.feature)).map((check) => check.id)).toEqual([]);
  });

  it("a blocks check has no dismiss path; every other severity has one", () => {
    for (const check of CHECKS) expect(fired(check)?.dismissable).toBe(check.severity !== "blocks");
  });

  it("control: a planted blocks check with a stored dismissal is still in Repair, and a planted duplicate id is caught", () => {
    const planted: Check = { id: "planted", area: "lore", scope: "install", audience: "author", severity: "blocks", detect: () => ({ consequence: "c", detail: "d" }) };
    expect(repairSteps(quiet({ dismissedChecks: ["planted"] }), [planted]).map((step) => step.check)).toEqual(["planted"]);
    expect(duplicateIds([...CHECKS, { ...CHECKS[3] }])).toEqual([CHECKS[3].id]);
    expect(duplicateIds([...CHECKS, planted, { ...planted, severity: "info" }])).toEqual(["planted"]);
  });
});

describe("v2.7 plan 04 B: Repair is the registry's ordering (F33)", () => {
  it("lists every finding in the declared order: blocks first, then degrades, each in registry order", () => {
    const steps = repairSteps(everything({ ui: { authorView: true } }));
    expect(steps.map((step) => step.check)).toEqual(REPAIR_ORDER);
    expect(repairOrder(CHECKS)).toEqual(REPAIR_ORDER);
    const firstDegrade = steps.findIndex((step) => step.severity === "degrades");
    expect(steps.slice(firstDegrade).every((step) => step.severity === "degrades")).toBe(true);
  });

  it("control: a registry with two checks of one severity swapped fails the declared order", () => {
    const reordered = repairOrder(swapped(CHECKS, "cast-absent", "lore-absent"));
    expect(reordered).not.toEqual(REPAIR_ORDER);
    expect(reordered).toEqual(REPAIR_ORDER.map((id) => (id === "cast-absent" ? "lore-absent" : id === "lore-absent" ? "cast-absent" : id)));
    expect(repairOrder(swapped(CHECKS, "transcript-copiers", "orphaned-lorebooks"))).not.toEqual(REPAIR_ORDER);
  });

  it("control: a degrades check moved ahead of every blocks check still lists after them", () => {
    const thinking = CHECKS.find((check) => check.id === "model-not-thinking") as Check;
    const blocks = REPAIR_ORDER.filter((id) => CHECKS.find((check) => check.id === id)?.severity === "blocks");
    expect(repairOrder([thinking, ...CHECKS.filter((check) => check !== thinking)]))
      .toEqual([...blocks, "model-not-thinking", ...REPAIR_ORDER.filter((id) => !blocks.includes(id) && id !== "model-not-thinking")]);
  });

  it("keeps the shipped degrades rows (privacy, thinking) in Repair", () => {
    expect(nextRepairStep(quiet({ secretLeaks: ["Summarize"] }))?.check).toBe("transcript-copiers");
    expect(nextRepairStep(quiet({ thinkingSilent: true }))?.check).toBe("model-not-thinking");
  });

  it("with no story only install checks and the engine-free one run, and an ordinary chat is quiet", () => {
    expect(repairSteps(everything({ storyId: null })).map((step) => step.check))
      .toEqual(["story-needs-group", "context-over-server", "library-lost-to-tab", "state-size-large", "wi-gating-drift", "story-lore-global", "orphaned-lorebooks", "judge-route-uncalibrated", "judge-unavailable", "styles-missing", "images-on-no-service", "image-model-missing", "image-model-retired", "image-prompt-profile-missing"]);
    expect(repairSteps(quiet({ storyId: null }))).toEqual([]);
  });

  it("info never enters Repair and never raises the HUD count; it shows in the Setup list", () => {
    const info: Check = { id: "planted-info", area: "lore", scope: "install", audience: "player", severity: "info", detect: () => ({ consequence: "Something new.", detail: "New." }) };
    const snapshot = quiet();
    expect(repairSteps(snapshot, [info])).toEqual([]);
    expect(setupCounts(snapshot, [info])).toEqual({ blocks: 0, degrades: 0 });
    expect(setupFindings(snapshot, [info]).info.map((step) => step.check)).toEqual(["planted-info"]);
  });
});

describe("v2.7 plan 04 C: dismissal (decision 4, F34)", () => {
  it("a dismissed degrades finding leaves Repair, the HUD and the live list, and is listed as dismissed", () => {
    const snapshot = quiet({ thinkingSilent: true, dismissedChecks: ["model-not-thinking"] });
    expect(repairSteps(snapshot)).toEqual([]);
    expect(setupAlert(snapshot)).toBeNull();
    expect(setupCounts(snapshot)).toEqual({ blocks: 0, degrades: 0 });
    expect(setupFindings(snapshot).dismissed.map((step) => step.check)).toEqual(["model-not-thinking"]);
  });

  it("a stored dismissal of a blocks finding is ignored", () => {
    const snapshot = quiet({ extraction: { settings: { enabled: true, profileId: null } }, dismissedChecks: ["memory-model"] });
    expect(nextRepairStep(snapshot)?.check).toBe("memory-model");
    expect(setupFindings(snapshot).blocks.map((step) => step.check)).toEqual(["memory-model"]);
    expect(setupFindings(snapshot).dismissed).toEqual([]);
    expect(isDismissed({ check: "memory-model", dismissable: false }, ["memory-model"])).toBe(false);
  });

  it("dismissing is per check and reversible", () => {
    expect(withDismissal([], "a", true)).toEqual(["a"]);
    expect(withDismissal(["a"], "a", true)).toEqual(["a"]);
    expect(withDismissal(["a", "b"], "a", false)).toEqual(["b"]);
  });
});

describe("v2.7 plan 04 C: one surface", () => {
  it("the HUD counts by severity, leaving the save row to its own line and install-scope rows to Settings", () => {
    const counts = setupCounts(everything({ ui: { authorView: true } }));
    expect(counts).toEqual({ blocks: 13, degrades: 26 });
    expect(hudSetupText(counts)).toBe("fix setup (39)");
    expect(hudSetupText({ blocks: 0, degrades: 2 })).toBe("check setup (2)");
    expect(hudSetupTitle({ blocks: 1, degrades: 2 })).toBe("1 thing stops the story. 2 things weaken it.");
  });

  it("Play keeps blocks but leaves install-scope degrades and info rows to Settings", () => {
    const snapshot = everything({ ui: { authorView: true } });
    const install = new Set(installFindings(snapshot).map((step) => step.check));
    const play = playFindings(snapshot);
    expect(install.size).toBeGreaterThan(0);
    expect([...play.degrades, ...play.info].some((step) => install.has(step.check))).toBe(false);
    expect(play.blocks).toEqual(setupFindings(snapshot).blocks);
  });

  it("Before you start lists this story's blocks findings in player copy", () => {
    const steps = beforeYouStart(everything());
    expect(steps.every((step) => step.severity === "blocks" && step.player !== null)).toBe(true);
    expect(steps.map((step) => step.check)).toContain("memory-model");
    expect(steps.map((step) => step.check)).not.toContain("lore-hidden");
  });

  it("Getting started reads the install checks", () => {
    expect(installFindings(everything({ ui: { authorView: true } })).map((step) => step.check))
      .toEqual(["context-over-server", "library-lost-to-tab", "state-size-large", "wi-gating-drift", "story-lore-global", "orphaned-lorebooks", "judge-route-uncalibrated", "judge-unavailable", "styles-missing", "images-on-no-service", "image-model-missing", "image-model-retired", "image-prompt-profile-missing", "sprite-qwen-route-missing", "gpu-broker-no-text-model", "sprites-builtin-expressions", "stale-build"]);
    expect(installFindings(everything()).map((step) => step.check)).toEqual(["context-over-server", "library-lost-to-tab", "state-size-large", "styles-missing", "sprites-builtin-expressions", "stale-build"]);
  });

  it("the story-needs-group finding carries the make-a-group fix", () => {
    expect(runCheck(CHECKS.find((check) => check.id === "story-needs-group") as Check, everything({ storyId: null }))?.action)
      .toEqual({ kind: "make-group", storyId: "s", label: "Make a group for this story" });
  });
});

describe("v2.7 plan 04 privacy leg (K1, F34): the copier finding a player sees does not depend on a held secret", () => {
  const player = (held: boolean) => quiet({ secretLeaks: ["Summarize"], secretsHeld: held });
  const author = (held: boolean) => quiet({ secretLeaks: ["Summarize"], secretsHeld: held, ui: { authorView: true } });
  const surfaces = (snapshot: RuntimeSnapshot) => JSON.stringify({
    repair: viewerRepairStep(snapshot), hud: setupAlert(snapshot), counts: setupCounts(snapshot), text: hudSetupText(setupCounts(snapshot)),
    title: hudSetupTitle(setupCounts(snapshot)), setup: setupFindings(snapshot), before: beforeYouStart(snapshot), install: installFindings(snapshot),
  });

  it("every player surface is byte-identical with and without a held secret", () => {
    expect(surfaces(player(true))).toBe(surfaces(player(false)));
    expect(surfaces(player(false))).not.toMatch(/held|hiding|unaware/i);
  });

  it("for each copier on its own", () => {
    for (const copier of ["Summarize", "Vector Storage"]) {
      const one = (held: boolean) => quiet({ secretLeaks: [copier], secretsHeld: held });
      expect(surfaces(one(true))).toBe(surfaces(one(false)));
    }
  });

  it("the author detail differs only in Author view", () => {
    expect(setupFindings(author(true)).degrades[0]?.detail).toMatch(/A secret is held right now/);
    expect(setupFindings(author(false)).degrades[0]?.detail).toMatch(/No secret is held yet/);
    expect(setupFindings(author(true)).degrades[0]?.consequence).toBe(setupFindings(author(false)).degrades[0]?.consequence);
  });
});

describe("v2.8 small fixes 2: an absent GPU broker is named only when it matters", () => {
  const gpu = CHECKS.find((check) => check.id === "gpu-broker-absent") as Check;
  const author = (imageHealth: Record<string, unknown>) => quiet({ storyId: null, ui: { authorView: true }, imageHealth: { ...IMAGE_HEALTH, ...imageHealth } });

  it("is info, author-only and points at the image settings", () => {
    expect(gpu).toMatchObject({ severity: "info", audience: "author", scope: "install" });
    expect(runCheck(gpu, author({ broker: null, localText: true }))).toMatchObject({ severity: "info", player: null, targetId: "so-image-settings" });
    expect(setupFindings(author({ broker: null, localText: true })).info.map((step) => step.check)).toContain("gpu-broker-absent");
    expect(setupCounts(author({ broker: null, localText: true }))).toEqual(setupCounts(author({ broker: "none", localText: true })));
  });

  it("a local text model is one served from this machine", () => {
    expect(["http://127.0.0.1:5001", "http://localhost:8080/v1", "http://[::1]:8080"].map(loopbackUrl)).toEqual([true, true, true]);
    expect(["https://api.example.com", "http://192.168.50.130:8000", "", "not a url"].map(loopbackUrl)).toEqual([false, false, false, false]);
  });

  it("stays quiet with a broker, a remote text model or images off", () => {
    expect(runCheck(gpu, author({ broker: "none", localText: true }))).toBeNull();
    expect(runCheck(gpu, author({ broker: null, localText: false }))).toBeNull();
    expect(runCheck(gpu, author({ broker: null }))).toBeNull();
    expect(runCheck(gpu, author({ broker: null, localText: true, enabled: false }))).toBeNull();
  });
});

describe("v3.0 71 C45/C46: playtest silent failures reach the player", () => {
  const stale = CHECKS.find((check) => check.id === "picture-artwork-stale") as Check;
  const role = CHECKS.find((check) => check.id === "model-role") as Check;
  const authoring = { role: "authoring", label: "Authoring", profileId: null, state: "not-configured", detail: "Authoring: opencode openai/gpt-6.1-sol is not offered.", effort: "default" };

  it("stale prepared artwork is a player degrades row pointing at Images & stage, quiet when nothing is stale", () => {
    expect(stale).toMatchObject({ severity: "degrades", audience: "player", scope: "story" });
    expect(runCheck(stale, quiet({ staleArtwork: ["Arin", "Belle"] }))).toMatchObject({ targetId: "so-sprite-cast", player: expect.stringMatching(/pictures are paused/) });
    expect(playFindings(quiet({ staleArtwork: ["Arin"] })).degrades.map((step) => step.check)).toContain("picture-artwork-stale");
    expect(runCheck(stale, quiet({ staleArtwork: [] }))).toBeNull();
    expect(runCheck(stale, quiet())).toBeNull();
  });

  it("an authoring route that is not offered shows player copy in player view, even behind a role with none", () => {
    const alone = quiet({ roleRoutes: [authoring] });
    expect(runCheck(role, alone)?.player).toMatch(/road ahead/);
    expect(viewerRepairStep(alone)).toMatchObject({ check: "model-role", consequence: expect.stringMatching(/road ahead/) });
    expect(setupAlert(alone)?.check).toBe("model-role");
    const behind = quiet({ roleRoutes: [{ ...authoring, role: "director", label: "director" }, authoring] });
    expect(runCheck(role, behind)).toMatchObject({ consequence: expect.stringMatching(/Speaker direction/), player: expect.stringMatching(/road ahead/) });
    expect(runCheck(role, quiet({ roleRoutes: [{ ...authoring, role: "director", label: "director" }] }))?.player).toBeNull();
  });
});

describe("v3.0 74 C-living: a due director whose route cannot run is a row, not silence", () => {
  const check = CHECKS.find((entry) => entry.id === "living-route-unavailable") as Check;
  const authoring = { role: "authoring", label: "Authoring", profileId: null, state: "not-configured", detail: "Authoring: the routed model is not offered.", effort: "default" };

  it("fires for the player while the director is due and the authoring route is missing or not answering", () => {
    expect(check).toMatchObject({ severity: "degrades", audience: "player", scope: "story", feature: "living-story" });
    expect(runCheck(check, quiet({ living: { canSave: true, author: null, due: true }, roleRoutes: [authoring] }))).toMatchObject({
      targetId: "so-role-profile-authoring", player: expect.stringMatching(/road ahead/),
    });
    expect(runCheck(check, quiet({ living: { canSave: true, author: null, due: true }, roleRoutes: [{ ...authoring, state: "not-answering" }] }))).not.toBeNull();
    expect(playFindings(quiet({ living: { canSave: true, author: null, due: true }, roleRoutes: [authoring] })).degrades.map((step) => step.check)).toContain("living-route-unavailable");
  });

  it("stays quiet when nothing is due, the route answers, or a stand-in covers it", () => {
    expect(runCheck(check, quiet({ living: { canSave: true, author: null }, roleRoutes: [authoring] }))).toBeNull();
    expect(runCheck(check, quiet({ roleRoutes: [authoring] }))).toBeNull();
    expect(runCheck(check, quiet({ living: { canSave: true, author: null, due: true }, roleRoutes: [{ ...authoring, state: "ok" }] }))).toBeNull();
    expect(runCheck(check, quiet({ living: { canSave: true, author: null, due: true }, roleRoutes: [{ ...authoring, state: "not-answering", fallback: "Backup" }] }))).toBeNull();
  });
});

describe("plan 86 G2: a stale page session is one blocks row with a reload, not a save line", () => {
  const stale = quiet({ saveHealth: { ...createSaveHealth(), pendingBoundary: 7, lastOutcome: "unsaved", lastStatus: 403, consecutiveFailures: 3 } });

  it("names the reload and replaces the save row", () => {
    const steps = repairSteps(stale);
    expect(steps.map((step) => step.check)).toEqual(["session-expired"]);
    expect(steps[0]).toMatchObject({ severity: "blocks", action: { kind: "reload-page" } });
    expect(setupAlert(stale)?.check).toBe("session-expired");
  });

  it("control: a 500 keeps the ordinary save row", () => {
    const failed = quiet({ saveHealth: { ...createSaveHealth(), pendingBoundary: 7, lastOutcome: "unsaved", lastStatus: 500, consecutiveFailures: 1 } });
    expect(repairSteps(failed).map((step) => step.check)).toEqual(["save-unconfirmed"]);
  });
});
