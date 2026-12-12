import type { PassRole } from "@extraction/passRole";
import { DEFAULT_JUDGE_PROVIDER, JUDGE_PROVIDERS } from "@judge/providers";
import { judgeProviderControlId, type JudgeCalibrationProblem, type JudgeReadinessKey } from "@judge/readiness";
import { JUDGE_USE_LABELS, ridesWardenRoute } from "@judge/settings";
import { JUDGE_UNAVAILABLE_CHECK } from "./checksJudge";
import type { RuntimeSnapshot } from "./types";
import type { Check, CheckFinding } from "./checks";
import { hasUnsavedChanges, playerSaveNotice, SAVE_PLAYER_TEXT, sessionExpired } from "./saveHealth";
import { overLimit, STATE_SIZE_LIMITS } from "./stateSizeCore";
import { anyLost } from "./libraryIndexCore";
import { PLAYER_COPY } from "./narrative";
import { ROLE_OUTAGE_STATES, ROLE_PROBLEM_STATES } from "./roleHealth";
import { mutedMembersText, REPAIR_PLAYER_COPY, TRANSPORT_PLAYER_TEXT } from "./pipeline";
import { uncappedFinding } from "./loreBudget";

export const SESSION_EXPIRED_PLAYER_TEXT = "This page lost its connection to SillyTavern, so nothing has been saved since. Reload the page to keep playing.";

export const REPAIR_TARGET_IDS = { memoryModel: "so-extraction-profile" } as const;

export const WI_GATING_TARGET_ID = "so-wi-gating";

export const STORY_LORE_TARGET_ID = "so-story-lore-global";

export const roleProfileTargetId = (role: PassRole): string => `so-role-profile-${role}`;

export const ROLE_CONSEQUENCES: Record<PassRole, string> = {
  read: "The story will not advance on its own until this is fixed.",
  synthesis: "Scene summaries and the story so far stop updating.",
  authoring: "The wizard, the driver's suggestions and the prepared road ahead stop working.",
  director: "Speaker direction falls back to ST's own choice.",
  curator: "The World Info curator stops proposing changes.",
  inner: "Characters stop preparing a private intent before they speak.",
  lore: "The curator stops proposing new lorebook entries.",
  polish: "Reply polish stops; replies stay as written.",
};

export const ROLE_PLAYER_COPY: Partial<Record<PassRole, string>> = {
  read: REPAIR_PLAYER_COPY.read,
  synthesis: REPAIR_PLAYER_COPY.synthesis,
  authoring: REPAIR_PLAYER_COPY.authoring,
};

type Requirements = RuntimeSnapshot["requirements"];

export const provisionableMissing = (requirements: Requirements) => ({
  personas: requirements.missingPersonas,
  members: requirements.absentMembers ?? requirements.missingMembers,
  lorebooks: requirements.absentLorebooks ?? requirements.missingLorebooks,
});

const MISSING_CAST = "The story expects characters who are not in this group, so their scenes never arrive.";
const MISSING_LORE = "The story reads from lore it cannot see, so nothing it needs to know is in play.";
const them = (names: string[], one: string, many: string) => (names.length === 1 ? one : many);
const quoted = (names: string[]) => names.map((name) => `"${name}"`).join(", ");

const requirementsOf = (snapshot: RuntimeSnapshot): Requirements | null => snapshot.requirements ?? null;

export const castAbsent = (requirements: Requirements): CheckFinding | null => {
  const absent = provisionableMissing(requirements).members;
  return absent.length ? { consequence: MISSING_CAST, detail: `No card on this install: ${absent.join(", ")}`, provisionable: true, player: REPAIR_PLAYER_COPY.cast } : null;
};

