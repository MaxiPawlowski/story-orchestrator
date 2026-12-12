import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEBUG_DIR, PROJECT_ROOT } from './lib/connection.mts';
import { evaluateInST } from './lib/evaluate.mts';
import { writeJSON } from './lib/output.mts';
import { replayTargetFromEnv, sessionStats } from './lib/replayClient.mts';
import { runCli, hasHelpFlag, stripCommonArgs } from './lib/cli.mts';
import { beginSandboxSession, closeUnpinnedDrawers, deleteSandboxChats, openGroup, openMostRecentGroupChat, waitForSettledChat } from './st-navigation.mts';

type SandboxGuard = Awaited<ReturnType<typeof beginSandboxSession>>['guard'];
import { executeSlashCommand } from './st-actions.mts';
import { journeyStoryRefs, splitJourneyLorebooks, storyListedBooks } from './lib/journeyLore.mts';
import { deleteSandboxMirrorBooks, recordSandboxStory, releaseBlockedRoutes, runSteps } from './so-scenario.mts';
import { NO_STOP_FLAG } from './lib/stopRule.mts';
import { journeyS5, retriesAsPlumbing, stoppedRow, type JourneyStop } from './lib/journeyStop.mts';
import { validateFixture } from './lib/scenarioSchema.mts';
import { readExtractionSettings, restoreExtractionSettings } from './lib/extractionSettings.mts';
import { closeStartDialog, fixtureDrivesBriefing, readBriefingSetting, readDisplaySetting, restoreBriefing, restorePlayerSetup, suppressBriefing, suppressPlayerSetup } from './lib/briefingHarness.mts';
import { computeTallies, firstAttemptOf, gateFailures, readScoredHumanIds, reconcileExpected, renderTallies } from './lib/journeyTallies.mts';
import { selectMemoryProfile } from './so-ui.mts';
import { readSessionJournal } from './so-journal.mts';
import { removeMarkedAssets, snapshotAssets } from './so-assets.mts';
import { wipeChatMeta } from './so-library.mts';
import { saveSettingsNow } from './lib/settingsSave.mts';
import { captureLibrary, restoreLibrary } from './lib/librarySnapshot.mts';
import { archiveJourneyRecord, fixtureSha256, unselectedDependencies } from './lib/journeyArchive.mts';
import { trackJudgeRequests } from './lib/judgeSettle.mts';
import { applyExtSetting, restoreExtSettings } from './lib/interopVerbs.mts';
import { cleanupBranchChats, settleReapPrompts, withoutBranchChats } from './lib/identityVerbs.mts';
import { BLOCKING_DIALOGS, emptySnapshotRefusal, mergeRestore, shouldRecoverConfig, validateJourneyExtraction, withDisplayBefore, type DeclaredExtraction, type DisplayBefore, type LibraryCapture } from './lib/configRestore.mts';
import { applyJudgeMode, modeFromSetup, parseJudgeMode, restoreJudgeConfig, wardenNotes, wardenTally, type JudgeMode } from './lib/judgeHarness.mts';
import { applyWiGating, parseWiGating, restoreWiGating, type WiGatingMode } from './lib/wiGatingHarness.mts';
import { assertRuntimeOnPage } from './lib/servedBundle.mts';
import { quiesceBeforeSwitch, type QuiesceOptions } from './lib/generationQuiesce.mts';
import { dumpEngineHistory } from './lib/engineHistoryDump.mts';
import { currentPageCapture } from './lib/pageCapture.mts';
import { classOf, deselectedDetail, MODEL_FLAG, modelSelection, noModelFilter, parseModelFilter, partialLine, type ModelClass } from './lib/modelClass.mts';
import { notRunnableLine, remoteAuthoringProblems } from './lib/scenarioRequires.mts';
import { readRequiresFacts } from './lib/scenarioRequiresHost.mts';

const REPLAY_TARGET = replayTargetFromEnv();
const JOURNEY_DIR = resolve(PROJECT_ROOT, 'test/journeys');
const CONFIG_SNAPSHOT = resolve(DEBUG_DIR, 'so-journey-config-snapshot.json');
const ASSET_BASELINE = resolve(DEBUG_DIR, 'so-journey-asset-baseline.json');
const EXTENSION_KEY = 'story-orchestrator';

const USAGE = `Usage: node scripts/debug/so-journey.mts <command> [args]

Commands:
  --list                       List the journey catalog (id, title, status, check counts)
  run <id|file> [options]      Run one journey end to end
  restore-config [--file p]    Re-apply the global-settings snapshot left by a dead run
  archive <record.json> <dir>  Copy a run's record + matrix into test/journeys/records/<dir>; refuses a partial (--only) or runner-errored record

run options:
  --strict        treat "blocked" as failure (acceptance mode; baseline runs without it)
  --keep          skip cleanup (leave the sandbox chat and imported stories in place)
  --only <ids>    comma-separated check ids to run; the rest report "skipped"
  --model <classes>  v2.9 plan 11 B4: run only checks whose declared model class (judged | any | none) is listed,
                  plus the checks they declare in dependsOn; the rest report "skipped" (deselected, not counted
                  by --strict). With --only, the class filter narrows that list. The record is partial
  --no-config     never touch global extension settings, whatever the journey's setup says
  --group <id>    pin the group for this run, overriding the journey's setup.group
  --require-human-record <file>  fail when a human check has no scored row in that file
  --judge-uses <a,b|off>  judge-on journey mode (v2.4 plan 07): the master switch plus exactly these uses
                  ("warden" = the continuity warden's stagecraft switch); "off" is the judge-off control
                  arm. Overrides setup.judge; captured before, restored at cleanup; the record keeps the
                  meter, the warden's notes and every reply for so-judge rescore / so-lore-probe diff
  --warden-mode auto|review  the warden's accept mode in the on arm (default: the install's)
  --wi-gating scan|file  lorebook gating mode for the run (v2.5 plan 01 G3/G4). scan goes through the
                  product's confirm, which normalises the install's story lorebooks: LANES ONLY. The
                  mode is captured before and put back at cleanup; normalised books stay normalised
  --no-stop       v2.9 plan 11 S5 off: a check that fails on a harness defect (closed page, refused connection, stale CSRF
                  or bundle) is not retried and the journey runs on. By default it is retried once; failing the same way again
                  stops the journey (the check blocked, the rest not-runnable, runnerError set, record.stopped {stopped, at, counts})

Check outcomes: pass | fail | blocked | not-runnable | skipped.

Three gates are counted and reported separately: automated, human and cleanup. Exit code 1
when an automated check fails, when cleanup failed or leaked (always, not only under --strict),
when the runner itself errored, or — with --strict — when anything is blocked, not-runnable or
skipped. --only marks the record "partial", so a subset run cannot stand for a gate.`;