export const castUnbound = (requirements: Requirements): CheckFinding | null => {
  const absent = provisionableMissing(requirements).members;
  const unbound = requirements.missingMembers.filter((member) => !absent.includes(member));
  if (!unbound.length) return null;
  return {
    consequence: MISSING_CAST,
    detail: `Not in the group: ${unbound.join(", ")}. ${them(unbound, "The card exists", "The cards exist")}, so ${them(unbound, "add it", "add them")} back to the group.`,
    player: REPAIR_PLAYER_COPY.cast,
    action: { kind: "add-members", members: unbound, label: `Add ${unbound.join(", ")} back to the group` },
    target: { kind: "group-members" },
  };
};

export const castMuted = (requirements: Requirements): CheckFinding | null => {
  const muted = requirements.mutedMembers ?? [];
  if (!muted.length) return null;
  return {
    consequence: mutedMembersText(muted),
    detail: `Muted in the group: ${muted.join(", ")}. Unmute ${them(muted, "this member", "these members")} in the group's member list.`,
    player: mutedMembersText(muted),
    action: { kind: "unmute-members", members: muted, label: `Unmute ${muted.join(", ")}` },
    target: { kind: "group-members" },
  };
};

export const loreAbsent = (requirements: Requirements): CheckFinding | null => {
  const absent = provisionableMissing(requirements).lorebooks;
  return absent.length ? { consequence: MISSING_LORE, detail: `No lorebook on this install: ${absent.join(", ")}`, provisionable: true, player: REPAIR_PLAYER_COPY.lore } : null;
};

export const loreUnscanned = (requirements: Requirements): CheckFinding | null => {
  const absent = provisionableMissing(requirements).lorebooks;
  const unscanned = requirements.missingLorebooks.filter((book) => !absent.includes(book));
  if (!unscanned.length) return null;
  return {
    consequence: MISSING_LORE,
    detail: `${unscanned.join(", ")} ${them(unscanned, "exists", "exist")} on this install but this chat does not scan ${them(unscanned, "it", "them")}. ` +
      "A story's own lorebooks load with the story in the chats that play it; on this install SillyTavern does not let them be added at scan time, " +
      `so select ${them(unscanned, "it", "them")} in World Info.`,
    player: REPAIR_PLAYER_COPY.lore,
  };
};

export const personaAbsent = (requirements: Requirements): CheckFinding | null => {
  const absent = requirements.absentPersonas ?? [];
  if (!absent.length) return null;
  return {
    consequence: `This story requires the persona ${quoted(absent)}, which does not exist on this install, so it never starts.`,
    detail: `No persona called ${quoted(absent)} on this install. Remove the requirement from the story, let the wizard propose it, or create ` +
      `${them(absent, "that persona", "those personas")} in SillyTavern's Persona Management.`,
    player: REPAIR_PLAYER_COPY.persona,
    action: { kind: "remove-personas", members: absent, label: `Remove the ${quoted(absent)} persona requirement` },
  };
};

export const personaUnselected = (requirements: Requirements): CheckFinding | null => {
  const absent = requirements.absentPersonas ?? [];
  const unselected = requirements.missingPersonas.filter((name) => !absent.includes(name));
  if (!unselected.length) return null;
  return {
    consequence: `This story is written for the persona ${quoted(unselected)}, and a different one is selected.`,
    detail: `Missing persona: ${unselected.join(", ")}. Select it in Persona Management.`,
    player: REPAIR_PLAYER_COPY.persona,
  };
};

const fromRequirements = (read: (requirements: Requirements) => CheckFinding | null) => (snapshot: RuntimeSnapshot): CheckFinding | null => {
  const requirements = requirementsOf(snapshot);
  return requirements ? read(requirements) : null;
};

const entryCounts = (entries: Array<{ lorebook: string; comment: string }>) => {
  const counts = new Map<string, number>();
  entries.forEach((entry) => counts.set(entry.lorebook, (counts.get(entry.lorebook) ?? 0) + 1));
  return [...counts].map(([lorebook, count]) => `${count} ${count === 1 ? "entry" : "entries"} in ${lorebook}`).join(", ");
};

const story = (id: string, area: Check["area"], audience: Check["audience"], detect: Check["detect"], feature?: string): Check =>
  ({ id, area, scope: "story", audience, severity: "blocks", detect, ...(feature ? { feature } : {}) });

export const MEMORY_MODEL_CHECK = story("memory-model", "memory-model", "player", (snapshot) => {
  const settings = snapshot.extraction.settings;
  const config = snapshot.extractionHealth?.kind === "config" ? snapshot.extractionHealth.detail : null;
  if (settings.enabled && settings.profileId && !config) return null;
  return {
    consequence: "The story will not advance on its own until this is set.",
    detail: !settings.enabled ? "Automatic story advancement is off." : settings.profileId ? config ?? "" : "No memory model profile is selected.",
    target: { kind: "setting", id: REPAIR_TARGET_IDS.memoryModel },
    player: REPAIR_PLAYER_COPY.memoryModel,
  };
}, "memory");

export const MODEL_ROLE_CHECK = story("model-role", "model-role", "player", (snapshot) => {
  const problems = (snapshot.roleRoutes ?? []).filter((entry) => ROLE_PROBLEM_STATES.has(entry.state));
  const route = problems[0];
  if (!route) return null;
  const player = problems.map((entry) => ROLE_PLAYER_COPY[entry.role]).find(Boolean) ?? null;
  return { consequence: ROLE_CONSEQUENCES[route.role], detail: route.detail, target: { kind: "setting", id: roleProfileTargetId(route.role) }, player };
}, "models-per-task");

export const ROLE_OUTAGE_CONSEQUENCES: Record<PassRole, string> = {
  read: "The story is not advancing on its own while this model is not answering. It is retried on its own, and the chat stays playable.",
  synthesis: "Scene summaries and the story so far pause until this model answers again.",
  authoring: "The wizard, the driver's suggestions and the prepared road ahead pause until this model answers again.",
  director: "Speaker direction falls back to ST's own choice until this model answers again.",
  curator: "The World Info curator pauses until this model answers again.",
  inner: "Characters skip their private intent until this model answers again.",
  lore: "The curator stops proposing new lorebook entries until this model answers again.",
  polish: "Reply polish pauses until this model answers again.",
};

const ROLE_OUTAGE_PLAYER_COPY: Partial<Record<PassRole, string>> = {
  read: TRANSPORT_PLAYER_TEXT,
  synthesis: "The story so far pauses until the model answers again.",
};

const STAND_IN_PLAYER_TEXT = "A model the story uses is not answering, so another one is standing in until it is back.";

export const MODEL_ROLE_OUTAGE_CHECK: Check = {
  id: "model-role-outage", area: "model-role", scope: "story", audience: "player", severity: "degrades", feature: "models-per-task",
  detect: (snapshot) => {
    const route = (snapshot.roleRoutes ?? []).find((entry) => ROLE_OUTAGE_STATES.has(entry.state));
    if (!route) return null;
    return route.fallback ? {
      consequence: `${route.label} is not answering, so ${route.fallback} stands in until it answers again.`,
      detail: route.detail,
      target: { kind: "setting", id: roleProfileTargetId(route.role) },
      player: route.role === "read" || route.role === "synthesis" ? STAND_IN_PLAYER_TEXT : null,
    } : {
      consequence: ROLE_OUTAGE_CONSEQUENCES[route.role],
      detail: route.detail,
      target: { kind: "setting", id: roleProfileTargetId(route.role) },
      player: ROLE_OUTAGE_PLAYER_COPY[route.role] ?? null,
    };
  },
};

const CONTEXT_OVER_SERVER_CHECK: Check = {
  id: "context-over-server", area: "model-role", scope: "install", audience: "player", severity: "degrades", feature: "models-per-task",
  detect: ({ contextOverServer: over }) => (over ? {
    consequence: `Replies stop past ${over.served} tokens: the connection asks for ${over.set}.`,
    detail: `${over.url} serves ${over.served}. Set the preset's context to that.`,
    player: "Long chats will stop getting replies: lower the context size.",
  } : null),
};