const OUTCOME_ICON = { pass: 'PASS', fail: 'FAIL', blocked: 'BLOCKED', 'not-runnable': 'N/A', skipped: 'SKIP' };

function argValue(args, name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

async function readJSON(path) {
  return JSON.parse(await readFile(path, 'utf-8'));
}

export async function listJourneys() {
  const files = (await readdir(JOURNEY_DIR)).filter((file) => file.endsWith('.journey.json')).sort();
  const journeys = [];
  for (const file of files) {
    const journey = await readJSON(resolve(JOURNEY_DIR, file));
    journeys.push({
      id: journey.id,
      title: journey.title,
      status: journey.status ?? 'active',
      file: `test/journeys/${file}`,
      objective: journey.objective ?? '',
      auto: (journey.checks ?? []).filter((check) => check.mode !== 'human').length,
      human: (journey.checks ?? []).filter((check) => check.mode === 'human').length,
    });
  }
  return journeys;
}

// A journey's checks carry the same steps a scenario does, so they get the same closed-vocabulary
// check before the run starts (v2.3 plan 01 §C). A typo'd `expect` key inside a journey check was
// exactly as silent as one inside a scenario.
function assertValidJourney(journey, path) {
  const problems = [...validateFixture(journey, basename(String(path))), ...validateJourneyExtraction(journey?.setup)];
  if (problems.length) throw new Error(`This journey would not test what it says:\n  - ${problems.join('\n  - ')}`);
  return journey;
}

async function resolveJourney(idOrFile) {
  if (idOrFile.endsWith('.json')) {
    const path = resolve(PROJECT_ROOT, idOrFile);
    return { path, journey: assertValidJourney(await readJSON(path), path) };
  }
  const files = (await readdir(JOURNEY_DIR)).filter((file) => file.endsWith('.journey.json'));
  for (const file of files) {
    const path = resolve(JOURNEY_DIR, file);
    const journey = await readJSON(path);
    if (String(journey.id).toLowerCase() === idOrFile.toLowerCase() || basename(file, '.journey.json') === idOrFile) {
      return { path, journey: assertValidJourney(journey, path) };
    }
  }
  throw new Error(`Journey "${idOrFile}" not found in test/journeys/.`);
}

// Surgical and crash-safe: only extensionSettings["story-orchestrator"] is ever read or written.
// Connection Manager profiles and every other extension's settings are never touched.
async function snapshotGlobalConfig(page) {
  const data = await evaluateInST(page, (key) => {
    const ctx = SillyTavern.getContext();
    const root = ctx.extensionSettings?.[key] ?? null;
    return { trusted: Boolean(ctx.extensionSettings) && typeof ctx.extensionSettings === 'object', present: root !== null && root !== undefined, value: root ? JSON.parse(JSON.stringify(root)) : null };
  }, EXTENSION_KEY);
  await mkdir(DEBUG_DIR, { recursive: true });
  await writeFile(CONFIG_SNAPSHOT, JSON.stringify({ takenAt: new Date().toISOString(), key: EXTENSION_KEY, ...data }, null, 2), 'utf-8');
  console.log(`Global config snapshot: ${CONFIG_SNAPSHOT}`);
  return data;
}

// The story library (`stories`) and the wizard's sessions live in this same root and are shared with
// every other session, so a restore keeps whatever another session added after the snapshot (S12,
// `mergeRestore`). Replacing the root wholesale cost a peer a story record on 2026-09-20.
async function writeGlobalConfig(page, value) {
  const live = await evaluateInST(page, (key) => {
    const root = SillyTavern.getContext().extensionSettings?.[key];
    return root ? JSON.parse(JSON.stringify(root)) : null;
  }, EXTENSION_KEY);
  const { next, preservedStories, preservedSessions } = mergeRestore(value, live);
  const written = await evaluateInST(page, async ({ key, next }) => {
    const ctx = SillyTavern.getContext();
    if (next === null) delete ctx.extensionSettings[key];
    else ctx.extensionSettings[key] = next;
    return { key, cleared: next === null, keys: next ? Object.keys(next) : [] };
  }, { key: EXTENSION_KEY, next });
  const saved = await saveSettingsNow(page);
  return { ...written, saved, preservedStories, preservedSessions };
}

async function rewriteSnapshotDisplay(before: DisplayBefore) {
  const snapshot = await readJSON(CONFIG_SNAPSHOT).catch(() => null);
  if (snapshot) await writeFile(CONFIG_SNAPSHOT, JSON.stringify(withDisplayBefore(snapshot, before), null, 2), 'utf-8');
}

export async function restoreGlobalConfig(page, file = CONFIG_SNAPSHOT) {
  const snapshot = await readJSON(file);
  const live = await evaluateInST(page, (key) => Object.keys(SillyTavern.getContext().extensionSettings?.[key] ?? {}), EXTENSION_KEY);
  const refusal = emptySnapshotRefusal(snapshot, live);
  if (refusal) {
    console.log(`Refusing to restore an empty config over a populated one (live keys: ${live.join(', ')}): ${refusal} (snapshot ${file}).`);
    return { key: EXTENSION_KEY, skipped: 'untrusted empty snapshot over populated config', liveKeys: live };
  }
  const result = await writeGlobalConfig(page, snapshot.present ? snapshot.value : null);
  await writeFile(file, JSON.stringify({ ...snapshot, restoredAt: new Date().toISOString() }, null, 2), 'utf-8');
  console.log(`Restored global config from ${file}: ${JSON.stringify(result)}`);
  return result;
}

// S7: a run that died between clearing the config and restoring it left an UNRESTORED snapshot on
// disk and a root that reads cleared. The next setup puts the snapshot back before taking its own,
// which would otherwise capture the emptiness and restore it forever.
async function recoverCrashedConfig(page) {
  const snapshot = await readJSON(CONFIG_SNAPSHOT).catch(() => null);
  if (!snapshot) return null;
  const liveKeys = await evaluateInST(page, (key) => Object.keys(SillyTavern.getContext().extensionSettings?.[key] ?? {}), EXTENSION_KEY);
  if (!shouldRecoverConfig(liveKeys, snapshot)) return null;
  const result = await restoreGlobalConfig(page, CONFIG_SNAPSHOT);
  const recovered = { from: CONFIG_SNAPSHOT, takenAt: snapshot.takenAt ?? null, liveKeysBefore: liveKeys, result };
  console.log(`RECOVERED a crashed run's cleared config from ${CONFIG_SNAPSHOT} (taken ${snapshot.takenAt}); the live root held only [${liveKeys.join(', ')}].`);
  return recovered;
}

// Capabilities answer "does this build have the feature at all?" and are probed lazily, right
// before the first check that needs one: a check earlier in the journey may be what puts the
// surface on screen. Missing capability => blocked, never a fake failure. A probe may be async
// (a fetch), because a probe that reads a global set by an earlier check goes false the moment a
// check reloads the page — which silently blocked five J11 checks (2026-09-19).
function capabilityProbe(page, capabilities) {
  const cache = {};
  return {
    cache,
    async has(id) {
      if (id in cache) return cache[id];
      const expression = (capabilities ?? {})[id];
      cache[id] = expression === undefined ? false : await evaluateInST(page, async (code) => {
        try {
          const value = new Function(`return (${code});`)();
          return Boolean(value && typeof value.then === 'function' ? await value : value);
        } catch {
          return false;
        }
      }, expression);
      return cache[id];
    },
  };
}

async function journeyListedBooks(page, journey) {
  const refs = journeyStoryRefs(journey);
  const files = await Promise.all(refs.files.map((file) => readJSON(resolve(JOURNEY_DIR, file)).catch(() => null)));
  const library = refs.selected.length ? await evaluateInST(page, (ids: string[]) => {
    const records = (globalThis as any).SillyTavern.getContext().extensionSettings?.['story-orchestrator']?.stories ?? [];
    return records.filter((record: any) => ids.includes(record?.id)).map((record: any) => record.raw ?? null);
  }, refs.selected) : [];
  return storyListedBooks([...files, ...refs.inline, ...library]);
}

async function activateLorebooks(page, names: string[], journey = null) {
  const split = splitJourneyLorebooks(names, journey ? await journeyListedBooks(page, journey) : []);
  const all = [...split.global, ...split.storyScoped];
  const wanted = split.global;
  if (!all.length) return { activated: [], alreadyActive: [], missing: [], storyScoped: [] };
  // Refresh the server's list first: an empty or stale `world_names` right after a chat change is
  // "unknown", not "the book does not exist", and skipping on it silently produced a J1.5 failure
  // that looked like a product regression (2026-09-20).
  const state = await evaluateInST(page, async ({ wanted, all }) => {
    const mod = await import(/* webpackIgnore: true */ '/scripts/world-info.js' as string) as {
      selected_world_info?: string[];
      updateWorldInfoList?: () => Promise<void>;
      world_names?: string[];
    };
    await mod.updateWorldInfoList?.();
    const known: string[] = mod.world_names ?? (SillyTavern.getContext().getWorldInfoNames?.() ?? []) as string[];
    const selected: string[] = mod.selected_world_info ?? [];
    return {
      known: known.length,
      alreadyActive: wanted.filter((name: string) => selected.includes(name)),
      missing: known.length ? all.filter((name: string) => !known.includes(name)) : [],
      listUnavailable: known.length === 0,
    };
  }, { wanted, all });
  if (state.listUnavailable) throw new Error('setup.activateLorebooks: ST listed no lorebooks at all, so the install state is unknown — refusing to guess');
  if (state.missing.length) throw new Error(`setup.activateLorebooks: this install has no lorebook named ${state.missing.join(', ')}`);
  const toActivate = wanted.filter((name) => !state.alreadyActive.includes(name));
  for (const name of toActivate) await executeSlashCommand(page, `/world silent=true state=on ${JSON.stringify(name)}`);
  // Verify rather than assume: `/world` is fire-and-forget and a stale save can lose the write.
  const after = await evaluateInST(page, async ({ wanted }) => {
    const mod = await import(/* webpackIgnore: true */ '/scripts/world-info.js' as string) as { selected_world_info?: string[] };
    const selected: string[] = mod.selected_world_info ?? [];
    return { notSelected: wanted.filter((name: string) => !selected.includes(name)) };
  }, { wanted });
  if (after.notSelected.length) throw new Error(`setup.activateLorebooks: ${after.notSelected.join(', ')} did not become active after /world state=on`);
  return { activated: toActivate, alreadyActive: state.alreadyActive, missing: [], storyScoped: split.storyScoped };
}

async function deactivateLorebooks(page, names: string[]) {
  const report: Record<string, unknown> = {};
  for (const name of names ?? []) {
    report[name] = await executeSlashCommand(page, `/world silent=true state=off ${JSON.stringify(name)}`)
      .then(() => ({ deactivated: true }))
      .catch((error) => ({ error: error.message }));
  }
  return report;
}

// Plan 01 §E: the cadence and lag a journey was measured at, applied after the pre-run capture (which
// cleanup restores) and read back, so a run never proceeds on settings it did not ask for.
async function applyDeclaredExtraction(page, declared: DeclaredExtraction) {
  await evaluateInST(page, ({ cadence, stabilityLag }) => {
    globalThis.storyOrchestratorRuntime?.setExtractionSettings({ cadence, stabilityLag });
    return true;
  }, declared);
  const now = await readExtractionSettings(page);
  if (now?.cadence !== declared.cadence || now?.stabilityLag !== declared.stabilityLag) {
    throw new Error(`setup.extraction did not take: declared cadence ${declared.cadence} / lag ${declared.stabilityLag}, the install reads ${JSON.stringify(now)}`);
  }
  console.log(`extraction declared by the journey: cadence ${declared.cadence}, stabilityLag ${declared.stabilityLag}, profile ${declared.profile}`);
  return now;
}

async function configureExtraction(page, setup) {
  const selected = await selectMemoryProfile(page);
  const settings = await evaluateInST(page, () => globalThis.storyOrchestratorRuntime?.getSnapshot()?.extraction?.settings ?? null);
  console.log(`extraction configured via the settings panel: profile="${selected.profile}" ${JSON.stringify(settings)}`);
  return { ...selected, settings };
}

export type SetupApplied = { configSnapshot: unknown; chat: unknown; startDialogs?: unknown; groupDialogs?: unknown; guard?: SandboxGuard | null; extraction?: unknown; extractionBefore?: unknown; briefingBefore?: boolean | null; playerSetupBefore?: boolean | null; extractionDeclared?: unknown; judge?: unknown; judgeMode?: Awaited<ReturnType<typeof applyJudgeMode>>; wiGating?: Awaited<ReturnType<typeof applyWiGating>>; lorebooks?: { activated: string[]; alreadyActive: string[]; missing: string[]; storyScoped: string[] }; dialogs?: unknown; libraryBefore?: LibraryCapture; recoveredConfig?: unknown; extensionSettings?: unknown[]; cleanup?: unknown };

export const emptySetup = (): SetupApplied => ({ configSnapshot: null, chat: null, guard: null });

export async function applySetup(page, setup, { allowConfig, journey = null, group = null, judgeMode = null as JudgeMode | null, wiGating = null as WiGatingMode | null, into = emptySetup() }) {
  const applied: SetupApplied = into;
  // Unconditional, and before anything else can write them (S11).
  applied.extractionBefore = await readExtractionSettings(page);
  applied.briefingBefore = await readBriefingSetting(page);
  applied.playerSetupBefore = await readDisplaySetting(page, 'playerSetup');
  console.log(`extraction before this run: ${JSON.stringify(applied.extractionBefore)}`);
  if (allowConfig) applied.recoveredConfig = await recoverCrashedConfig(page);
  // Captured BEFORE a clear: read after it, a story the install already had read as this run's import,
  // and cleanup deleted it right after the restore had put it back.
  applied.libraryBefore = await captureLibrary(page);
  if (setup.clearGlobalConfig && allowConfig) {
    applied.configSnapshot = await snapshotGlobalConfig(page);
    if (!(applied.configSnapshot as { trusted?: boolean }).trusted) throw new Error('the extension settings could not be read, so a snapshot of them proves nothing; refusing to clear the config');
    await writeGlobalConfig(page, null);
  } else if (setup.snapshotGlobalConfig && allowConfig) {
    applied.configSnapshot = await snapshotGlobalConfig(page);
  }
  applied.extractionDeclared = await applyDeclaredExtraction(page, setup.extraction);
  await closeUnpinnedDrawers(page).catch(() => undefined);
  // A modal left open by a previous run blocks every chat control — and, worse, it makes the
  // navigation helpers fail SILENTLY: `open-group` times out and `openGroupById` returns without
  // switching, reporting the old group with no error, so a run proceeds against the wrong group
  // believing it moved (observed twice, 2026-09-20). Clicking through is not safe for every popup,
  // so the ones that mean "something else wrote this chat" are named and refused instead.
  // S10: the list is `BLOCKING_DIALOGS`; anything else is CANCELLED, never OK'd, because an OK is how a
  // host confirm writes. A probe that cannot read the page fails setup rather than reading as "no dialog".
  applied.dialogs = await evaluateInST(page, (blockingList) => {
    const dialogs = Array.from(document.querySelectorAll('dialog[open]'));
    const text = (node: Element) => (node.textContent || '').replace(/\s+/g, ' ').trim();
    const hitFor = (value: string) => blockingList.find((entry) => value.toLowerCase().includes(entry.match.toLowerCase()));
    const blocking = dialogs
      .map((dialog) => ({ dialog, hit: hitFor(text(dialog)) }))
      .filter((entry) => entry.hit);
    if (blocking.length) {
      return { refused: blocking.map((entry) => ({ why: entry.hit!.why, text: text(entry.dialog).slice(0, 200) })) };
    }
    const dismissed: string[] = [];
    for (const dialog of dialogs) {
      dismissed.push(text(dialog).slice(0, 120));
      const cancel = dialog.querySelector('.popup-button-cancel, .popup-button-close') as HTMLElement | null;
      if (cancel) cancel.click();
      else (dialog as HTMLDialogElement).close();
    }
    return { dismissed: dismissed.length, texts: dismissed };
  }, BLOCKING_DIALOGS).catch((error) => { throw new Error(`setup could not read the page's open dialogs, so it cannot tell whether one blocks the run: ${error.message}`); });
  const refused = (applied.dialogs as { refused?: Array<{ why: string; text: string }> } | undefined)?.refused;
  if (refused?.length) {
    throw new Error(`a blocking dialog is open and setup will not click through it — ${refused.map((entry) => `${entry.why} [${entry.text}]`).join(' | ')}`);
  }
  const active = await evaluateInST(page, () => ({ groupId: SillyTavern.getContext().groupId ?? null }));
  // --group pins the group from the command line, the way so-scenario --sandbox --group does:
  // on a shared install the journey file's own default may not be the group this run should touch.
  const targetGroup = group ?? setup.group;
  if (targetGroup && targetGroup !== 'recent') await openGroup(page, targetGroup);
  // A group chat already open is the group we want; going via the welcome screen only risks
  // getting stuck there when a previous run died mid-journey.
  else if (!active?.groupId) await openMostRecentGroupChat(page);
  if (!fixtureDrivesBriefing(JSON.stringify(journey ?? {}))) applied.groupDialogs = await closeStartDialog(page, 'after the group opened', { settleMs: 0 });
  // The judgment model is install-wide, so a journey that asserts "off by default" has to put it
  // back to the shipped defaults first — otherwise an earlier session's opt-in leaks into the run.
  if (setup.resetJudge) {
    applied.judge = await evaluateInST(page, () => {
      const root = SillyTavern.getContext().extensionSettings['story-orchestrator'];
      const judge = globalThis.storyOrchestratorRuntime?.getGlobalSettings?.()?.judge ?? root?.settings?.judge;
      if (!root || !judge) return null;
      const uses = Object.fromEntries(Object.keys(judge.uses ?? {}).map((key) => [key, false]));
      (root.settings ??= {}).judge = { ...judge, enabled: false, timeoutMs: 1500, uses, expansion: { variants: 1, temperature: 0.7, pick: 'code' } };
      globalThis.storyOrchestratorJudge?.invalidateStatus?.();
      return { enabled: false, uses: Object.keys(uses).length };
    }).catch(() => null);
    if (applied.judge) await saveSettingsNow(page);
  }
  // v2.4 plan 07 (X12): the judge-on journey mode. Install-wide, so captured first and put back at
  // cleanup; `--judge-uses off` is the judge-off control arm of the same scripted turns.
  if (judgeMode && allowConfig) applied.judgeMode = await applyJudgeMode(page, judgeMode);
  else if (judgeMode) throw new Error('--judge-uses writes install-wide settings, which --no-config forbids');
  // v2.5 plan 01 G3/G4: the lorebook gating mode, switched the author's way (the confirm). Install-wide.
  if (wiGating && allowConfig) applied.wiGating = await applyWiGating(page, wiGating);
  else if (wiGating) throw new Error('--wi-gating writes install-wide settings and lorebooks, which --no-config forbids');
  if (setup.newChat !== false) {
    // A chat deleted by the previous run can leave ST mid-transition; one retry settles it.
    const session = await beginSandboxSession(page).catch(async (error) => {
      console.log(`new chat retry after: ${error.message}`);
      await waitForSettledChat(page);
      await openMostRecentGroupChat(page);
      return beginSandboxSession(page);
    });
    applied.chat = { before: session.before, after: session.after };
    applied.guard = session.guard;
    if (setup.resetChatState !== false) await wipeChatMeta(page, null).catch(() => undefined);
    await evaluateInST(page, async () => {
      for (const key of Object.keys(globalThis).filter((name) => name.startsWith('storyOrchestratorDebug'))) delete globalThis[key];
      await globalThis.storyOrchestratorRuntime?.loadSelectedFromChat?.();
      return true;
    });
  }
  if (!fixtureDrivesBriefing(JSON.stringify(journey ?? {}))) applied.startDialogs = await closeStartDialog(page, 'after the chat opened');
  if (setup.configureExtraction) applied.extraction = await configureExtraction(page, setup);
  if (Array.isArray(setup.activateLorebooks)) applied.lorebooks = await activateLorebooks(page, setup.activateLorebooks, journey);
  if (Array.isArray(setup.extensionSettings)) {
    applied.extensionSettings = [];
    for (const spec of setup.extensionSettings) applied.extensionSettings.push(await applyExtSetting(page, spec));
  }
  return applied;
}

export async function runCleanup(page, journey, { importedHashes, libraryBefore, configSnapshot, guard, keep, allowConfig, assetBaseline, activatedLorebooks, extractionBefore = null, briefingBefore = null as boolean | null, playerSetupBefore = null as boolean | null, judgeMode = null as Awaited<ReturnType<typeof applyJudgeMode>> | null, wiGating = null as Awaited<ReturnType<typeof applyWiGating>> | null, judgeRequests = null as ReturnType<typeof trackJudgeRequests> | null, quiesce = {} as QuiesceOptions, historyDir = DEBUG_DIR }) {
  const cleanup = journey.cleanup ?? {};
  const report: Record<string, unknown> = {};
  const generation = await quiesceBeforeSwitch(page, quiesce);
  report.generation = generation;
  if (guard) report.engineHistory = await dumpEngineHistory(page, guard, { dir: historyDir, label: journey.id, playedStory: importedHashes.length > 0 });
  if (judgeRequests) report.judgeSettle = await judgeRequests.settle();
  // The judge call ring lives in the chat's own metadata, so it dies with the chat a few lines
  // below. Plan 08's cost and latency report is built from these records, and the green J11 and J8
  // runs were archived without them (2026-09-20). Captured before anything deletes anything.
  report.judgeCalls = await readSessionJournal(page)
    .then((journal) => {
      const events = (journal?.events ?? []).filter((event: { kind?: string }) => event?.kind === 'judge');
      return { count: events.length, events };
    })
    .catch((error) => ({ error: error.message }));
  // v2.4 plan 07 (X12/X23): what the control column compares, read before the chat dies with it —
  // the meter (monotonic), the warden's notes, and each reply with the facts to rescore it against.
  if (judgeMode) {
    report.judgeMode = { mode: judgeMode.mode };
    Object.assign(report, await captureControlColumn(page, judgeMode.mode.label).catch((error) => ({ controlColumn: { unreadable: error.message } })));
  }
  if (keep) return { kept: true, sandboxChatId: guard?.sandboxChatId ?? null, owned: guard?.owned ?? [], judgeCalls: report.judgeCalls, generation, engineHistory: report.engineHistory };
  // A check's `storyOrchestratorDebug*` mock answers the next real pass in this page until a reload
  // (J6 sets four; the run header flagged them as blocking residue, v2.4 plan 09 A2). Setup clears
  // them at start; cleanup clears them at the end too, as so-scenario does.
  report.debugResponses = await evaluateInST(page, () => {
    const keys = Object.keys(globalThis).filter((name) => name.startsWith('storyOrchestratorDebug'));
    for (const key of keys) delete globalThis[key];
    return { cleared: keys };
  }).catch((error) => ({ error: error.message }));
  // Only what setup activated: a book the install already had selected is left exactly as found.
  if (activatedLorebooks?.length) report.lorebooks = await deactivateLorebooks(page, activatedLorebooks);
  // S11: put install-wide extraction settings back to the pre-run capture, always.
  report.extraction = await restoreExtractionSettings(page, extractionBefore).catch((error) => ({ error: error.message }));
  report.extensionSettings = await restoreExtSettings(page).catch((error) => ({ error: error.message }));
  if (judgeMode) report.judgeRestore = await restoreJudgeConfig(page, judgeMode.before).catch((error) => ({ error: error.message }));
  if (wiGating) report.wiGating = { mode: wiGating.mode, applied: wiGating.applied, restore: await restoreWiGating(page, wiGating.before).catch((error) => ({ error: error.message })) };
  // Assets go FIRST: the wizard's created-asset ledger lives in extension settings, and restoring
  // the config snapshot would wipe the very record cleanup uses to catch a renamed asset (plan 06).
  // The baseline scopes that ledger to this run: a real author's wizard sessions and the assets
  // they created are never in scope.
  if (cleanup.removeCreatedAssets) {
    const marker = typeof cleanup.removeCreatedAssets === 'string' ? cleanup.removeCreatedAssets : undefined;
    report.assets = await removeMarkedAssets(page, marker, { baseline: assetBaseline }).catch((error) => ({ error: error.message }));
  }
  if (configSnapshot && allowConfig && cleanup.restoreConfig !== false) {
    report.config = await restoreGlobalConfig(page).catch((error) => ({ error: error.message }));
  }
  report.briefing = await restoreBriefing(page, briefingBefore).catch((error) => ({ error: error.message }));
  report.playerSetup = await restorePlayerSetup(page, playerSetupBefore).catch((error) => ({ error: error.message }));
  if (cleanup.removeImportedStories !== false) {
    report.importedStoryHashes = [...new Set(importedHashes)];
    report.library = await restoreLibrary(page, libraryBefore).catch((error) => ({ error: error.message }));
  }
  if (guard && cleanup.deleteChat !== false && !generation.idle) report.chat = { notDeleted: [...guard.owned], reason: 'a generation was still running, so no chat was switched or deleted' };
  if (guard && cleanup.deleteChat !== false && generation.idle) {
    await recordSandboxStory(page, guard);
    report.chat = await deleteSandboxChats(page, withoutBranchChats(guard)).catch((error) => ({ error: error.message }));
    report.branchChats = await cleanupBranchChats(page, guard).catch((error) => ({ error: error.message, leaked: [...(guard.branchChats ?? [])] }));
    report.mirrorBooks = await deleteSandboxMirrorBooks(page, guard).catch((error) => ({ error: error.message }));
    report.reapPrompts = await settleReapPrompts(page, [...guard.owned, ...(guard.branchChats ?? [])]).catch((error) => ({ error: error.message }));
  }
  // cast_changes mutates the group's disabled_members, which outlives the sandbox chat (see
  // .claude/rules/debug-scripts.md). Restore AFTER deleting the chat: enabling members while the
  // sandbox chat is still open gets undone when ST reloads the group behind the delete, which is how
  // a "clean" J5 run left Ponticius and Luke disabled (plan 04). Verified, not assumed.
  for (const member of cleanup.enableMembers ?? []) {
    report[`member:${member}`] = await executeSlashCommand(page, `/member-enable ${member}`).then(() => ({ enabled: true })).catch((error) => ({ error: error.message }));
  }
  if (cleanup.enableMembers?.length) {
    report.disabledMembers = await evaluateInST(page, () => {
      const ctx = SillyTavern.getContext();
      const group = (ctx.groups ?? []).find((entry) => entry.id === ctx.groupId);
      return group?.disabled_members ?? [];
    }).catch((error) => ({ error: error.message }));
  }
  return report;
}

// The facts are the live facts-tier and pinned memory rows at capture time; the warden also holds
// replies to ledger-bound rows, which the snapshot does not carry. Said in the record, not assumed.
async function captureControlColumn(page, arm: string) {
  const captured = await evaluateInST(page, (label) => {
    const runtime = globalThis.storyOrchestratorRuntime;
    const snapshot = runtime?.getSnapshot?.();
    const chat = SillyTavern.getContext().chat ?? [];
    const player = SillyTavern.getContext().name1 ?? '';
    const houseRules = runtime?.getPlayedStoryRaw?.()?.house_rules ?? [];
    const playerBefore = (index) => { for (let at = index - 1; at >= 0; at -= 1) { const message = chat[at]; if (message?.is_user && !message.is_system && typeof message.mes === 'string') return message.mes; } return undefined; };
    const facts = (snapshot?.memory?.entries ?? [])
      .filter((entry) => (entry.tier === 'facts' || entry.pinned) && !entry.supersededBy && !entry.foldedInto && !entry.contradicted && (!entry.provenance || entry.provenance.validity === 'live'))
      .map((entry) => entry.text);
    const rows = chat
      .map((message, index) => ({ message, index }))
      .filter(({ message }) => !message.is_user && !message.is_system && typeof message.mes === 'string' && message.mes.trim())
      .map(({ message, index }) => ({ id: `m${index}`, arm: label, established: facts, reply: { speaker: message.name ?? '', text: message.mes }, player, ...(playerBefore(index) !== undefined ? { playerMessage: playerBefore(index) } : {}), ...(houseRules.length ? { houseRules } : {}) }));
    return { judgeMeter: snapshot?.judgeMeter ?? null, proposals: snapshot?.stagecraft?.proposals ?? [], rows, boundaries: typeof snapshot?.boundary === 'number' ? snapshot.boundary : null };
  }, arm);
  return {
    judgeMeter: captured.judgeMeter,
    boundaries: captured.boundaries,
    warden: wardenTally(captured.proposals),
    wardenNotes: wardenNotes(captured.proposals),
    rescore: { factsSource: 'live facts-tier and pinned memory rows at cleanup; ledger-bound rows not included; player line = the newest player message before each reply; house rules = the played story at cleanup', rows: captured.rows },
  };
}

function renderMatrix(journey, results) {
  const rows = results.map((row) => `| ${row.id} | ${row.mode} | ${row.findings.join(', ') || '—'} | ${row.outcome} | ${(row.detail ?? '').replace(/\|/g, '/').slice(0, 160)} |`);
  return [
    `### ${journey.id} ${journey.title} — ${journey.objective ?? ''}`,
    '',
    '| Check | Mode | Findings | Outcome | Detail |',
    '|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}

function renderChecklist(results) {
  const human = results.filter((row) => row.mode === 'human');
  if (!human.length) return '';
  return [
    '',
    '--- HUMAN CHECKLIST (score 1-5 + free text; record in the Gate record) ---',
    ...human.map((row) => `[${row.id}] (${row.findings.join(', ') || '—'}) ${row.prompt}${row.anchors ? `\n      anchors: ${row.anchors}` : ''}`),
    '[free] What would make you stop using this?',
    '',
  ].join('\n');
}

export const keptOf = (outcome: { steps?: unknown[] }) => {
  const steps = (outcome.steps ?? []) as Array<{ index: number; key: string; ok: boolean; output?: unknown }>;
  const kept = steps.filter((step) => step.ok && 'output' in step).map(({ index, key, output }) => ({ index, key, output }));
  return kept.length ? { kept } : {};
};

export async function runJourney(page, idOrFile, { strict = false, keep = false, only = null as string[] | null, allowConfig = true, group = null, humanRecordFile = null, judgeMode = null as JudgeMode | null, wiGating = null as WiGatingMode | null, noStop = false, model = null as ModelClass[] | null } = {}) {
  const { journey, path } = await resolveJourney(idOrFile);
  const selection = model ? modelSelection(journey.checks ?? [], model, only) : null;
  const runOnly = selection ? selection.only : only;
  await assertRuntimeOnPage(page);
  const pageMark = currentPageCapture()?.mark() ?? null;
  // A human check is scored in a file, not by the runner. Without --require-human-record the
  // count is still printed, so an acceptance run cannot read as complete with rubric rows open.
  const scoredHumanIds = humanRecordFile
    ? readScoredHumanIds(await readJSON(resolve(PROJECT_ROOT, humanRecordFile)))
    : [];
  const checks = journey.checks ?? [];
  const reserved = (journey.status ?? 'active') === 'reserved';
  const results = [];
  const importedHashes = [];
  const setupApplied: SetupApplied = emptySetup();
  let runnerError = null;
  let stopped: JourneyStop | null = null;
  let releasedRoutes: unknown = null;
  let assetBaseline = null;
  const capabilities = capabilityProbe(page, journey.capabilities);
  const judgeRequests = trackJudgeRequests(page);

  console.log(`\n=== ${journey.id} ${journey.title} ===\n${journey.objective ?? ''}\n`);

  if (reserved) {
    for (const check of checks) results.push({ ...summarize(check), outcome: 'not-runnable', detail: journey.reservedReason ?? 'journey not defined on this build' });
  } else {
    try {
      // Before setup can clear the config: what the install held when the run started is how asset
      // cleanup tells this run's creations from the user's own. Persisted next to the config
      // snapshot, because a cleanup that deletes the wrong thing has to be provable afterwards, not
      // reconstructed from what the record happens to imply (2026-09-20).
      assetBaseline = await snapshotAssets(page);
      await mkdir(DEBUG_DIR, { recursive: true });
      await writeFile(ASSET_BASELINE, JSON.stringify(assetBaseline, null, 2), 'utf-8');
      if (!assetBaseline.trusted) console.log(`Asset baseline UNTRUSTED (${assetBaseline.untrusted.join('; ')}) — cleanup falls back to marker-only scope.`);
      const briefingPre = await suppressBriefing(page);
      const playerSetupPre = await suppressPlayerSetup(page);
      await applySetup(page, journey.setup ?? {}, { allowConfig, journey, group, judgeMode: judgeMode ?? modeFromSetup(journey.setup), wiGating, into: setupApplied });
      if (briefingPre.before !== null) setupApplied.briefingBefore = briefingPre.before;
      if (playerSetupPre.before !== null) setupApplied.playerSetupBefore = playerSetupPre.before;
      if (setupApplied.configSnapshot) await rewriteSnapshotDisplay({ briefing: briefingPre.before, playerSetup: playerSetupPre.before });
      await suppressBriefing(page);
      await suppressPlayerSetup(page);
      // `reconcileExpected` lives in lib/journeyTallies.mts so it is unit-tested without a browser.
      const record = (summary, outcome, detail, extra = {}) => results.push({ ...reconcileExpected(summary, outcome, detail ?? ''), ...extra });
      const noModelGuard = model && noModelFilter(model) ? remoteAuthoringProblems((await readRequiresFacts(page, { lane: 'no-model' }, { probe: false })).remoteAuthoring) : [];
      if (noModelGuard.length) console.log(notRunnableLine(noModelGuard));

      for (const [index, check] of checks.entries()) {
        const summary = summarize(check);
        if (stopped) { results.push(stoppedRow(summary, stopped)); continue; }
        if (selection && check.id in selection.deselected) { results.push({ ...summary, outcome: 'skipped', detail: selection.reasons[check.id] ?? deselectedDetail(classOf(check), selection.filter), deselected: true }); continue; }
        if (runOnly && !runOnly.includes(check.id)) { results.push({ ...summary, outcome: 'skipped', detail: 'not selected by --only' }); continue; }
        if (check.mode === 'human') { results.push({ ...summary, outcome: 'skipped', detail: 'human check — operator scores it' }); continue; }
        if (noModelGuard.length) { record(summary, 'not-runnable', noModelGuard.join('; ')); continue; }
        const unmet = unselectedDependencies(check, runOnly);
        if (unmet.length) {
          record(summary, 'blocked', `depends on ${unmet.join(', ')} (state it leaves), which --only did not select`);
          console.log(`${check.id} BLOCKED (depends on ${unmet.join(', ')})`);
          continue;
        }
        const missing = [];
        for (const id of check.requires ?? []) if (!(await capabilities.has(id))) missing.push(id);
        if (missing.length) {
          record(summary, 'blocked', `missing capability: ${missing.join(', ')}`);
          console.log(`${check.id} BLOCKED (${missing.join(', ')})`);
          continue;
        }
        console.log(`--- ${check.id} ${check.goal ?? ''}`);
        const runCheck = () => runSteps(page, check.steps ?? [], { scenarioDir: JOURNEY_DIR, importedHashes, label: `${check.id} `, assetBaseline, guard: setupApplied.guard ?? null, requireStory: Boolean(runOnly) });
        const first = await runCheck();
        const plumbingRetry = retriesAsPlumbing(first, noStop) ? first.error : null;
        if (plumbingRetry) console.log(`${check.id} harness error, retrying the check once (S5): ${plumbingRetry}`);
        const outcome = plumbingRetry ? await runCheck() : first;
        if (plumbingRetry && retriesAsPlumbing(outcome, noStop)) {
          stopped = journeyS5(check.id, index, checks.length, outcome.error, results);
          record(summary, 'blocked', `${stopped.reason} (not a measurement)`, { plumbingRetry, retries: outcome.retries ?? [] });
          runnerError = `stopped ${stopped.stopped} at ${stopped.at}: ${stopped.reason}`;
          console.error(`Journey stopped: ${runnerError}`);
          continue;
        }
        record(summary, outcome.ok ? 'pass' : 'fail', outcome.error ?? '', { firstAttempt: firstAttemptOf(check.expect, outcome), retries: outcome.retries ?? [], ...(plumbingRetry ? { plumbingRetry } : {}), ...keptOf(outcome) });
        if (setupApplied.guard?.escaped) {
          runnerError = outcome.error;
          console.error(`Journey stopped: ${runnerError}`);
          break;
        }
      }
    } catch (error) {
      runnerError = error instanceof Error ? error.message : String(error);
      console.error(`Runner error: ${runnerError}`);
    } finally {
      // A journey check can block a route (plan 06's blocked-save recovery). Released here for the same
      // reason the scenario runner releases it: a save endpoint left blocked fails every later run's
      // persistence in silence.
      releasedRoutes = await releaseBlockedRoutes(page);
      setupApplied.cleanup = await runCleanup(page, journey, {
        judgeRequests,
        importedHashes,
        libraryBefore: (setupApplied as { libraryBefore?: LibraryCapture }).libraryBefore,
        configSnapshot: setupApplied.configSnapshot,
        guard: setupApplied.guard ?? null,
        keep,
        allowConfig,
        assetBaseline,
        activatedLorebooks: (setupApplied as { lorebooks?: { activated?: string[] } }).lorebooks?.activated ?? [],
        extractionBefore: (setupApplied as { extractionBefore?: unknown }).extractionBefore ?? null,
        briefingBefore: setupApplied.briefingBefore ?? null,
        playerSetupBefore: setupApplied.playerSetupBefore ?? null,
        judgeMode: (setupApplied as { judgeMode?: Awaited<ReturnType<typeof applyJudgeMode>> }).judgeMode ?? null,
        wiGating: (setupApplied as { wiGating?: Awaited<ReturnType<typeof applyWiGating>> }).wiGating ?? null,
      }).catch((error) => ({ error: error.message }));
    }
  }

  const tally = results.reduce((acc, row) => ({ ...acc, [row.outcome]: (acc[row.outcome] ?? 0) + 1 }), {});
  // Three gates, counted apart (v2.3 plan 01 §D). One flat tally hid three different kinds of
  // "not proven": a human row reported `skipped` like a deselected one, a missing capability was
  // only caught by --strict, and cleanup failures were in the record but in nothing that decided
  // the exit code.
  const tallies = computeTallies(results, setupApplied.cleanup ?? null, scoredHumanIds);
  const reasons = gateFailures(tallies, { strict, requireHumanRecord: Boolean(humanRecordFile), runnerError });
  const failed = reasons.length > 0;

  console.log('');
  for (const row of results) console.log(`${(OUTCOME_ICON[row.outcome] ?? row.outcome).padEnd(12)} ${row.id.padEnd(8)} ${row.goal ?? row.prompt ?? ''}${row.detail ? ` — ${row.detail}` : ''}`);
  console.log(`\n${journey.id}\n${renderTallies(tallies)}`);
  if (selection) console.log(`MODEL FILTER: ${MODEL_FLAG} ${selection.filter.join(',')} ran ${selection.selected.length} check(s)${selection.pulled.length ? ` plus dependencies ${selection.pulled.join(', ')}` : ''}; ${Object.keys(selection.deselected).length} deselected.`);
  if (runOnly) console.log(partialLine(only, selection?.filter ?? null));
  for (const reason of reasons) console.log(`NOT GREEN: ${reason}`);
  console.log(renderChecklist(results));

  const record = {
    id: journey.id,
    title: journey.title,
    file: path,
    fileSha256: fixtureSha256(await readFile(path)),
    ranAt: new Date().toISOString(),
    strict,
    // A subset run is marked in the record itself, so an archived matrix cannot be mistaken for a
    // full one later (T4: `--only` exited green over a handful of checks).
    partial: Boolean(runOnly),
    only: only ?? null,
    model: selection ? { filter: selection.filter, selected: selection.selected, pulled: selection.pulled, deselected: selection.deselected, reasons: selection.reasons } : null,
    tally,
    tallies,
    notGreen: reasons,
    humanRecord: humanRecordFile ?? null,
    runnerError,
    stopped,
    noStop,
    releasedRoutes,
    capabilities: capabilities.cache,
    results,
    engineHistory: engineHistoryOfCleanup(setupApplied.cleanup),
    cleanup: setupApplied.cleanup ?? null,
    page: pageMark === null ? null : currentPageCapture()?.summary(pageMark) ?? null,
    replay: REPLAY_TARGET ? await sessionStats(REPLAY_TARGET) : null,
  };
  await mkdir(DEBUG_DIR, { recursive: true });
  await writeFile(resolve(DEBUG_DIR, `journey-${journey.id}.md`), `${renderMatrix(journey, results)}${renderChecklist(results)}`, 'utf-8');
  await writeJSON(record, `journey-${journey.id}`);
  console.log(`Matrix: ${resolve(DEBUG_DIR, `journey-${journey.id}.md`)}`);
  judgeRequests.dispose();
  return { ok: !failed, record };
}

export function engineHistoryOfCleanup(cleanup: unknown): { file?: string; chats?: number; stories?: number; error?: string } | null {
  const report = cleanup && typeof cleanup === 'object' ? (cleanup as { engineHistory?: unknown }).engineHistory : null;
  if (!report || typeof report !== 'object') return cleanup && typeof cleanup === 'object' && 'error' in cleanup ? { error: `cleanup threw before the engine history was dumped: ${String((cleanup as { error: unknown }).error)}` } : null;
  const { file, chats, stories, error } = report as { file?: string; chats?: number; stories?: number; error?: string };
  return { ...(file ? { file } : {}), ...(typeof chats === 'number' ? { chats } : {}), ...(typeof stories === 'number' ? { stories } : {}), ...(error ? { error } : {}) };
}

function summarize(check) {
  return { id: check.id, mode: check.mode ?? 'auto', model: classOf(check), findings: check.findings ?? [], goal: check.goal ?? '', prompt: check.prompt ?? '', anchors: check.anchors ?? '', ...(check.expect ? { expect: check.expect } : {}) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = stripCommonArgs(process.argv.slice(2));
  if (hasHelpFlag() || args.length === 0) {
    console.log(USAGE);
    process.exit(hasHelpFlag() ? 0 : 1);
  }
  if (args.includes('--list')) {
    const journeys = await listJourneys();
    for (const journey of journeys) console.log(`${journey.id.padEnd(4)} ${String(journey.status).padEnd(9)} ${journey.title.padEnd(20)} auto=${journey.auto} human=${journey.human}  ${journey.objective}`);
    process.exit(0);
  }
  const command = args[0];
  if (command === 'archive') {
    const [recordPath, gate] = [args[1], args[2]];
    if (!recordPath || !gate) {
      console.log(USAGE);
      process.exit(1);
    }
    const outcome = await archiveJourneyRecord(resolve(recordPath), resolve(PROJECT_ROOT, 'test/journeys/records', gate));
    console.log(JSON.stringify(outcome, null, 2));
    process.exit(outcome.ok ? 0 : 1);
  }
  if (command === 'restore-config') {
    runCli(async (page) => { await restoreGlobalConfig(page, argValue(args, '--file') ?? CONFIG_SNAPSHOT); });
  } else if (command === 'run') {
    const target = args[1];
    if (!target) {
      console.log(USAGE);
      process.exit(1);
    }
    const only = argValue(args, '--only');
    const model = parseModelFilter(argValue(args, MODEL_FLAG));
    runCli(async (page) => {
      const { ok } = await runJourney(page, target, {
        strict: args.includes('--strict'),
        keep: args.includes('--keep'),
        only: only ? only.split(',').map((id) => id.trim()) : null,
        allowConfig: !args.includes('--no-config'),
        group: argValue(args, '--group') ?? null,
        humanRecordFile: argValue(args, '--require-human-record') ?? null,
        judgeMode: parseJudgeMode(argValue(args, "--judge-uses"), argValue(args, "--warden-mode")),
        wiGating: parseWiGating(argValue(args, '--wi-gating')),
        noStop: args.includes(NO_STOP_FLAG),
        model,
      });
      return { ok };
    }, { pageCapture: 'journey' });
  } else {
    console.log(USAGE);
    process.exit(1);
  }
}