export const LIVING_ROUTE_CHECK: Check = {
  id: "living-route-unavailable", area: "model-role", scope: "story", audience: "player", severity: "degrades", feature: "living-story",
  detect: (snapshot) => {
    const route = snapshot.living?.due ? (snapshot.roleRoutes ?? []).find((entry) => entry.role === "authoring") : undefined;
    if (!route || route.fallback || !(ROLE_PROBLEM_STATES.has(route.state) || ROLE_OUTAGE_STATES.has(route.state))) return null;
    return {
      consequence: "The story director is due to write the road ahead from here, but its authoring model cannot run, so no new way forward or branch is written.",
      detail: route.detail,
      target: { kind: "setting", id: roleProfileTargetId("authoring") },
      player: REPAIR_PLAYER_COPY.authoring,
    };
  },
};

export const MODEL_CHECKS: readonly Check[] = [MEMORY_MODEL_CHECK, MODEL_ROLE_CHECK, MODEL_ROLE_OUTAGE_CHECK, LIVING_ROUTE_CHECK, CONTEXT_OVER_SERVER_CHECK];

export const REQUIREMENT_CHECKS: readonly Check[] = [
  story("cast-absent", "cast", "player", fromRequirements(castAbsent), "stories"),
  story("cast-unbound", "cast", "player", fromRequirements(castUnbound), "stories"),
  { ...story("cast-muted", "cast", "player", fromRequirements(castMuted), "stories"), severity: "degrades" },
  story("lore-absent", "lore", "player", fromRequirements(loreAbsent), "story-lorebooks"),
  story("lore-unscanned", "lore", "player", fromRequirements(loreUnscanned), "story-lorebooks"),
  story("lore-hidden", "lore", "author", (snapshot) => {
    const hidden = snapshot.requirements ? snapshot.loreEvidence?.hiddenBooks ?? [] : [];
    return hidden.length ? { consequence: "Another extension is hiding this story's lorebook from the model.", detail: `Hidden from the model: ${hidden.join(", ")}` } : null;
  }, "story-lorebooks"),
  story("persona-absent", "persona", "player", fromRequirements(personaAbsent), "stories"),
  story("persona-unselected", "persona", "player", (snapshot) => {
    const finding = fromRequirements(personaUnselected)(snapshot);
    return finding && snapshot.playerSetup?.beforeFirstMessage ? { ...finding, action: { kind: "open-player-setup", label: "Open the start page" } } : finding;
  }, "stories"),
  story("memory-slot-taken", "lore", "author", (snapshot) => {
    const displaced = snapshot.requirements?.slotConflict;
    return displaced && snapshot.memory?.wiBook ? {
      consequence: "This chat's story memory is not reaching the model, because the chat lorebook slot holds another book.",
      detail: `Chat lorebook: ${displaced.book}`,
    } : null;
  }, "memory-lore"),
  story("session-expired", "session", "player", (snapshot) => (snapshot.saveHealth && sessionExpired(snapshot.saveHealth) ? {
    consequence: "Nothing this page sends reaches SillyTavern any more, so turns are not saved and the story does not advance.",
    detail: `SillyTavern refused the last save with 403: this page's session token went stale (${snapshot.saveHealth.consecutiveFailures} failed saves in a row). `
      + "Turns since the last saved one are lost on reload. Reload the page.",
    player: SESSION_EXPIRED_PLAYER_TEXT,
    action: { kind: "reload-page", label: "Reload the page" },
  } : null)),
  story("save-unconfirmed", "save", "player", (snapshot) => (snapshot.saveHealth && hasUnsavedChanges(snapshot.saveHealth) && !sessionExpired(snapshot.saveHealth)
    ? { consequence: "Your last turn is not saved on the server yet.", detail: SAVE_PLAYER_TEXT, player: playerSaveNotice(snapshot.saveHealth) }
    : null)),
];

const degrades = (check: Omit<Check, "severity">): Check => ({ ...check, severity: "degrades" });

const JUDGE_GAP_COPY: Record<JudgeCalibrationProblem, string> = {
  unmeasured: "never measured there",
  failed: "measured there and below its floor",
  stale: "measured on an older test set",
  model: "measured on another model",
};

const judgeLabel = (key: JudgeReadinessKey): string => (key === "warden" ? "Continuity warden" : JUDGE_USE_LABELS[key]);

export const IMAGE_TARGET_ID = "so-image-settings";

export const IMAGE_CHECKS: readonly Check[] = [
  degrades({
    id: "images-on-no-service", area: "image", scope: "install", audience: "author", feature: "images",
    detect: (snapshot) => {
      const health = snapshot.imageHealth;
      const wants = Boolean(snapshot.imageStory && (snapshot.imageStory.checkpoints || snapshot.imageStory.scenes));
      if (!health?.enabled || health.automation === "manual" || !wants || health.service !== "absent") return null;
      return {
        consequence: "This story asks for pictures, but nothing can draw them, so it plays without them.",
        detail: health.detail,
        target: { kind: "setting", id: IMAGE_TARGET_ID },
      };
    },
  }),
  degrades({
    id: "image-model-missing", area: "image", scope: "install", audience: "author", feature: "images",
    detect: (snapshot) => {
      const missing = snapshot.imageHealth?.missingModels ?? [];
      return missing.length ? {
        consequence: "A picture type has no model on this ComfyUI that it can use, so those pictures are not drawn.",
        detail: `${missing.join("; ")}. Choose the model under Picture types; a type picks a model by itself only when exactly one installed model fits its recipe family.`,
        target: { kind: "setting", id: IMAGE_TARGET_ID },
      } : null;
    },
  }),
  degrades({
    id: "image-model-retired", area: "image", scope: "install", audience: "author", feature: "images",
    detect: (snapshot) => {
      const retired = snapshot.imageRetired ?? [];
      return retired.length ? {
        consequence: "A picture setting chose a model Story Orchestrator no longer supports, so it now uses the default SDXL model.",
        detail: `Replaced with the default: ${retired.map((entry) => `${entry.where} (${entry.was})`).join(", ")}. FLUX is no longer supported; `
          + "backgrounds use the SDXL wide picture type. Pick another model under Picture types, or dismiss this row.",
        target: { kind: "setting", id: IMAGE_TARGET_ID },
      } : null;
    },
  }),
  degrades({
    id: "image-prompt-profile-missing", area: "image", scope: "install", audience: "author", feature: "images",
    detect: (snapshot) => (snapshot.imageHealth?.promptProfileMissing ? {
      consequence: "The image-prompt model points to a connection profile that no longer exists, so pictures are drawn from a rough template instead of a written scene.",
      detail: "Choose a profile under Images → Image-prompt model, or pick Template prompt to keep the template on purpose.",
      target: { kind: "setting", id: IMAGE_TARGET_ID },
    } : null),
  }),
  degrades({
    id: "story-workflow-missing", area: "image", scope: "story", audience: "player",
    detect: (snapshot) => {
      const health = snapshot.imageHealth?.storyWorkflows;
      const missing = [...health?.missing ?? [], ...(health?.missingNodes ?? []).map((node) => `node ${node}`)];
      const copy = "Some pictures use your own image settings.";
      return missing.length ? { consequence: copy, detail: `Missing: ${missing.join(", ")}.`, player: copy } : null;
    },
  }),
];

export const INFO_SETUP_CHECKS: readonly Check[] = [
  {
    id: "lore-budget-uncapped", area: "lore", scope: "story", audience: "player", severity: "info", feature: "lore-budget-evidence",
    detect: (snapshot) => {
      const found = uncappedFinding(snapshot.loreBudget);
      return found ? {
        consequence: "SillyTavern's lore budget has no token cap, so this story's lorebooks can fill the prompt and push older chat history out once a chat grows long.",
        detail: `The story's own lorebooks hold about ${found.tokens} tokens and World Info "Budget Cap" is 0 (no cap). `
          + "In SillyTavern's World Info settings, set Budget Cap (for example 2000). Nothing is changed for you.",
        player: "Long chats may forget older messages sooner: a lore budget cap in SillyTavern's World Info settings fixes it.",
      } : null;
    },
  },
  {
    id: "voice-examples-pushed-out", area: "characters", scope: "chat", audience: "author", severity: "info", feature: "character-delivery",
    detect: (snapshot) => {
      const members = snapshot.exampleDrops ?? [];
      return members.length ? {
        consequence: "A character's example dialogue no longer reaches the prompt, so their voice can drift toward the narrator's in a long chat.",
        detail: `The last prompt for ${members.join(", ")} left out all of the card's example dialogue: the chat history filled the context first. `
          + "In SillyTavern's User Settings, Example Messages Behavior \"Always include examples\" keeps them, or move 3 to 5 lines into the story's delivery sheet. Nothing is changed for you.",
      } : null;
    },
  },
  {
    id: "lore-weighted-groups", area: "lore", scope: "story", audience: "author", severity: "info", feature: "seeded-lore-chance",
    detect: (snapshot) => {
      const groups = snapshot.loreWeightedGroups ?? [];
      return groups.length ? {
        consequence: "An inclusion group in a story lorebook picks its entry at random on every generation, so a swipe can get different lore.",
        detail: `Groups with no priority entry: ${groups.join(", ")}. Give one entry Prioritize to make the pick fixed.`,
        target: { kind: "setting", id: "so-wi-seeded-chance" },
      } : null;
    },
  },
  {
    id: "look-sprites-missing", area: "image", scope: "story", audience: "author", severity: "info", feature: "sprite-builder",
    detect: (snapshot) => {
      const issues = snapshot.spriteLookIssues ?? [];
      return issues.length ? {
        consequence: "A character's changed appearance has no matching sprites, so the stage keeps an older look.",
        detail: issues.map((issue) => `${issue.name}: ${issue.reason}`).join(" · "),
        target: { kind: "setting", id: "so-sprite-on-demand" },
      } : null;
    },
  },
  {
    id: "sprite-qwen-route-missing", area: "image", scope: "install", audience: "author", severity: "info", feature: "sprite-builder",
    detect: (snapshot) => {
      const recipe = snapshot.spriteRecipe;
      return recipe?.status === "missing" && recipe.waiting.length ? {
        consequence: "Characters with an accepted base but no Qwen route of their own get no on-demand looks, posed bodies or cast scenes; the stage keeps their prepared look.",
        detail: `${recipe.problem ?? "No install-wide Qwen edit route."} Waiting: ${recipe.waiting.join(", ")}.`,
        target: { kind: "setting", id: "so-sprite-on-demand" },
      } : null;
    },
  },
  {
    id: "gpu-broker-no-text-model", area: "image", scope: "install", audience: "author", severity: "info", feature: "images",
    detect: (snapshot) => (snapshot.imageHealth?.broker === "none" ? {
      consequence: "The GPU broker is installed but shares no text model, so image renders never pause a local model.",
      detail: "Adapter: none; images pass through.",
    } : null),
  },
  {
    id: "gpu-broker-absent", area: "image", scope: "install", audience: "author", severity: "info", feature: "images",
    detect: (snapshot) => {
      const health = snapshot.imageHealth;
      return health?.enabled && health.localText && health.broker === null ? {
        consequence: "Pictures and the local text model share one GPU with nothing taking turns between them, so a render can stall replies or fail for lack of memory.",
        detail: "The GPU broker plugin (story-orchestrator-gpu) did not answer, and replies come from a model on this machine. Install it with npm run plugins:install "
          + "and restart SillyTavern; if the image service runs on another machine, dismiss this row.",
        target: { kind: "setting", id: IMAGE_TARGET_ID },
      } : null;
    },
  },
];

const megabytes = (chars: number) => `${(chars / (1024 * 1024)).toFixed(1)} MB`;

export const DEGRADING_SETUP_CHECKS: readonly Check[] = [
  {
    id: "lore-budget-starved", area: "lore", scope: "story", audience: "author", severity: "degrades", feature: "lore-budget-evidence",
    detect: (snapshot) => {
      const view = snapshot.loreBudget;
      if (!view?.starved.length) return null;
      const names = view.starved.slice(0, 4).map((row) => `${row.comment || `${row.book} ${row.uid}`} (${row.count} of ${view.scans})`);
      return {
        consequence: "SillyTavern's lore budget ran out before entries this story needs, so replies went without them.",
        detail: `Cut by the budget: ${names.join(", ")}.${view.consumer ? ` Most of the budget went to "${view.consumer}".` : ""} Raise the World Info budget or trim that book.`,
        target: { kind: "setting", id: "so-wi-budget-evidence" },
      };
    },
  },
  degrades({
    id: "library-lost-to-tab", area: "save", scope: "install", audience: "player", engineFree: true, feature: "stories",
    detect: (snapshot) => {
      const lost = snapshot.libraryLost;
      if (!anyLost(lost)) return null;
      return {
        consequence: "Another SillyTavern tab saved older settings over this install, so a story or wizard session saved here is gone from the library or holds an older version.",
        detail: [
          ...(lost.stories.length ? [`Missing from the library: ${lost.stories.join(", ")}.`] : []),
          ...(lost.sessions.length ? [`Missing wizard sessions: ${lost.sessions.length}.`] : []),
          ...(lost.changed.length ? [`Older than its last save: ${lost.changed.join(", ")}.`] : []),
          "SillyTavern copies its settings at each server start into the user's backups folder (settings_<user>_<time>.json); "
            + "a lost story can be copied back from there or imported again. Keep one SillyTavern tab open while you edit stories.",
        ].join(" "),
        player: "A story or story setup saved in another SillyTavern tab was overwritten by an older tab. Import it again, and keep one SillyTavern tab open.",
        action: { kind: "acknowledge-library-lost", stories: [...lost.stories], sessions: [...lost.sessions], changed: [...lost.changed], label: PLAYER_COPY.libraryLostAcknowledge },
      };
    },
  }),
  degrades({
    id: "state-size-large", area: "save", scope: "install", audience: "player", engineFree: true, feature: "stories",
    detect: (snapshot) => {
      const over = overLimit(snapshot.stateSize);
      const size = snapshot.stateSize;
      if (!size || !over.length) return null;
      return {
        consequence: "Story Orchestrator's saved data has grown large, so every save sends more and saving can become slow or fail.",
        detail: [
          ...(over.includes("blob") ? [`This chat keeps ${megabytes(size.blobChars)} of story state (limit ${megabytes(STATE_SIZE_LIMITS.blobChars)}), `
            + "sent again with every chat save. Start a long story again in a new chat, or restart it here."] : []),
          ...(over.includes("library") ? [`The story library and wizard sessions hold ${megabytes(size.libraryChars)} (limit ${megabytes(STATE_SIZE_LIMITS.libraryChars)}), `
            + "sent with every settings save. Remove stories you no longer play from the Library."] : []),
        ].join(" "),
        player: "Story Orchestrator's saved data has grown large, so saving may get slow. Remove stories you no longer play from the Library, or start a long story in a new chat.",
      };
    },
  }),
  degrades({
    id: "chapter-unsummarized", area: "chapter", scope: "story", audience: "author", feature: "chapters",
    detect: (snapshot) => {
      const degraded = (snapshot.memory?.chapters ?? []).find((record) => record.status === "degraded");
      return degraded ? { consequence: `Chapter "${degraded.playerTitle}" was sealed without a written summary.`, detail: "Re-seal it from the Chapters panel." } : null;
    },
  }),
  degrades({
    id: "wi-gating-drift", area: "lore", scope: "install", audience: "author", feature: "lorebook-switching",
    detect: (snapshot) => {
      const status = snapshot.wiGating;
      if (status?.mode !== "scan" || (!status.drift.length && !status.missingKey.length)) return null;
      return {
        consequence: "A story lorebook entry was switched on outside the story; it will show in chats without the story.",
        detail: [
          ...(status.drift.length ? [`Switched on outside the story: ${entryCounts(status.drift)}`] : []),
          ...(status.missingKey.length ? [`Cannot be switched off for this chat: ${entryCounts(status.missingKey)}`] : []),
        ].join(" · "),
        target: { kind: "setting", id: WI_GATING_TARGET_ID },
      };
    },
  }),
  degrades({
    id: "story-lore-global", area: "lore", scope: "install", audience: "author", feature: "story-lorebooks",
    detect: (snapshot) => {
      const books = snapshot.globalStoryLore ?? [];
      return books.length ? {
        consequence: "Story lorebooks are switched on for every chat, so their entries reach chats that play other stories.",
        detail: `Selected for every chat: ${books.join(", ")}`,
        target: { kind: "setting", id: STORY_LORE_TARGET_ID },
      } : null;
    },
  }),
  degrades({
    id: "orphaned-lorebooks", area: "lore", scope: "install", audience: "author", feature: "memory-lore",
    detect: (snapshot) => {
      const orphans = snapshot.orphanedLorebooks ?? [];
      return orphans.length ? {
        consequence: "A deleted chat left its story memory behind in a lorebook.",
        detail: orphans.map((orphan) => `${orphan.label ? `${orphan.label[0].toUpperCase()}${orphan.label.slice(1)}` : "A deleted chat"}: ${orphan.detail}. Lorebook: ${orphan.name}`).join("; "),
      } : null;
    },
  }),
  degrades({
    id: "judge-route-uncalibrated", area: "judge", scope: "install", audience: "author", feature: "judge",
    detect: (snapshot) => {
      const gaps = snapshot.judgeRouteGaps ?? [];
      if (!gaps.length) return null;
      const rows = gaps.map((gap) => `${judgeLabel(gap.key)} on ${JUDGE_PROVIDERS[gap.provider].label} (${JUDGE_GAP_COPY[gap.problem]})`);
      return {
        consequence: `${them(gaps.map((gap) => gap.key), "A judge use is", "Some judge uses are")} routed to a provider not calibrated for ${them(gaps.map((gap) => gap.key), "it", "them")}, `
          + "so every call is refused and the story takes its usual path without the judge.",
        detail: `${rows.join("; ")}. Route ${them(rows, "it", "them")} back to ${JUDGE_PROVIDERS[DEFAULT_JUDGE_PROVIDER].label} under Judge, or measure that provider first.`,
        target: { kind: "setting", id: judgeProviderControlId(ridesWardenRoute(gaps[0].key) ? "warden" : gaps[0].key) },
      };
    },
  }),
  JUDGE_UNAVAILABLE_CHECK,
  degrades({
    id: "styles-missing", area: "display", scope: "install", audience: "player", feature: "capabilities",
    detect: (snapshot) => (snapshot.stylesMissing ? {
      consequence: "Story Orchestrator's panels show without their layout, so some controls can be hard to read or reach.",
      detail: "The extension's stylesheet did not load when the page started (the browser console names the error). Reload the page; "
        + "if it keeps happening, the extension's files on the server are incomplete, so reinstall or update it.",
      player: "Story Orchestrator's panels did not load their layout. Reload the page to fix it.",
    } : null),
  }),
];
