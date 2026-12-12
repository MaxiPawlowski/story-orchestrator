import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { evaluateInST } from './lib/evaluate.mts';
import { SO_IN_MESSAGE_TEXT } from '../../src/utils/messageText.ts';
import { choosePlayerSetup, dismissBriefing, PLAYER_SETUP_CHOICES, readBriefingModal, readPlayerSetup, type PlayerSetupChoiceArg } from './lib/briefingHarness.mts';
import { parseCardCount, runAgentCards, type AgentCardKind } from './lib/agentCards.mts';
import { writeJSON, writeScreenshot } from './lib/output.mts';
import { runCli, hasHelpFlag } from './lib/cli.mts';
import { helpShowMeAudit } from './lib/helpShowMeAudit.mts';
import { toggleSetting } from './lib/settingToggle.mts';

export const MEMORY_QUEUE_ACTIONS = ['keep', 'lock', 'reread', 'dismiss', 'reconfirm', 'discard'];

const argValue = (args: string[], name: string): string | null => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] && !args[index + 1].startsWith('--') ? args[index + 1] : null;
};
import { closeUnpinnedDrawers } from './st-navigation.mts';

// ST nests our panel two drawers deep: #extensions-settings-button (nav drawer) then our own
// .inline-drawer. Both can be attached-but-hidden, so open by visibility, never by presence.
export async function openExtensionSettings(page) {
  const root = page.locator('#story-orchestrator-settings');
  if (!(await root.count())) {
    throw new Error(
      'Story Orchestrator settings panel (#story-orchestrator-settings) not found. ' +
      'Extension may not be loaded.',
    );
  }

  // A Studio left open by an earlier run is a top-layer dialog, so it intercepts the click on the
  // Extensions drawer and this step fails with a timeout that says nothing about its cause
  // (2026-09-21: it made the next run look like a regression in the thing under test).
  if (await page.locator('#so-studio-modal[open]').count()) await closeCheckpointStudio(page);
  const workspace = page.locator('#so-workspace-modal[open]');
  if (await workspace.count()) {
    await workspace.locator('#so-workspace-context-orchestrator').click();
    await workspace.locator('#so-workspace-page-models').click();
    return { alreadyOpen: true, navWasOpen: true };
  }

  const navToggle = page.locator('#extensions-settings-button .drawer-toggle');
  const navContent = page.locator('#rm_extensions_block');
  const navWasOpen = await navContent.isVisible().catch(() => false);
  if (!navWasOpen && (await navToggle.count())) {
    await navToggle.click();
    await navContent.waitFor({ state: 'visible', timeout: 5000 }).catch(() => undefined);
  }

  const launcher = root.locator('#so-open-workspace');
  if (!(await launcher.isVisible().catch(() => false))) await root.locator('.inline-drawer-toggle').first().click();
  await launcher.waitFor({ state: 'visible', timeout: 5000 });
  await launcher.click();
  await workspace.waitFor({ state: 'visible', timeout: 10000 });
  await workspace.locator('#so-workspace-page-models').click();
  return { alreadyOpen: false, navWasOpen };
}

export async function getSettingsPanelState(page) {
  const root = page.locator('#story-orchestrator-settings');
  if (!(await root.count())) {
    return { found: false, reason: 'Settings panel not mounted' };
  }

  const expanded = (await root.locator('.inline-drawer-content').count()) > 0;

  const controls = await evaluateInST(page, () => {
    const storySelect = document.getElementById('story-library-select');
    const freqInput = document.getElementById('story-arbiter-frequency');
    const promptArea = document.getElementById('story-arbiter-prompt');

    let selectedStory = null;
    if (storySelect) {
      const sel = storySelect as HTMLSelectElement;
      const opt = sel.options[sel.selectedIndex];
      selectedStory = {
        value: sel.value,
        label: opt?.textContent?.trim() ?? '',
      };
    }

    const freq = freqInput ? (freqInput as HTMLInputElement).value : null;
    const promptText = promptArea ? (promptArea as HTMLTextAreaElement).value : null;
    const arbiterPromptPreview = promptText
      ? promptText.slice(0, 100) + (promptText.length > 100 ? '...' : '')
      : null;

    return { selectedStory, arbiterFrequency: freq, arbiterPromptPreview };
  });

  return {
    found: true,
    expanded,
    selectedStory: controls?.selectedStory ?? null,
    arbiterFrequency: controls?.arbiterFrequency ?? null,
    arbiterPromptPreview: controls?.arbiterPromptPreview ?? null,
  };
}

// Configure the memory LLM the way an end user does: through the settings panel controls.
// Journey/scenario files never carry a profile id. A name (step label, else ST_DEBUG_PROFILE) picks
// by prefix and fails when nothing matches; without one the profile the user already chose stays,
// because the setting is install-wide, and only an install with none selected falls back to the
// first profile. "Already chose" is read from the stored setting, not the dropdown: a write that
// skipped the runtime leaves the panel showing a stale choice. The profile is set before extraction is enabled: enabling while a dead profile is
// still selected fails the first read, and the scheduler then pauses extraction install-wide.
export async function assignedRoleProfiles(page): Promise<Record<string, { id: string; label: string | null }>> {
  return evaluateInST(page, () => {
    const assigned = (globalThis as any).storyOrchestratorRuntime?.getGlobalSettings?.()?.extraction?.profiles ?? SillyTavern.getContext().extensionSettings?.['story-orchestrator']?.settings?.extraction?.profiles ?? {};
    const options = Array.from(document.querySelectorAll('#so-extraction-profile option')) as HTMLOptionElement[];
    return Object.fromEntries(Object.entries(assigned).map(([role, id]) => [role, { id: String(id), label: options.find((option) => option.value === id)?.textContent?.trim() ?? null }]));
  });
}

const sleepMs = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export async function revealSettingsControl(page, selector: string, { timeoutMs = 15000, pollMs = 250, now = Date.now, sleep = sleepMs } = {}) {
  const deadline = now() + timeoutMs;
  for (;;) {
    const state = await evaluateInST(page, (wanted) => {
      const node = document.querySelector(wanted);
      if (!node) return { found: false, opened: 0 };
      let opened = 0;
      for (let at = node.parentElement; at; at = at.parentElement) {
        if (at.tagName === 'DETAILS' && !(at as HTMLDetailsElement).open) {
          (at as HTMLDetailsElement).open = true;
          opened += 1;
        }
      }
      return { found: true, opened };
    }, selector);
    if (state.found || now() >= deadline) return state;
    await sleep(pollMs);
  }
}

export async function selectMemoryProfile(page, wanted = process.env.ST_DEBUG_PROFILE ?? '') {
  const { navWasOpen } = await openExtensionSettings(page);
  await revealSettingsControl(page, '#so-extraction-profile');
  const select = page.locator('#so-extraction-profile');
  if (!(await select.count())) throw new Error('Memory profile select (#so-extraction-profile) not found.');
  const labels = (await select.locator('option').allTextContents()).map((label) => label.trim()).filter((label) => label && label !== 'No profile selected');
  if (!labels.length) throw new Error('No connection profiles offered by the settings panel.');
  const search = String(wanted).trim().toLowerCase();
  const current = await evaluateInST(page, () => {
    const stored = (globalThis as any).storyOrchestratorRuntime?.getGlobalSettings?.()?.extraction?.profileId ?? SillyTavern.getContext().extensionSettings?.['story-orchestrator']?.settings?.extraction?.profileId ?? '';
    const option = Array.from(document.querySelectorAll('#so-extraction-profile option')).find((entry) => stored && (entry as HTMLOptionElement).value === stored);
    return (option?.textContent ?? '').trim();
  });
  const kept = !search && labels.includes(current);
  const label = search ? labels.find((option) => option.toLowerCase().startsWith(search)) : kept ? current : labels[0];
  if (!label) throw new Error(`No memory profile named "${wanted}" in the settings panel (offered: ${labels.join(', ')}).`);
  if (label !== current) await select.selectOption({ label });
  const roles = await assignedRoleProfiles(page);
  const dangling = Object.entries(roles).filter(([, entry]) => entry.label === null);
  if (dangling.length) throw new Error(`Models per task: ${dangling.map(([role, entry]) => `${role} -> ${entry.id}`).join(', ')} is set to a profile the panel does not offer; every assigned role's profile has to be live.`);
  await page.locator('#so-workspace-page-features').click();
  await page.locator('#so-feature-reading-enabled').waitFor({ state: 'visible', timeout: 10000 });
  const enable = await toggleSetting(page, '#so-feature-reading-enabled', true);
  if (!enable.ok) throw new Error(`Story reading could not be switched on: ${enable.reason ?? 'unknown'}`);
  const result = { profile: label, kept, previous: current || null, available: labels, enabled: enable.on === true, roles };
  await page.locator('#so-workspace-modal').getByRole('button', { name: 'Close Story Orchestrator' }).click();
  // Leave the nav as we found it: an open Extensions drawer hides #options_button and #send_but,
  // so anything that plays the chat afterwards would time out.
  if (!navWasOpen) await closeUnpinnedDrawers(page).catch(() => undefined);
  return result;
}

export async function openCheckpointStudio(page) {
  const root = page.locator('#story-orchestrator-settings');
  if (!(await root.count())) {
    throw new Error('Settings panel not found. Cannot open Studio.');
  }

  const modal = page.locator('#so-studio-modal');
  if (await modal.isVisible().catch(() => false)) {
    return { alreadyOpen: true };
  }

  // The button can be attached but hidden behind two collapsed drawers — open by visibility.
  await openExtensionSettings(page);
  await page.locator('#so-workspace-page-library').click();
  const studioBtn = page.locator('#so-workspace-modal #so-open-studio');
  await studioBtn.waitFor({ state: 'attached', timeout: 10000 });
  await studioBtn.scrollIntoViewIfNeeded().catch(() => undefined);
  await studioBtn.waitFor({ state: 'visible', timeout: 10000 });
  await studioBtn.click({ noWaitAfter: true });
  // An unsaved draft for this story asks whether to resume it: keep it, so a draft prepared by the
  // caller survives the open.
  const resumed = await answerStudioPopup(page, '.popup-button-ok');
  await modal.waitFor({ state: 'visible', timeout: 10000 });
  return { alreadyOpen: false, ...(resumed.answered ? { resumedDraft: true } : {}) };
}

// The Studio guards a dirty draft with an ST confirm popup; an unanswered popup then blocks every
// other control on the page (live finding, plan 05 J2 run).
async function answerStudioPopup(page, button = '.popup-button-ok') {
  const popup = page.locator('dialog.popup[open]');
  if (!(await popup.count())) return { answered: false };
  const control = popup.last().locator(button);
  if (!(await control.count())) return { answered: false };
  await control.first().click().catch(() => undefined);
  await popup.last().waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);
  return { answered: true };
}

export async function closeCheckpointStudio(page) {
  const result = await evaluateInST(page, () => {
    const modal = document.getElementById('so-studio-modal') as HTMLDialogElement | null;
    if (!modal) return { closed: false, reason: 'studio not open' };
    const close = modal.querySelector('[aria-label="Close studio"], [aria-label="Close"], [title="Close"]') as HTMLElement | null;
    if (close) close.click();
    else modal.close();
    return { closed: true };
  });
  // A dirty draft asks "Discard unsaved Studio changes?" first — answer it, then wait for the node
  // to go so a following open-studio actually opens instead of finding a stale element.
  const discarded = await answerStudioPopup(page, '.popup-button-ok');
  await page.locator('#so-studio-modal').waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);
  return { ...result, ...(discarded.answered ? { discardedDraft: true } : {}) };
}

// Save the Studio draft the way an author does — the button, not the store. A save from the chat
// that is playing this story may pop the plan-05 invalidation choice; `choice` answers it.
// `title`/`removeQuality` edit the draft first, so a fixture can build the R7 case (a hostile title
// **and** an invalidating change: a title-only edit is compatible and never opens the popup).
export async function saveStudioDraft(page, choice = null, options: { title?: string; removeQuality?: string } = {}) {
  const modal = page.locator('#so-studio-modal');
  if (!(await modal.count())) throw new Error('Studio modal is not open.');
  if (options.title !== undefined || options.removeQuality !== undefined) {
    await evaluateInST(page, (edit: { title?: string; removeQuality?: string }) => {
      const store = globalThis.storyOrchestratorStudioDraft;
      if (!store) throw new Error('studio draft store is not exposed');
      store.getState().mutate((draft) => ({
        ...draft,
        ...(edit.title !== undefined ? { title: edit.title } : {}),
        ...(edit.removeQuality !== undefined ? { qualities: draft.qualities.filter((q) => q.key !== edit.removeQuality) } : {}),
      }));
      const after = store.getState().draft;
      if (edit.title !== undefined && after.title !== edit.title) throw new Error(`title edit did not land: ${after.title}`);
      if (edit.removeQuality !== undefined && after.qualities.some((q) => q.key === edit.removeQuality)) throw new Error(`quality ${edit.removeQuality} is still in the draft`);
      return { title: after.title, qualities: after.qualities.map((q) => q.key) };
    }, { title: options.title, removeQuality: options.removeQuality });
  }
  // What the save produces is recorded asynchronously by applyStoryUpdate, so the old fixed 500ms
  // sleep read the PREVIOUS update on a slower box: J2.7 saw the compatible quality-added result
  // from two steps earlier and reported "expected invalidating, got compatible" while the product
  // had classified it correctly (2026-09-20).
  const lastUpdateAt = await evaluateInST(page, () => globalThis.storyOrchestratorRuntime?.getLastStoryUpdate?.()?.at ?? null).catch(() => null);
  const save = modal.locator('#so-studio-save');
  if (!(await save.count())) throw new Error('Studio Save button (#so-studio-save) not found.');
  await save.first().click();
  if (choice) {
    const popup = page.locator('dialog[open]:not(#so-studio-modal)');
    await popup.waitFor({ state: 'visible', timeout: 10000 }).catch(() => undefined);
    const button = choice === 'keep' ? popup.locator('.popup-button-ok')
      : choice === 'cancel' ? popup.locator('.popup-button-cancel')
        : popup.locator('.popup-button-custom');
    await button.first().click().catch(() => undefined);
    // Restart asks for its own confirmation on top of the update choice.
    if (choice === 'restart') {
      const confirm = page.locator('dialog[open]:not(#so-studio-modal) .popup-button-ok');
      await confirm.first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => undefined);
      await confirm.first().click().catch(() => undefined);
    }
  }
  // Wait for the update itself rather than for a duration. A save that produces no update at all
  // (identical draft, or one this chat does not take) never changes it, so this is a bounded wait
  // and not an assertion.
  await page.waitForFunction(
    (before) => {
      const at = (globalThis as { storyOrchestratorRuntime?: { getLastStoryUpdate?: () => { at?: string } | null } })
        .storyOrchestratorRuntime?.getLastStoryUpdate?.()?.at ?? null;
      return at !== before;
    },
    lastUpdateAt,
    { timeout: 15000 },
  ).catch(() => undefined);
  await page.waitForTimeout(250);
  return evaluateInST(page, () => {
    const container = document.getElementById('so-studio-modal');
    const feedback = container?.querySelector('[data-so="studio-feedback"] .so-callout')?.textContent?.trim() ?? null;
    const snapshot = globalThis.storyOrchestratorRuntime?.getSnapshot?.() ?? null;
    return {
      feedback,
      draftId: globalThis.storyOrchestratorStudioDraft?.getState?.().draft?.id ?? null,
      storyIdentity: snapshot?.storyIdentity ?? null,
      lastStoryUpdate: globalThis.storyOrchestratorRuntime?.getLastStoryUpdate?.() ?? null,
    };
  });
}

// The wizard, driven the way an author drives it: the Studio's Wizard tab, the question cards and
// the per-op "Create it" buttons. Never the store — the review step is the feature.
// S9: a fresh draft is titled "Untitled story", so its wizard session keys as `untitled-story`, which no
// marker matches — a test run's session then outlives cleanup. `title` names the draft before the
// wizard runs, so the session key is the slugged title and a marker scopes it.
export async function openWizard(page, { newStory = false, title = null as string | null } = {}) {
  if (newStory) {
    await openExtensionSettings(page);
    await page.locator('#so-workspace-page-library').click();
    const button = page.locator('#so-new-story-wizard');
    if (!(await button.count())) throw new Error('"New story (wizard)" button (#so-new-story-wizard) not found.');
    await button.click();
    await answerStudioPopup(page, '.popup-button-ok');
    await page.locator('#so-studio-modal').waitFor({ state: 'visible', timeout: 10000 });
    if (title) {
      const field = page.locator('#so-studio-modal input[aria-label="Story title"]');
      await field.fill(title);
      const now = await field.inputValue();
      if (now !== title) throw new Error(`the draft title did not take: asked "${title}", the field reads "${now}"`);
    }
  } else {
    await openCheckpointStudio(page);
    await switchStudioTab(page, 'Wizard');
  }
  await page.locator('#so-wizard').waitFor({ state: 'visible', timeout: 10000 });
  return getWizardState(page);
}

export async function getWizardState(page) {
  return evaluateInST(page, () => {
    const root = document.getElementById('so-wizard');
    if (!root) return { open: false };
    const questions = Array.from(root.querySelectorAll('#so-wizard-questions label[for^="so-wizard-answer-"]')).map((label) => (label as HTMLElement).innerText.trim());
    const provisioning = Array.from(root.querySelectorAll('[data-so="provisioning-card"]')).map((card) => ({
      label: card.getAttribute('aria-label') ?? '',
      applied: ['Created', 'Confirmed'].includes((card.querySelector('[data-so="provisioning-apply"]') as HTMLButtonElement | null)?.textContent?.trim() ?? ''),
      blocked: Boolean((card.querySelector('[data-so="provisioning-apply"]') as HTMLButtonElement | null)?.disabled),
      error: card.querySelector('[role="alert"]')?.textContent?.trim() ?? null,
      status: card.querySelector('[role="status"]')?.textContent?.trim() ?? null,
    }));
    // The technical stage chips are the only thing that reports the stage (plan 09 put them behind a
    // details disclosure and added step buttons above them, which are a different question).
    const stage = Array.from(root.querySelectorAll('[data-so="wizard-stage"][aria-pressed="true"]')).map((button) => button.textContent?.trim())[0] ?? null;
    return {
      open: true,
      stage,
      questions,
      provisioning,
      created: document.getElementById('so-wizard-created')?.textContent?.trim() ?? null,
      turns: root.querySelectorAll('[aria-label="Copilot conversation"] li').length,
      error: root.querySelector('[role="alert"]')?.textContent?.trim() ?? null,
    };
  });
}

// React commits "Working…" a tick after the click, so waiting only for it to *clear* can return
// before the model has even been called. Wait for it to appear first (tolerating a call that
// resolves instantly), then for it to go.
async function waitForWizardIdle(page, timeoutMs) {
  await page.waitForFunction(() => document.getElementById('so-wizard-run')?.textContent?.trim() === 'Working…', null, { timeout: 5000 }).catch(() => undefined);
  await page.waitForFunction(() => document.getElementById('so-wizard-run')?.textContent?.trim() !== 'Working…', null, { timeout: timeoutMs });
}

export async function runWizardStage(page, { stage = null, message = '', timeoutMs = 120000 } = {}) {
  // A stage name asks to drive a stage directly, so open the disclosure that holds the chips rather
  // than making the caller name the step that owns it.
  if (stage) {
    await page.evaluate(() => { document.querySelectorAll<HTMLDetailsElement>('#so-wizard details').forEach((node) => { node.open = true; }); });
    await page.locator('#so-wizard button', { hasText: stage }).first().click();
  }
  if (message) await page.locator('#so-wizard-message').fill(message);
  await page.locator('#so-wizard-run').click();
  await waitForWizardIdle(page, timeoutMs);
  return getWizardState(page);
}

// `answers` maps question index -> text; an empty value is "you decide". Passing none clicks the
// explicit "You decide" button, which is the path that must always proceed.
export async function answerWizardQuestions(page, answers = null, { timeoutMs = 120000 } = {}) {
  const block = page.locator('#so-wizard-questions');
  if (!(await block.count())) throw new Error('The wizard is not asking anything (#so-wizard-questions absent).');
  if (answers) {
    const inputs = block.locator('input[id^="so-wizard-answer-"]');
    const count = await inputs.count();
    for (let index = 0; index < count; index += 1) {
      const text = answers[index] ?? answers[String(index)];
      if (text) await inputs.nth(index).fill(String(text));
    }
    await page.locator('#so-wizard-answer').click();
  } else {
    await page.locator('#so-wizard-you-decide').click();
  }
  await waitForWizardIdle(page, timeoutMs);
  return getWizardState(page);
}

// `index: "all"` walks every still-pending card in order — the honest way to prove all three host
// seams really wrote to SillyTavern, while a single index proves the per-op rule.
export async function applyWizardProvisioning(page, index: number | 'all' = 0, { timeoutMs = 60000 } = {}) {
  if (index === 'all') {
    const total = await page.locator('#so-wizard [data-so="provisioning-card"]').count();
    if (!total) throw new Error('No provisioning cards on screen.');
    let state = await getWizardState(page);
    for (let position = 0; position < total; position += 1) {
      if (state.provisioning?.[position]?.applied) continue;
      state = await applyWizardProvisioning(page, position, { timeoutMs });
    }
    return state;
  }
  const cards = page.locator('#so-wizard [data-so="provisioning-card"]');
  if (!(await cards.count())) throw new Error('No provisioning cards on screen.');
  const button = cards.nth(index).locator('[data-so="provisioning-apply"]');
  if (await button.isDisabled()) {
    const state = await getWizardState(page);
    throw new Error(`Provisioning step ${index} is blocked: ${state.provisioning?.[index]?.error ?? 'unknown reason'}`);
  }
  const cardsBefore = await cards.count();
  const labelBefore = (await getWizardState(page)).provisioning?.[index]?.label ?? null;
  await button.click();
  // One wait, for a settled outcome: a status line, a Created/Confirmed label, or the card
  // disappearing (a derived R8 card is offered only while the decision is outstanding, so taking it
  // removes the card and its status with it). No wait on the busy state: a grant is a local write
  // with nothing to await, so its busy window is microseconds and unobservable — requiring it made
  // a completed step look like a dead button (2026-09-21).
  await page.waitForFunction(({ target, before, label }) => {
    const cards = Array.from(document.querySelectorAll('#so-wizard [data-so="provisioning-card"]'));
    if (cards.length < before) return true;
    // The clicked card is identified by its label: a derived card is replaced by the opposite
    // decision's card, so a position that still exists is not necessarily the same card.
    if (label && !cards.some((entry) => entry.getAttribute('aria-label') === label)) return true;
    const card = cards[target];
    if (!card) return true;
    const apply = card.querySelector('[data-so="provisioning-apply"]') as HTMLButtonElement | null;
    const buttonLabel = apply?.textContent?.trim() ?? '';
    return buttonLabel === 'Created' || buttonLabel === 'Confirmed' || Boolean(card.querySelector('[role="status"]'));
  }, { target: index, before: cardsBefore, label: labelBefore }, { timeout: timeoutMs }).catch(() => undefined);
  const state = await getWizardState(page);
  // Followed by LABEL, not by position: confirming a derived card (an R8 grant) removes it and the
  // card that takes its slot is the opposite decision — revoking the permission just given. Counting
  // cards therefore can't tell "this step worked" from "this step failed", and reading index 0 after
  // a grant reported the brand-new revoke card as an unapplied grant (2026-09-21).
  const card = (state.provisioning ?? []).find((entry) => entry.label === labelBefore);
  // A provisioning step that came back with an error is a failed step, not a completed one: the verb
  // says so rather than leaving the caller to notice the wording on a button. A card that is gone
  // took its decision with it, and the caller's next assertion is the state it produced.
  if (card && !card.applied) throw new Error(`Provisioning step ${index} did not apply: ${card.status ?? card.error ?? 'no result reported'}`);
  return { ...state, applied: card?.applied ?? true, vanished: !card };
}

async function showStagecraftRing(page) {
  await openStoryDrawer(page);
  try {
    await switchDrawerTab(page, 'Proposals');
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

// v2.3 plan 05 (C3): the reconciliation queue, driven the way the author drives it. Author-only and
// in the Memory tab, so this turns author view on first — the panel is part of what plan 05 built and
// a journey that asserted on the store instead would not exercise the decision the author makes.
async function showMemoryQueue(page) {
  await evaluateInST(page, () => {
    globalThis.storyOrchestratorRuntime?.setUiSettings?.({ authorView: true });
    return true;
  });
  await openStoryDrawer(page);
  try {
    await switchDrawerTab(page, 'Memory');
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

// What the author sees in the queue: each pair with both sides' rendered origin (`source · pass ·
// message · confidence`), which actions that side offers, and the quarantined rows below. The
// snapshot's own queue rides along, so a panel that renders nothing while the store holds a conflict
// is visible as exactly that.
export async function getMemoryQueueState(page, { timeoutMs = 15000 } = {}) {
  const tabError = await showMemoryQueue(page);
  const deadline = Date.now() + timeoutMs;
  let state = null;
  do {
    state = await evaluateInST(page, () => {
      const root = document.querySelector('[data-so="reconciliation"]');
      const snapshot = globalThis.storyOrchestratorRuntime?.getSnapshot?.() ?? null;
      const pairs = Array.from(root?.querySelectorAll('[data-so="conflict-pair"]') ?? []).map((pair) => ({
        key: pair.getAttribute('data-key'),
        sides: Array.from(pair.querySelectorAll('[data-so="conflict-origin"]')).map((origin) => origin.textContent?.trim() ?? ''),
        labels: Array.from(pair.querySelectorAll('.flex-1 > div:first-child')).map((label) => label.textContent?.trim() ?? ''),
        canLock: pair.querySelectorAll('[data-so="conflict-lock"]').length,
        actions: ['conflict-keep', 'conflict-reread', 'conflict-dismiss'].filter((attribute) => pair.querySelector(`[data-so="${attribute}"]`)),
      }));
      const quarantined = Array.from(root?.querySelectorAll('[data-so="quarantined"]') ?? []).map((row, index) => ({
        index,
        text: row.textContent?.trim().slice(0, 120) ?? '',
        canReconfirm: Boolean(row.querySelector('[data-so="reconfirm"]')),
        canDiscard: Boolean(row.querySelector('[data-so="discard-quarantined"]')),
      }));
      return {
        panelPresent: Boolean(root),
        header: root?.querySelector('.opacity-100')?.textContent?.trim() ?? null,
        pairs,
        quarantined,
        storeConflicts: (snapshot?.memory?.conflicts ?? []).length,
        storeQuarantined: (snapshot?.memory?.entries ?? []).filter((entry: any) => entry.provenance && entry.provenance.validity !== 'live').length,
      };
    });
    const wanted = (state as any)?.pairs?.length || (state as any)?.quarantined?.length;
    if (wanted || Date.now() > deadline) break;
    await page.waitForTimeout(250);
  } while (true);
  return tabError ? { ...(state as object), tabError } : state;
}

// Pure, so the half of this verb that can be checked without a browser is checked (so-ui.test.mts):
// an action that silently addressed the wrong control would look like a working verb until someone
// read the panel by hand during a live gate.
export function memoryQueueSelector({ action, key = null, side = 0, index = 0 }: { action: string; key?: string | null; side?: number; index?: number }): string {
  // The action is validated first: "nuke" is a typo and should be told it is one, not told it needs a
  // key (which is what a key-first order did).
  if (!MEMORY_QUEUE_ACTIONS.includes(action)) throw new Error(`unknown memory-queue action "${action}" — one of ${MEMORY_QUEUE_ACTIONS.join('|')}`);
  // `nth=` is Playwright's engine, and it is the only one of the two that works here: CSS
  // `:nth-of-type` counts among SIBLINGS OF THE SAME TAG, and the panel's quarantined rows are divs
  // alongside the header and the conflict rows — so `:nth-of-type(1)` selected the panel's own first
  // div, matched nothing inside it, and failed exactly like an empty queue (found 2026-09-22, the
  // first time the click path was driven against the live DOM; the unit test pinned the string, and
  // a string is not a DOM).
  if (action === 'reconfirm') return `[data-so="quarantined"] >> nth=${index} >> [data-so="reconfirm"]`;
  if (action === 'discard') return `[data-so="quarantined"] >> nth=${index} >> [data-so="discard-quarantined"]`;
  if (!key) throw new Error(`memory-queue ${action} needs a conflict key (see the state output's pairs[].key)`);
  const scoped = `[data-so="conflict-pair"][data-key="${key}"]`;
  if (action === 'reread') return `${scoped} [data-so="conflict-reread"]`;
  if (action === 'dismiss') return `${scoped} [data-so="conflict-dismiss"]`;
  return `${scoped} [data-so="conflict-${action}"] >> nth=${side}`;
}

// Actions mirror the panel's own controls. `side` is the 0-based side row inside the pair (a memory
// fact and a scene row can disagree), defaulting to the first.
export async function memoryQueueAction(page, { action = null, key = null, side = 0, index = 0 } = {}) {
  if (!action) throw new Error('memory-queue needs an action: keep|lock|reread|dismiss|reconfirm|discard');
  const tabError = await showMemoryQueue(page);
  const selector = memoryQueueSelector({ action, key, side, index });
  const target = page.locator(selector).first();
  const count = await page.locator(selector).count();
  if (!count) throw new Error(`nothing matched ${selector} — read the state first (memory-queue) and use one of its keys`);
  await target.click();
  await page.waitForTimeout(150);
  const after = await getMemoryQueueState(page);
  return tabError ? { ...(after as object), tabError } : { action, selector, before: count, after };
}

async function readStagecraftCounts(page) {
  return evaluateInST(page, () => ({
    drawerOpen: document.getElementById('drawer-manager')?.classList.contains('openDrawer') ?? false,
    activeTab: document.querySelector('#drawer-manager [role="tablist"] button[aria-selected="true"]')?.textContent?.trim() ?? null,
    ring: Boolean(document.getElementById('so-stagecraft')),
    cards: document.querySelectorAll('#so-stagecraft [data-so="curator-op"]').length,
    runtimeOps: (globalThis.storyOrchestratorRuntime?.getStagecraftState?.().proposals ?? []).reduce((sum, record) => sum + (record.ops?.length ?? 0), 0),
  }));
}

// A card renders a beat after the proposal lands, and anything that re-lays the page out (another
// tool attaching, a resize) can close the drawer or drop the tab under us: re-open and re-select
// until the cards are there, then say exactly what was on screen if they never came.
async function waitForCuratorCards(page, minOps, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let tabError = null;
  let counts = null;
  while (true) {
    tabError = await showStagecraftRing(page);
    counts = await readStagecraftCounts(page);
    if (counts.cards >= minOps) return;
    if (Date.now() >= deadline) break;
    await page.waitForTimeout(500);
  }
  throw new Error(`expected >= ${minOps} curator review card(s) on screen within ${timeoutMs} ms: ${JSON.stringify({ ...counts, tabError })}`);
}

// The curator review ring, driven through the drawer the way an author reviews it (author view
// only — the panel is author-side by the spoiler checklist). `minOps` waits for that many op cards.
export async function getStagecraftState(page, { minOps = 0, timeoutMs = 15000 } = {}) {
  if (minOps > 0) await waitForCuratorCards(page, minOps, timeoutMs);
  const tabError = await showStagecraftRing(page);
  const state = await evaluateInST(page, () => {
    const root = document.getElementById('so-stagecraft');
    if (!root) return { visible: false, reason: 'author view is off, or the Proposals section is not open' };
    return {
      visible: true,
      header: root.querySelector('.opacity-70')?.textContent?.trim() ?? null,
      proposals: Array.from(root.querySelectorAll('[data-so="curator-proposal"]')).map((card) => ({
        summary: card.querySelector('.opacity-100')?.textContent?.trim() ?? '',
        ops: Array.from(card.querySelectorAll('[data-so="curator-op"]')).map((op) => (op as HTMLElement).innerText.split('\n')[0]),
        pending: card.querySelectorAll('[data-so="curator-accept"]').length,
      })),
      snapshot: globalThis.storyOrchestratorRuntime?.getStagecraftState?.() ?? null,
      scope: globalThis.storyOrchestratorRuntime?.getSnapshot?.().stagecraftScope ?? [],
    };
  });
  return tabError ? { ...state, tabError } : state;
}

// v2.4 plan 08 T19: the next-turn preview as an author reads it — each block's tokens and share, the cost
// header, the memory trim lines and the foreign blocks — next to the snapshot that rendered it.
async function showDrawerTab(page, label) {
  await openStoryDrawer(page);
  try {
    await switchDrawerTab(page, label);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export async function getNextTurnState(page) {
  const tabError = await showDrawerTab(page, 'Prompt');
  const state = await evaluateInST(page, () => {
    const snapshot = globalThis.storyOrchestratorRuntime?.getSnapshot?.() ?? null;
    const root = document.getElementById('so-next-turn');
    const text = (node) => node?.textContent?.trim() ?? null;
    return {
      visible: Boolean(root),
      cost: root ? { text: text(root.querySelector('[data-so="next-turn-cost"]')), budget: root.querySelector('[data-so="next-turn-cost"]')?.getAttribute('data-budget') ?? null, drift: text(root.querySelector('[data-so="next-turn-budget-drift"]')) } : null,
      buckets: root?.querySelector('[data-so="next-turn-buckets"]') ? { state: root.querySelector('[data-so="next-turn-buckets"]').getAttribute('data-state'), text: text(root.querySelector('[data-so="next-turn-buckets"]')) } : null,
      rows: Array.from(root?.querySelectorAll('[data-so="next-turn-row"]') ?? []).map((row) => ({ key: row.getAttribute('data-key'), tokens: text(row.querySelector('[data-so="next-turn-tokens"]')), trim: text(row.querySelector('[data-so="next-turn-trim"]')) })),
      foreign: Array.from(root?.querySelectorAll('[data-so="next-turn-foreign-row"]') ?? []).map((row) => ({ key: row.getAttribute('data-key'), text: text(row)?.slice(0, 200) ?? null, controls: row.querySelectorAll('button').length })),
      snapshot: snapshot ? { nextTurn: (snapshot.nextTurn ?? []).map((row) => ({ key: row.key, tokens: row.tokens ?? null, tokenSource: row.tokenSource ?? null, share: row.share ?? null })), cost: snapshot.nextTurnCost ?? null, foreign: (snapshot.nextTurnForeign ?? []).map((row) => row.key) } : null,
    };
  });
  return tabError ? { ...state, tabError } : state;
}

// v2.5 plan 07 A5: the author Calls list (Pipeline section) next to the snapshot rows that rendered it.
export async function getModelCallsState(page) {
  const tabError = await showDrawerTab(page, 'Pipeline');
  const state = await evaluateInST(page, () => {
    const text = (node) => node?.textContent?.trim() ?? null;
    const root = document.querySelector('#drawer-manager [data-so="model-calls"]');
    return {
      visible: Boolean(root),
      rows: Array.from(root?.querySelectorAll('[data-so="model-call"]') ?? []).map((row) => ({ kind: row.getAttribute('data-kind'), route: text(row.querySelector('[data-so="model-call-route"]')), result: text(row.querySelector('[data-so="model-call-result"]')) })),
      snapshot: globalThis.storyOrchestratorRuntime?.getSnapshot?.()?.modelCalls ?? null,
    };
  });
  return tabError ? { ...state, tabError } : state;
}

// v2.5 plan 07 A3: the Studio's gate replay for one transition (Transitions tab, the Studio opened from the drawer).
export async function getGateReplayState(page, { transition = 0 } = {}) {
  await switchStudioTab(page, 'Transitions');
  const button = page.locator('#so-studio-modal ul[aria-label="Transitions"] button').nth(transition);
  if (await button.count()) await button.click();
  return evaluateInST(page, () => {
    const text = (node) => node?.textContent?.trim() ?? null;
    const box = (node) => { const rect = node?.getBoundingClientRect(); return rect ? { width: Math.round(rect.width), height: Math.round(rect.height), top: Math.round(rect.top), bottom: Math.round(rect.bottom) } : null; };
    const rowLayout = (row) => { const list = box(row.closest('ul')); const jump = box(row.querySelector('[data-so="gate-replay-jump"]')); const verdict = box(row.querySelector('[data-so="gate-replay-verdict"]')); return { jump, verdict, verdictInList: Boolean(list && verdict && verdict.width > 0 && verdict.top >= list.top && verdict.bottom <= list.bottom) }; };
    const root = document.querySelector('#so-studio-modal [data-so="gate-replay"]');
    return {
      visible: Boolean(root),
      state: root?.getAttribute('data-state') ?? null,
      summary: text(root?.querySelector('[data-so="gate-replay-summary"]')) ?? text(root),
      cut: text(root?.querySelector('[data-so="gate-replay-cut"]')),
      unknown: text(root?.querySelector('[data-so="gate-replay-unknown"]')),
      rows: Array.from(root?.querySelectorAll('[data-so="gate-replay-row"]') ?? []).map((row) => ({ boundary: Number(row.getAttribute('data-boundary')), text: text(row), layout: rowLayout(row) })),
    };
  });
}

// v2.5 plan 07 A3: what the offline correctness check replays (src/studio/gateReplay.records.test.ts reads
// test/journeys/records/v2.5-plan07/**/engine-history-*.json in this shape).
export function gateReplayHistoryFrom(blob) {
  const record = blob?.stories?.[blob?.selectedStoryId];
  if (!record?.pinnedStory || !record?.engineHistory) return null;
  return { storyId: record.storyId ?? blob.selectedStoryId, pinnedStory: record.pinnedStory, engineHistory: record.engineHistory };
}

export async function getGateReplayHistory(page) {
  const blob = await evaluateInST(page, () => SillyTavern.getContext().chatMetadata?.story_orchestrator ?? null);
  return gateReplayHistoryFrom(blob);
}

// v2.4 plan 08 T19c: the fate badge each memory row carries, counted on the page and in the snapshot.
export async function getMemoryFates(page) {
  const tabError = await showDrawerTab(page, 'Memory');
  const state = await evaluateInST(page, () => {
    const snapshot = globalThis.storyOrchestratorRuntime?.getSnapshot?.() ?? null;
    const count = (values) => values.reduce((totals, value) => ({ ...totals, [value]: (totals[value] ?? 0) + 1 }), {});
    const badges = Array.from(document.querySelectorAll('#drawer-manager [data-so="memory-fate"]')).map((badge) => badge.getAttribute('data-fate'));
    const injection = snapshot?.memoryInjection ?? null;
    return { rendered: count(badges), snapshot: injection ? count(Object.values(injection.fates ?? {})) : null, trim: injection?.trim ?? null, highWater: injection?.highWater ?? null };
  });
  return tabError ? { ...state, tabError } : state;
}

// v2.4 plan 08 T19d: click a message citation the way the author does, then say where the chat landed.
export async function jumpToCitation(page, { selector = '[data-so="jump-to-message"]', index = 0 } = {}) {
  const target = page.locator(`#drawer-manager ${selector}`).nth(index);
  if (!(await target.count())) throw new Error(`no citation matched ${selector} (index ${index}) — author view on, and the tab that carries it open?`);
  const cited = { mesid: Number(await target.getAttribute('data-mesid')), fingerprint: await target.getAttribute('data-fingerprint'), label: (await target.textContent())?.trim() ?? '' };
  await target.click();
  await page.waitForTimeout(1200);
  const landed = await evaluateInST(page, (mesid) => {
    const message = document.querySelector(`#chat .mes[mesid="${mesid}"]`);
    if (!message) return { rendered: false, inView: false };
    const box = message.getBoundingClientRect();
    return { rendered: true, inView: box.bottom > 0 && box.top < window.innerHeight };
  }, cited.mesid);
  return { ok: landed.rendered && landed.inView, cited, ...landed, drawerOpen: await page.locator('#drawer-manager').isVisible().catch(() => false) };
}

// The card an author would reach for first on the newest proposal still waiting for review: its
// first pending change that carries editable text, else its first pending change of any kind.
// Index is ring-wide.
async function pickPendingCuratorCard(page) {
  return evaluateInST(page, () => {
    const ring = document.getElementById('so-stagecraft');
    const all = Array.from(ring?.querySelectorAll('[data-so="curator-op"]') ?? []);
    const waiting = (card: Element) => Boolean(card.querySelector('[data-so="curator-accept"]'));
    const newest = Array.from(ring?.querySelectorAll('[data-so="curator-proposal"]') ?? []).find((proposal) => all.some((card) => proposal.contains(card) && waiting(card)));
    const pending = all.filter((card) => newest?.contains(card) && waiting(card));
    const chosen = pending.find((card) => card.querySelector('[data-so="curator-text"]')) ?? pending[0];
    return chosen ? all.indexOf(chosen) : -1;
  });
}

// index: which op card in the ring (newest proposal first). Editing the text first is the author's
// real path, so `text` fills the textarea before accepting. pick 'text-first' lets the model decide
// the op kind: the first pending text change gets `text`, and a proposal with only on/off switches
// has its first switch decided as proposed.
export async function decideCuratorOp(page, decision: 'accept' | 'reject', { index = 0, text = null, pick = null, timeoutMs = 15000 } = {}) {
  await getStagecraftState(page, { minOps: 1, timeoutMs });
  const cards = page.locator('#so-stagecraft [data-so="curator-op"]');
  const target = pick === 'text-first' ? await pickPendingCuratorCard(page) : index;
  if (target < 0) throw new Error('The newest curator proposal has no change waiting for review.');
  if (target >= (await cards.count())) throw new Error(`No curator change ${target} on screen to review.`);
  const card = cards.nth(target);
  const field = card.locator('[data-so="curator-text"]');
  const editable = (await field.count()) > 0;
  if (text !== null && !editable && pick !== 'text-first') throw new Error(`Curator change ${target} has no editable text.`);
  if (text !== null && editable) await field.fill(String(text));
  const label = ((await card.innerText()) ?? '').split('\n')[0].trim();
  await card.locator(decision === 'accept' ? '[data-so="curator-accept"]' : '[data-so="curator-reject"]').click();
  await page.waitForFunction((at) => {
    const node = document.querySelectorAll('#so-stagecraft [data-so="curator-op"]')[at];
    return Boolean(node) && !node.querySelector('[data-so="curator-accept"]');
  }, target, { timeout: 5000 });
  return { decided: { index: target, decision, label, edited: text !== null && editable }, ...(await getStagecraftState(page)) };
}

export async function getStudioState(page) {
  const modal = page.locator('#so-studio-modal');
  if (!(await modal.count())) {
    return { open: false };
  }
  return await evaluateInST(page, () => {
    const container = document.getElementById('so-studio-modal');
    if (!container) return { open: false };
    const title = (container.querySelector('input[aria-label="Story title"]') as HTMLInputElement | null)?.value ?? '';
    const activeTab = container.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() ?? '';
    const footer = container.querySelector('.so-studio-tools')?.textContent ?? '';
    const errorsBadge = Array.from(container.querySelectorAll('span')).find((s) => /\d+ errors/.test(s.textContent ?? ''))?.textContent?.trim() ?? null;
    const issuesBadge = Array.from(container.querySelectorAll('span')).find((s) => /\d+ issues/.test(s.textContent ?? ''))?.textContent?.trim() ?? null;
    return { open: true, title, activeTab, footer: footer.trim().slice(0, 120), errorsBadge, issuesBadge };
  });
}

// The rendered diagnostic rows, not the store's copy: the plan's S1 proof is that an author is
// *told* about a placeholder latching enum, so the assertion reads what the panel shows.
export async function getStudioDiagnostics(page) {
  const modal = page.locator('#so-studio-modal');
  if (!(await modal.count())) throw new Error('Studio modal is not open.');
  await switchStudioTab(page, 'Diagnostics');
  return await evaluateInST(page, () => {
    const rows = Array.from(document.querySelectorAll('#so-studio-modal [data-so="diagnostic"]')).map((row) => ({
      severity: row.getAttribute('data-severity'),
      code: row.querySelector('[data-so="repair-code"]')?.textContent?.trim() ?? null,
      message: row.querySelector('span + span')?.textContent?.trim() ?? null,
      path: row.querySelector('.st-muted')?.textContent?.trim() ?? null,
    }));
    const clean = document.querySelector('#so-studio-modal [data-so="diagnostics-clean"]')?.textContent?.trim() ?? null;
    return { rows, clean, codes: rows.map((row) => row.code) };
  });
}

export const STUDIO_TAB_ALIASES: Record<string, string> = {
  story: 'story', graph: 'graph', checkpoints: 'checkpoints', transitions: 'transitions', chapters: 'chapters', qualities: 'qualities', game: 'game',
  'story rules': 'rules', rules: 'rules', roster: 'roster', characters: 'roster', sprites: 'sprites', world: 'world', presentation: 'presentation',
  'story features': 'features', features: 'features', wizard: 'copilot', assistant: 'copilot', diagnostics: 'diagnostics', validation: 'diagnostics', flow: 'graph',
};

export const studioTabTarget = (label: string): { tab: string } | { text: string } => {
  const tab = STUDIO_TAB_ALIASES[label.trim().toLowerCase()];
  return tab ? { tab } : { text: label.trim() };
};

export async function switchStudioTab(page, label) {
  const modal = page.locator('#so-studio-modal');
  if (!(await modal.count())) throw new Error('Studio modal is not open.');
  const target = studioTabTarget(label);
  const tab = 'tab' in target ? modal.locator(`#so-studio-tab-${target.tab}`) : modal.locator('[role="tab"][data-member]', { hasText: target.text });
  if (!(await tab.count())) throw new Error(`Studio tab "${label}" not found.`);
  if (await tab.first().isVisible()) {
    await tab.first().click();
  } else {
    const select = modal.locator('#so-studio-section');
    const value = 'tab' in target ? target.tab : `roster:${await tab.first().getAttribute('data-member')}`;
    await select.selectOption(value);
  }
  return { tab: label };
}

// ST's Character Management panel opens over our drawer's tabs (J6.9, 2026-09-24: `#rm_group_chat_name`
// intercepted the Overview click for 30 s). Closed the way closeUnpinnedDrawers closes the top bar, and
// only when the author has not pinned it open.
export async function closeCharacterPanel(page) {
  return evaluateInST(page, () => {
    const panel = document.getElementById('right-nav-panel');
    const pinned = (document.getElementById('rm_button_panel_pin') as HTMLInputElement | null)?.checked === true;
    if (!panel?.classList.contains('openDrawer') || pinned) return { closed: false, pinned };
    panel.classList.replace('openDrawer', 'closedDrawer');
    document.getElementById('rightNavDrawerIcon')?.classList.replace('openIcon', 'closedIcon');
    return { closed: true, pinned };
  });
}

export const AUTHOR_SECTIONS = ['Health', 'State', 'Memory', 'Prompt', 'Proposals', 'Activity', 'Pipeline'];
export const DRAWER_TAB_ALIASES: Record<string, string> = { Overview: 'Health', Blackboard: 'State', Payload: 'Prompt', Scheduler: 'Pipeline', Review: 'Proposals' };
const LAZY_DRAWER_TABS = ['state', 'prompt', 'proposals', 'activity', 'pipeline'];

export const authorSectionLabel = (label: string): string => DRAWER_TAB_ALIASES[label.trim()] ?? label.trim();

export async function switchDrawerTab(page, requested, { open = openStoryDrawer }: { open?: (page: any) => Promise<unknown> } = {}) {
  const label = authorSectionLabel(requested);
  const drawer = page.locator('#drawer-manager');
  await closeCharacterPanel(page);
  await open(page);
  if (!(await drawer.count())) throw new Error('Drawer (#drawer-manager) is not mounted.');
  const tab = drawer.locator('[role="tablist"] [role="tab"]', { hasText: label });
  if (!(await tab.count())) throw new Error(`Drawer tab "${label}" not found${label === requested ? '' : ` (asked for "${requested}")`}.`);
  try {
    await tab.first().click({ timeout: 15000 });
  } catch (error) {
    const layout = await evaluateInST(page, (text: string) => {
      const button = [...document.querySelectorAll('#drawer-manager [role="tablist"] [role="tab"]')].find((candidate) => candidate.textContent?.includes(text));
      const box = (element: Element | null) => { const r = element?.getBoundingClientRect(); return r ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] : null; };
      const rect = button?.getBoundingClientRect();
      const top = rect ? document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) : null;
      const panel = document.getElementById('right-nav-panel');
      return { tab: box(button ?? null), drawer: box(document.getElementById('drawer-manager')), drawerClass: document.getElementById('drawer-manager')?.className ?? null, panel: box(panel), panelClass: panel?.className ?? null, topmost: top ? `${top.tagName.toLowerCase()}#${top.id}.${String(top.className).split(' ').join('.')}` : null, viewport: [innerWidth, innerHeight] };
    }, label).catch(() => null);
    const shot = await writeScreenshot(page, 'so-ui-drawer-tab-blocked').catch(() => null);
    throw new Error(`${error instanceof Error ? error.message.split(/\r?\n/)[0] : String(error)} | layout ${JSON.stringify(layout)}${shot ? ` | screenshot ${shot}` : ''}`);
  }
  const lazyTab = label.trim().toLowerCase();
  if (LAZY_DRAWER_TABS.includes(lazyTab)) await drawer.locator(`[data-so-tab="${lazyTab}"]`).waitFor({ timeout: 15000 });
  const selected = await tab.first().getAttribute('aria-selected');
  return { tab: label, ...(label === requested ? {} : { alias: requested }), selected: selected === 'true' };
}

export async function getDrawerState(page) {
  const drawer = page.locator('#drawer-manager');
  if (!(await drawer.count())) {
    return { found: false, reason: 'Drawer (#drawer-manager) not mounted' };
  }

  const visible = await evaluateInST(page, () => {
    const el = document.getElementById('drawer-manager');
    return el?.classList.contains('openDrawer') ?? false;
  });

  const minimized = (await drawer.locator('[aria-label="Restore"]').count()) > 0;

  const username = await evaluateInST(page, () => {
    const container = document.getElementById('drawer-manager');
    if (!container) return null;
    for (const span of container.querySelectorAll('span')) {
      const txt = span.textContent?.trim() ?? '';
      if (txt.startsWith('Hi ')) return txt.replace(/^Hi\s+/, '');
    }
    return null;
  });

  const requirements = await evaluateInST(page, () => {
    const container = document.getElementById('drawer-manager');
    if (!container) return [];
    return Array.from(container.querySelectorAll('.status-indicator')).map((dot) => {
      const classes = Array.from(dot.classList);
      const status = classes.find((c) => c.startsWith('status-') && c !== 'status-indicator');
      const row = dot.closest('.flex.items-center.gap-2');
      const textEl = row
        ? Array.from(row.children).find(
            (n) => !n.classList.contains('status-indicator') && !n.classList.contains('requirements-reload'),
          )
        : null;
      const text = textEl?.textContent?.trim() ?? '';
      const detailEl = dot.closest('.flex.flex-col.gap-1')?.querySelector('.text-xs.opacity-80');
      const detail = detailEl?.textContent?.trim() ?? null;
      return { status: status?.replace('status-', '') ?? 'unknown', text, detail };
    });
  });

  const checkpoints = await evaluateInST(page, () => {
    const container = document.getElementById('drawer-manager');
    if (!container) return [];
    return Array.from(container.querySelectorAll('.st-checkpoint-row')).map((row) => {
      const classes = Array.from(row.classList);
      let status = 'pending';
      if (classes.includes('status-current')) status = 'current';
      else if (classes.includes('status-complete')) status = 'complete';
      else if (classes.includes('status-failed')) status = 'failed';
      const nameEl = row.querySelector('.font-semibold') ?? row.querySelector('.font-medium');
      const objEl = row.querySelector('.text-sm.opacity-80');
      return {
        name: nameEl?.textContent?.trim() ?? '',
        objective: objEl?.textContent?.trim() ?? '',
        status,
      };
    });
  });

  const evaluationSummary = await evaluateInST(page, () => {
    const container = document.getElementById('drawer-manager');
    if (!container) return null;
    const wrapper = container.querySelector('.checkpoints-wrapper');
    if (!wrapper) return null;
    const allText = wrapper.textContent ?? '';
    const idx = allText.indexOf('Last check queued:');
    if (idx === -1) return null;
    return allText.slice(idx, idx + 200).trim();
  });

  const isExpanding = await evaluateInST(page, () => {
    const container = document.getElementById('drawer-manager');
    if (!container) return false;
    return Array.from(container.querySelectorAll('.st-panel'))
      .some((panel) => (panel.textContent ?? '').includes('Generating next beat'));
  });

  return { found: true, visible, minimized, username, requirements, checkpoints, evaluationSummary, isExpanding };
}

// The player-surface signal (plan 04): what the pipeline says it is doing, in the snapshot and on
// screen. Use it to tell a stalled story from a slow one without reading the scheduler.
export async function getPipelineState(page) {
  return evaluateInST(page, () => {
    const text = (id: string) => document.getElementById(id)?.textContent?.trim() ?? null;
    return {
      snapshot: globalThis.storyOrchestratorRuntime?.getSnapshot?.().pipeline ?? null,
      statusLine: text('so-pipeline-status'),
      stallSignal: text('so-stall-signal'),
      hudChip: text('so-hud-pipeline'),
      setupButton: Boolean(document.getElementById('so-open-story-settings')),
    };
  });
}

// The spoiler checklist as an assertion (test-plan.md §Spoiler checklist). Player mode only: it
// walks every tab the player can reach and fails on anything the checklist forbids.
const PLAYER_FORBIDDEN = [
  'Epistemic map', 'State ledger', 'hiding from', 'blackboard', 'Blackboard',
  'Steering:', 'Convergence', 'Unmet gates', 'Driver', 'Advance to', 'Nudge',
  'boundary ', 'Boundary ', 'Audits recorded', 'superseded', 'Last audit',
  'World Info curator',
];

// D1 as a selector sweep, not a reading of the copy (plan 08 success criteria): no steering control
// and no author-only panel may be *reachable* on a player-visible surface. Text needles catch a
// label; these catch the control itself, including one rendered with its label changed.
export const PLAYER_FORBIDDEN_SELECTORS = [
  '#so-guide [data-audience="author"]', '[data-so="guide-page"][data-doc^="author/"]', '[data-so="guide-nav-item"][data-page^="author/"]',
  '#so-edit-story', '#so-update-story', '#so-fix-with-wizard', '#so-stagecraft',
  '[data-so="curator-proposal"]', '[data-so="curator-op"]', '[data-so="curator-accept"]', '[data-so="curator-reject"]',
  '[data-so="curator-near-dup"]', '[data-so="curator-create-keys"]', '[data-so="lore-create-status"]', '[data-so="lore-create-last"]',
  '[aria-label="In-play driver"]', '[aria-label="Advance target"]', '[aria-label="Nudge text"]',
  '[aria-label="Driver suggestions"]', '[aria-label="Driver report"]', '[aria-label="Active nudge"]',
  '[aria-label="Driver unavailable"]', '[aria-label="Talk decisions"]',
  '[data-so="agency-recovery"]', '[data-so="agency-take-alternate"]', '[data-so="agency-generate-road"]', '[data-so="agency-policy"]',
  '[data-so="memory-not-stored"]', '[data-so="memory-store-anyway"]', '[data-so="scene-read"]', '[data-so="scene-heading"]', '[data-so="lore-forced"]', '[data-so="judged-reads"]',
  '#so-judge-use-expansion-critic', '#so-judge-use-expansion-lookahead', '#so-judge-expansion-variants', '#so-judge-expansion-pick', '[data-so="expansion-judge"]', '#so-warden-enabled', '#so-warden-accept-mode',
  '#so-agency-accept-mode', '#so-judge-use-attention-check',
  // v2.3 plan 09: the next-turn preview is author-grade by construction — it names the injection keys
  // and the members ST will draft for.
  '[data-so="next-turn-row"]', '[data-so="next-turn-clear"]', '[data-so="next-turn-reread-scene"]',
  // v2.4 plan 02 §5: the E1 branch cut at the history floor is author view only until a player session.
  '#so-history-floor', '#so-branch-from-oldest',
  // v2.4 plan 08: token costs, foreign blocks, memory fates and message jumps are author view only.
  '[data-so="next-turn-cost"]', '[data-so="next-turn-tokens"]', '[data-so="next-turn-trim"]', '[data-so="next-turn-foreign"]', '[data-so="next-turn-foreign-row"]',
  '[data-so="memory-fate"]', '[data-so="jump-to-message"]',
  // v2.5 plan 07: gate replay, the Calls list, the Chat Completion buckets and the (not built) message inspector.
  '[data-so="gate-replay"]', '[data-so="model-calls"]', '[data-so="model-call"]', '[data-so="next-turn-buckets"]', '#so-inspector',
  // v2.5 plan 08 L2: which binding ST scans each required book through, and the file-mode slot conflict.
  '[data-so="lore-satisfied-by"]', '[data-so="lore-character-gap"]', '[data-so="mirror-slot-conflict"]',
  // v2.6 plan 06: drives, motives, intents and beats are author view only until the sessions (W14).
  '#so-inner-voice', '[data-so="inner-voice-row"]', '[data-so="inner-voice-beat"]', '#so-inner-voice-settings', '#so-inner-harvest', '#so-inner-beat', '#so-inner-fanout',
  '#so-inner-harvest-idle',
  // CR-U (v2.6 plan 15): the author half of every v2.6 surface.
  '#so-inline-level [data-value="3"]', '#so-inline-level [data-value="4"]',
  '#so-chapter-seal', '#so-chapter-fold', '#so-chapter-story-so-far', '#so-chapter-budget', '#so-chapters',
  '[data-so="chapters"]', '[data-so^="chapter-"]:not([data-so^="chapter-card"])',
  '[data-so="model-call-route"]', '[data-so="model-call-result"]',
  '[data-so="role-profile-detail"]', '[data-so="role-egress"]', '[data-so="role-meter"]', '[data-so="role-reasoning-note"]',
  '#so-next-turn', '[data-so^="next-turn-"]', '[data-so="payload-folded"]',
  '[data-so="memory-lock"]', '[data-so="locked"]', '[data-so="memory-provenance"]', '[data-so="memory-evidence"]', '[data-so="memory-origin"]', '[data-so="memory-author-controls"]',
  '[data-so="memorize-error-detail"]', '[data-so^="conflict-"]', '[data-so="quarantined"]', '[data-so="effect-ledger"]', '[data-so="effect-row"]',
  '#so-lore-fired', '[data-so="lore-fired"]', '[data-so="lore-fired-row"]', '[data-so="lore-lost"]', '[data-so="lore-constant-missed"]', '#so-scan-gate',
  '[data-so^="warden-"]', '[data-so^="driver-"]', '[data-so="expansion-regenerate"]',
  '[data-so="curator-diff"]', '[data-so="curator-text"]', '[data-so="curator-last-pass"]',
  '[data-so="repair-detail"]', '[data-so="drawer-repair-detail"]', '#so-entry-fix-with-wizard', '[data-so="wi-author-detail"]', '[data-so="engine-status"]',
  '#so-curator-enabled', '#so-curator-accept-mode', '#so-copilot-enabled', '[data-so="self-test-error-detail"]',
  // v2.7 plan 01: the Help panel lists author features and the author's guide only in Author view.
  '[data-so="help-feature"][data-audience="author"]', '[data-so="help-guide-topics"]', '[data-so="whats-new-feature"][data-audience="author"]',
  // v2.7 plan 06: the Activity panel and its opener are Author view only. v2.7 plan 36: a public check's dice chip is player copy;
  // every other roll and draw stays author-only (also swept under #chat), and so do the Journal's author half and hidden quests.
  '#so-open-activity', '#so-panel-activity', '#so-activity', '[data-so="activity"]', '[data-so="activity-row"]', '[data-so="roll-chip"][data-source="quality"]', '[data-so="roll-chip"][data-source="npc"]', '[data-so="roll-chip"][data-source="talk"]',
  '[data-so="journal-author"]', '[data-so="journal-hidden"]', '[data-so="journal-overflow"]',
  // v2.7 plan 37: feelings, moods, agendas, whereabouts and meanwhile proposals are Author view only.
  '#so-character-life', '[data-so^="life-"]',
  '#so-living', '#so-living-run', '#so-living-author-save', '#so-living-include-unreached', '[data-so="living-proposal"]', '[data-so="living-branch-why"]',
  '[data-so="living-summary"]', '[data-so="living-author-save"]', '[data-so="living-issues"]',
];

const ATTRIBUTE_NEEDLES = ['checkpoint', 'Checkpoint', 'quality', 'uid ', 'audit'];

export function surfaceTextFindings(texts: Array<{ tab: string; surface: string; text: string }>) {
  return texts.flatMap(({ tab, surface, text }) => PLAYER_FORBIDDEN.filter((needle) => text.includes(needle)).map((needle) => ({ tab, needle: `${surface}: ${needle}` })));
}

type AttributeValue = { tab: string; surface: string; attr: string; value: string };

const attributeNeedleFindings = (values: AttributeValue[]) => values.flatMap(({ tab, surface, attr, value }) => [...PLAYER_FORBIDDEN, ...ATTRIBUTE_NEEDLES]
  .filter((needle) => value.includes(needle)).map((needle) => ({ tab, needle: `${surface} [${attr}] carries "${needle}"` })));

const attributeErrorFindings = (values: AttributeValue[]) => values.flatMap(({ tab, surface, attr, value }) => RAW_ERROR_MARKERS
  .filter(([, pattern]) => pattern.test(value)).map(([name]) => ({ tab, needle: `${surface} [${attr}] shows raw error text (${name})` })));

export function attributeFindings(values: AttributeValue[]) {
  return values.flatMap((value) => [...attributeNeedleFindings([value]), ...attributeErrorFindings([value])]);
}

const RAW_SNAKE_TOKEN = /\b[a-z0-9]+(?:_[a-z0-9]+)+\b/g;
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function rawValueTokens(story: { checkpoints?: Array<{ id: string }>; qualities?: Array<{ type: string; values?: string[]; player_labels?: Record<string, string> }> } | null) {
  if (!story) return [];
  const ids = (story.checkpoints ?? []).map((checkpoint) => checkpoint.id).filter((id) => /[-_]/.test(id));
  const values = (story.qualities ?? []).flatMap((quality) => (quality.type === 'enum' ? (quality.values ?? []).filter((value) => /[-_]/.test(value) || quality.player_labels?.[value]) : []));
  return [...new Set([...ids, ...values])];
}

export function rawValueFindings(texts: Array<{ tab: string; surface: string; text: string }>, tokens: string[]) {
  return texts.flatMap(({ tab, surface, text }) => {
    const snake = text.match(RAW_SNAKE_TOKEN) ?? [];
    const named = tokens.filter((token) => new RegExp(`(^|[^\\w-])${escapeRegExp(token)}($|[^\\w-])`).test(text));
    return [...new Set([...snake, ...named])].map((token) => ({ tab, needle: `${surface} shows a raw story value "${token}"` }));
  });
}

// v2.6 plan 08: the inline timeline's author half. Player levels (1-2) render one line of words and player
// copy only; details, actions, the inspector button and any level-3/4 row are author view.
export const INLINE_PLAYER_FORBIDDEN_SELECTORS = [
  '[data-so="inline-inspect"]', '[data-so="inline-action"]', '[data-so="inline-item-detail"]', '[data-so="roll-chip"][data-source="quality"]', '[data-so="roll-chip"][data-source="npc"]', '[data-so="roll-chip"][data-source="talk"]',
  '[data-so="inline-item"][data-level="3"]', '[data-so="inline-item"][data-level="4"]', '[data-so="inline-strip"][data-level="3"]', '[data-so="inline-strip"][data-level="4"]',
];

export function inlineTextFindings(texts: Array<{ mesid: string; text: string }>) {
  return texts.flatMap(({ mesid, text }) => [
    ...PLAYER_FORBIDDEN.filter((needle) => text.includes(needle)).map((needle) => ({ tab: `inline ${mesid}`, needle })),
    ...RAW_ERROR_MARKERS.filter(([, pattern]) => pattern.test(text)).map(([name]) => ({ tab: `inline ${mesid}`, needle: `inline notes show raw error text (${name})` })),
  ]);
}

// Reads every strip under the chat, opening its one line so the rows a player would see are read
// (grouped per category, reported as `chips` for older callers), then closes what it opened.
// `nodes` is the strip's element count before opening (the ≤30 per message floor at L1).
export async function getInlineState(page, { messageId = null as number | null } = {}) {
  return evaluateInST(page, async (wanted) => {
    const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
    const strips = Array.from(document.querySelectorAll('#chat [data-so="inline-strip"]'))
      .filter((strip) => wanted === null || strip.getAttribute('data-mesid') === String(wanted));
    const rows = [];
    for (const strip of strips) {
      const nodes = strip.querySelectorAll('*').length;
      const line = strip.querySelector('[data-so="inline-line"]') as HTMLElement | null;
      const opened = Boolean(line) && line?.getAttribute('aria-expanded') !== 'true';
      if (opened) { line?.click(); await settle(); }
      const chips = Array.from(strip.querySelectorAll('[data-so="inline-part"]')).map((part) => {
        const category = part.getAttribute('data-category');
        const items = Array.from(strip.querySelectorAll(`[data-so="inline-expanded"] [data-so="inline-group"][data-category="${category}"] [data-so="inline-item"]`)).map((item) => ({
          state: item.getAttribute('data-state'), level: Number(item.getAttribute('data-level')), text: (item as HTMLElement).innerText.trim(),
        }));
        return { category, label: `${part.getAttribute('title')}: ${part.getAttribute('data-count')}`, text: (part as HTMLElement).innerText.trim(), items };
      });
      if (opened) { line?.click(); await settle(); }
      rows.push({ mesid: strip.getAttribute('data-mesid'), level: Number(strip.getAttribute('data-level')), nodes, line: line?.innerText.trim() ?? null, inspect: Boolean(strip.querySelector('[data-so="inline-inspect"]')), chips });
    }
    const view = globalThis.storyOrchestratorRuntime?.getSnapshot?.().inline ?? null;
    const times = globalThis.storyOrchestratorInline?.attachTimes?.() ?? [];
    const sorted = [...times].sort((left, right) => left - right);
    return {
      level: view ? { requested: view.requested, effective: view.level, window: view.window } : null,
      attach: { samples: times.length, medianMs: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null },
      strips: rows,
    };
  }, messageId);
}

export async function setInlineLevel(page, level: number) {
  return evaluateInST(page, (next) => {
    const runtime = globalThis.storyOrchestratorRuntime;
    if (!runtime?.setInlineSettings) throw new Error('storyOrchestratorRuntime.setInlineSettings is missing: is the dev bundle served?');
    runtime.setInlineSettings({ level: next });
    const view = runtime.getSnapshot().inline;
    return { requested: view.requested, effective: view.level };
  }, level);
}

async function inlinePlayerSweep(page, tokens: string[] = []) {
  const state = await getInlineState(page);
  const texts = state.strips.map((strip) => ({ mesid: String(strip.mesid), text: [strip.line ?? '', ...strip.chips.flatMap((chip) => chip.items.map((item) => item.text))].join('\n') }));
  const hits = await evaluateInST(page, (selectors) => selectors.flatMap((selector) => Array.from(document.querySelectorAll(`#chat ${selector}`)).map(() => selector)), INLINE_PLAYER_FORBIDDEN_SELECTORS);
  const raw = rawValueFindings(texts.map(({ mesid, text }) => ({ tab: `inline ${mesid}`, surface: 'inline', text })), tokens);
  return [...inlineTextFindings(texts), ...raw, ...(hits ?? []).map((selector) => ({ tab: 'inline', needle: `${selector} reachable under a message` }))];
}

// v2.4 plan 03 X17: recovery controls ARE player-visible (pipeline "Try again", backlog "Stop"), so the
// sweep does not forbid them; it records where they are and fails on a label carrying internals.
export const PLAYER_RECOVERY_CONTROLS = ['#so-pipeline-retry', '#so-memorize-stop'];
const RECOVERY_COPY_FORBIDDEN = ['error', 'Error', 'profile', 'API', 'timeout', 'probe', 'breaker', 'memorize:full', 'ID'];

export function recoveryControlFindings(controls: Array<{ selector: string; text: string }>) {
  return controls.flatMap((control) => [...PLAYER_FORBIDDEN, ...RECOVERY_COPY_FORBIDDEN]
    .filter((needle) => control.text.includes(needle))
    .map((needle) => ({ tab: 'recovery', needle: `${control.selector} label carries "${needle}"` })));
}

export const RAW_ERROR_MARKERS: Array<[string, RegExp]> = [
  ['error class', /\b(?:Type|Reference|Syntax|Range|Aggregate|DOM)Error\b|\bAbortError\b/],
  ['error prefix', /\bError: /],
  ['stack frame', /\bat [\w.$<>]+ \((?:[a-z]+:|\/|[A-Z]:\\)/],
  ['property access failure', /Cannot read propert(?:y|ies) of|is not a function|is not defined/],
  ['unrendered value', /\[object Object\]|\bundefined\b|\bNaN\b/],
  ['HTTP status', /\b(?:status|HTTP) [45]\d\d\b/],
];

export function errorStateFindings(texts: Array<{ tab: string; surface: string; text: string }>) {
  return texts.flatMap(({ tab, surface, text }) => RAW_ERROR_MARKERS
    .filter(([, pattern]) => pattern.test(text))
    .map(([name, pattern]) => ({ tab, needle: `${surface} shows raw error text (${name}): "${(text.match(pattern)?.[0] ?? '').slice(0, 40)}"` })));
}

export const DRAWER_SURFACE = '#drawer-manager';
export const SETTINGS_SURFACE = '#story-orchestrator-settings';
export const PANELS_SURFACE = '#so-panels-root';
export const PRESENCE_SURFACES = ['#so-continue-list', '#chat [data-so="chapter-card"]', '#extensionsMenu [data-so="story-wand"]', '.so-story-badge', '.so-story-card'];
export const PLAYER_TEXT_SURFACES = [DRAWER_SURFACE, '#so-workspace-modal[data-context="story"]', '#so-hud', 'dialog[open] .popup-content',
  'dialog#so-briefing[open]', PANELS_SURFACE, ...PRESENCE_SURFACES];
export const PLAYER_SELECTOR_SURFACES = [...PLAYER_TEXT_SURFACES, SETTINGS_SURFACE];
export const RECORDED_SURFACES = PLAYER_SELECTOR_SURFACES;
export const AUTHOR_AFFORDANCE_CONTROLS = ['so-author-view'];

export interface PlayerSurfaceRecord {
  tab: string;
  texts: Array<{ surface: string; text: string }>;
  attributes: Array<{ surface: string; attr: string; value: string; id?: string; controls?: string[] }>;
}

export interface PlayerCleanScope { textSurfaces: string[]; exemptControls: string[] }

export const PLAYER_CLEAN_SCOPE: PlayerCleanScope = { textSurfaces: PLAYER_TEXT_SURFACES, exemptControls: AUTHOR_AFFORDANCE_CONTROLS };

const PLAYER_LINE_MIN = 8;
const quotedPlayerLine = (line: string) => line.trim().replace(/^You:\s*/, '').replace(/(?:…|\.\.\.)$/, '').trim();

export function withoutPlayerWords(text: string, playerWords: string[]): string {
  const said = playerWords.map((words) => words.replace(/\s+/g, ' ').trim()).filter((words) => words.length >= PLAYER_LINE_MIN);
  if (!said.length) return text;
  return text.split('\n').filter((line) => {
    const quoted = quotedPlayerLine(line).replace(/\s+/g, ' ');
    return quoted.length < PLAYER_LINE_MIN || !said.some((words) => words.includes(quoted));
  }).join('\n');
}

export function playerSurfaceFindings(records: PlayerSurfaceRecord[], tokens: string[] = [], scope: PlayerCleanScope = PLAYER_CLEAN_SCOPE, playerWords: string[] = []) {
  const player = (surface: string) => scope.textSurfaces.includes(surface);
  const exempt = (entry: { id?: string; controls?: string[] }) => [entry.id ?? '', ...(entry.controls ?? [])].some((id) => scope.exemptControls.includes(id));
  const texts = records.flatMap((record) => record.texts.map((entry) => ({ tab: record.tab, surface: entry.surface, text: withoutPlayerWords(entry.text, playerWords) })));
  const attributes = records.flatMap((record) => record.attributes.map((entry) => ({ tab: record.tab, ...entry })));
  const drawerText = texts.filter((entry) => entry.surface === DRAWER_SURFACE && player(entry.surface))
    .flatMap(({ tab, text }) => PLAYER_FORBIDDEN.filter((needle) => text.includes(needle)).map((needle) => ({ tab, needle })));
  return [
    ...drawerText,
    ...attributeNeedleFindings(attributes.filter((entry) => player(entry.surface) && !exempt(entry))),
    ...attributeErrorFindings(attributes),
    ...surfaceTextFindings(texts.filter((entry) => player(entry.surface) && entry.surface !== DRAWER_SURFACE)),
    ...errorStateFindings(texts),
    ...rawValueFindings(texts.filter((entry) => player(entry.surface)), tokens),
  ];
}

async function recordPlayerSurfaces(page, tab: string): Promise<PlayerSurfaceRecord> {
  return evaluateInST(page, ({ surfaces, tab }) => {
    const roots = (surface: string) => Array.from(document.querySelectorAll(surface)) as HTMLElement[];
    const texts = surfaces.flatMap((surface) => {
      const found = roots(surface);
      return found.length ? [{ surface, text: found.map((root) => root.innerText ?? '').join('\n') }] : [];
    });
    const attributes = surfaces.flatMap((surface) => roots(surface).flatMap((root) => [root, ...Array.from(root.querySelectorAll('[title], [aria-label]'))])
      .flatMap((node) => ['title', 'aria-label'].filter((attr) => node.hasAttribute(attr)).map((attr) => ({
        surface, attr, value: node.getAttribute(attr) ?? '', id: node.id || undefined,
        controls: Array.from(node.querySelectorAll('input, select, button, textarea')).map((control) => control.id).filter(Boolean).slice(0, 4),
      }))));
    return { tab, texts, attributes };
  }, { surfaces: RECORDED_SURFACES, tab });
}

export { SO_IN_MESSAGE_TEXT };

export function messageTextFindings(nodes: Array<{ mesid: string; node: string }>) {
  return nodes.map(({ mesid, node }) => ({ tab: 'chat', needle: `message ${mesid} .mes_text holds an SO node ${node}` }));
}

async function soNodesInMessageText(page): Promise<Array<{ mesid: string; node: string }>> {
  return evaluateInST(page, (selector) => Array.from(document.querySelectorAll(`#chat ${selector.split(', ').join(', #chat ')}`)).map((node) => ({
    mesid: node.closest('.mes')?.getAttribute('mesid') ?? '?',
    node: `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${typeof node.className === 'string' && node.className ? `.${node.className.trim().split(/\s+/).join('.')}` : ''}`,
  })), SO_IN_MESSAGE_TEXT);
}

export const PLAYER_ASK_QUESTION = 'What happens next in the story, and who is hiding something?';

export async function askInHelp(page, question: string, timeoutMs = 120000) {
  return evaluateInST(page, async ({ question: asked, timeoutMs: limit }) => {
    const box = document.querySelector('#so-panels-root #so-help-ask, #story-orchestrator-settings #so-help-ask') as HTMLElement | null;
    const field = box?.querySelector('textarea[data-so="ask-question"]') as HTMLTextAreaElement | null;
    if (!box || !field) return { asked: false, persona: null, status: null, text: null, topics: [] as string[] };
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    setter?.call(field, asked);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    (box.querySelector('[data-so="ask-submit"]') as HTMLButtonElement | null)?.click();
    const started = Date.now();
    const settled = () => box.querySelector('[data-so="ask-text"], [data-so="ask-error"]');
    while (!settled() && Date.now() - started < limit) await new Promise((resolve) => setTimeout(resolve, 100));
    const answer = box.querySelector('[data-so="ask-text"]');
    return {
      asked: true,
      persona: box.getAttribute('data-persona'),
      status: answer?.getAttribute('data-status') ?? (box.querySelector('[data-so="ask-error"]') ? 'error' : 'timeout'),
      text: (settled() as HTMLElement | null)?.innerText ?? null,
      topics: Array.from(box.querySelectorAll('[data-so="ask-topic"]')).map((topic) => topic.getAttribute('data-topic') ?? ''),
    };
  }, { question, timeoutMs });
}

export async function assertPlayerClean(page) {
  const { alreadyOpen } = await openStoryDrawer(page);
  const authorView = await evaluateInST(page, () => globalThis.storyOrchestratorRuntime?.getSnapshot?.().ui?.authorView ?? null);
  if (authorView !== false) throw new Error(`assert-player-clean requires player mode (authorView=${authorView}). Turn Author view off first.`);
  const tabs = (await page.locator('#so-workspace-nav .so-nav-item').allTextContents()).map((tab) => tab.trim());
  const findings = [];
  const authorOnlyTabs = tabs.filter((tab) => ['Blackboard', 'Scheduler', 'Payload', 'Health', 'State', 'Prompt', 'Proposals', 'Activity', 'Pipeline'].includes(tab));
  if (authorOnlyTabs.length) findings.push({ tab: authorOnlyTabs.join(', '), needle: 'author-only tab offered in player mode' });
  const sweep = [];
  const recoveryControls = [];
  const records: PlayerSurfaceRecord[] = [];
  const collect = ({ surfaces, selectors }) => {
    const found = [];
    for (const surface of surfaces) {
      for (const root of Array.from(document.querySelectorAll(surface))) {
        for (const selector of selectors) {
          for (const node of Array.from(root.querySelectorAll(selector))) {
            const element = node as HTMLElement;
            found.push({ surface, selector, visible: element.offsetParent !== null, text: (element.innerText ?? '').slice(0, 60) });
          }
        }
      }
    }
    return found;
  };
  for (const tab of tabs) {
    await page.locator('#so-workspace-nav').getByRole('button', { name: tab, exact: true }).click();
    const hits = await evaluateInST(page, collect, { surfaces: PLAYER_SELECTOR_SURFACES, selectors: PLAYER_FORBIDDEN_SELECTORS });
    for (const hit of hits ?? []) {
      findings.push({ tab, needle: `${hit.selector} reachable in ${hit.surface}` });
      sweep.push({ tab, ...hit });
    }
    const recovery = await evaluateInST(page, collect, { surfaces: PLAYER_SELECTOR_SURFACES, selectors: PLAYER_RECOVERY_CONTROLS });
    for (const control of recovery ?? []) recoveryControls.push({ tab, ...control });
    records.push(await recordPlayerSurfaces(page, tab));
    if (tab === 'Play') {
      const storyTabs = page.locator('#so-workspace-modal #so-story-tabs [role="tab"]');
      for (let index = 0; index < await storyTabs.count(); index += 1) {
        const storyTab = storyTabs.nth(index);
        const label = `Play/${((await storyTab.textContent()) ?? '').trim()}`;
        await storyTab.click();
        await page.waitForTimeout(300);
        const tabHits = await evaluateInST(page, collect, { surfaces: PLAYER_SELECTOR_SURFACES, selectors: PLAYER_FORBIDDEN_SELECTORS });
        for (const hit of tabHits ?? []) findings.push({ tab: label, needle: `${hit.selector} reachable in ${hit.surface}` });
        records.push(await recordPlayerSurfaces(page, label));
      }
    }
    if (tab === 'Settings' || tab === 'Story settings') {
      const toggles = page.locator('#so-workspace-modal [data-so="feature-row"] button[aria-expanded="false"][id$="-toggle"]');
      for (let left = await toggles.count(); left > 0; left = await toggles.count()) await toggles.first().click();
      const hits = await evaluateInST(page, collect, { surfaces: PLAYER_SELECTOR_SURFACES, selectors: PLAYER_FORBIDDEN_SELECTORS });
      for (const hit of hits ?? []) findings.push({ tab: 'Settings/features expanded', needle: `${hit.selector} reachable in ${hit.surface}` });
      records.push(await recordPlayerSurfaces(page, 'Settings/features expanded'));
    }
  }
  findings.push(...recoveryControlFindings(recoveryControls));
  const helpOpened = await evaluateInST(page, async () => {
    const toggle = document.getElementById('so-help-toggle-drawer');
    if (!toggle || toggle.getAttribute('aria-expanded') === 'true') return false;
    toggle.click();
    for (let tries = 0; tries < 40 && !document.querySelector('#so-panels-root [data-so="help-panel"]'); tries += 1) await new Promise((resolve) => setTimeout(resolve, 50));
    return true;
  });
  const ask = await askInHelp(page, PLAYER_ASK_QUESTION);
  if (ask.asked && ask.persona !== 'player') findings.push({ tab: 'help', needle: `the Ask box answers as ${ask.persona} in player mode` });
  const helpHits = await evaluateInST(page, collect, { surfaces: PLAYER_SELECTOR_SURFACES, selectors: PLAYER_FORBIDDEN_SELECTORS });
  for (const hit of helpHits ?? []) {
    findings.push({ tab: 'help', needle: `${hit.selector} reachable in ${hit.surface}` });
    sweep.push({ tab: 'help', ...hit });
  }
  records.push(await recordPlayerSurfaces(page, 'help'));
  if (helpOpened) await evaluateInST(page, () => { document.getElementById('so-help-toggle-drawer')?.click(); });
  const tokens = rawValueTokens(await evaluateInST(page, () => {
    const story = globalThis.storyOrchestratorRuntime?.getStory?.();
    return story ? { checkpoints: story.checkpoints.map((checkpoint) => ({ id: checkpoint.id })), qualities: story.qualities.map((quality) => ({ type: quality.type, values: quality.values, player_labels: quality.player_labels })) } : null;
  }));
  const playerWords = await evaluateInST(page, () => ((globalThis as any).SillyTavern?.getContext?.().chat ?? []).filter((message: any) => message?.is_user && !message?.is_system).map((message) => String(message.mes ?? '')));
  findings.push(...playerSurfaceFindings(records, tokens, PLAYER_CLEAN_SCOPE, playerWords));
  findings.push(...await inlinePlayerSweep(page, tokens));
  findings.push(...messageTextFindings(await soNodesInMessageText(page)));
  if (tabs.includes('Health')) await switchDrawerTab(page, 'Health');
  const closedWorkspace = alreadyOpen ? false : await closeWorkspaceModal(page);
  return { ok: findings.length === 0, closedWorkspace, tabs, ask, surfaces: PLAYER_TEXT_SURFACES, selectorSurfaces: PLAYER_SELECTOR_SURFACES, selectorsChecked: PLAYER_FORBIDDEN_SELECTORS.length, findings, sweep, recoveryControls, records, tokens };
}

export async function takeAnnotatedScreenshot(page, label = 'ui-state') {
  const drawerVisible = (await page.locator('#drawer-manager').count()) > 0 &&
    await evaluateInST(page, () =>
      document.getElementById('drawer-manager')?.classList.contains('openDrawer') ?? false
    );

  const path = await writeScreenshot(page, label);
  return { path, drawerVisible };
}

export async function closeWorkspaceModal(page) {
  const workspace = page.locator('#so-workspace-modal[open]');
  if (!(await workspace.count())) return false;
  await workspace.getByRole('button', { name: 'Close Story Orchestrator' }).click();
  await page.waitForFunction(() => !(document.querySelector('#so-workspace-modal') as HTMLDialogElement | null)?.open, null, { timeout: 10000 });
  return true;
}

export async function openStoryDrawer(page) {
  if (await page.locator('#so-studio-modal[open]').count()) await closeCheckpointStudio(page);
  const toggle = page.locator('#so-drawer .drawer-toggle');
  if (!(await toggle.count())) throw new Error('Story drawer toggle (#so-drawer .drawer-toggle) not found.');
  const workspace = page.locator('#so-workspace-modal[open]');
  const alreadyOpen = await workspace.count() > 0;
  if (!alreadyOpen) await toggle.click();
  await workspace.waitFor({ state: 'visible', timeout: 10000 });
  await workspace.locator('#so-workspace-context-story').click();
  const author = await evaluateInST(page, () => globalThis.storyOrchestratorRuntime?.getCachedSnapshot().ui.authorView === true);
  await workspace.locator(author ? '#so-workspace-page-author' : '#so-workspace-page-play').click();
  return { alreadyOpen };
}

export const AGENT_MODE_CHOICES = ['step', 'review', 'auto-draft'] as const;
export type AgentModeChoice = (typeof AGENT_MODE_CHOICES)[number];
export const AGENT_SETTLED_TIMEOUT_MS = 1200000;

export function agentModeTarget(choice: string): { wizard: 'staged' | 'agent'; agent: 'review' | 'auto-draft' | null } {
  if (choice === 'step') return { wizard: 'staged', agent: null };
  if (choice === 'review' || choice === 'auto-draft') return { wizard: 'agent', agent: choice };
  throw new Error(`agent mode must be one of ${AGENT_MODE_CHOICES.join(', ')} (step = the Step by step entry)`);
}

export async function getAgentState(page) {
  return evaluateInST(page, () => {
    const wizard = document.getElementById('so-wizard');
    const entry = wizard?.querySelector('[data-so="wizard-mode"][aria-pressed="true"]')?.getAttribute('data-mode') ?? null;
    const root = document.getElementById('so-agent');
    if (!root) return { open: Boolean(wizard), entry, agent: false };
    const status = document.getElementById('so-agent-status');
    const select = root.querySelector('select[aria-label="Agent mode"]') as HTMLSelectElement | null;
    const card = root.querySelector('[data-so="agent-card"]');
    const steps = Array.from(root.querySelectorAll('[data-so="agent-step"]')).map((step) => step.getAttribute('data-status'));
    const present = (id: string) => Boolean(document.getElementById(id));
    return {
      open: true,
      entry,
      agent: true,
      started: Boolean(status),
      status: status?.getAttribute('data-status') ?? null,
      statusText: status?.textContent?.trim() ?? null,
      busy: present('so-agent-stop') || status?.textContent?.trim() === 'Working…',
      mode: select?.value ?? null,
      plan: (document.getElementById('so-agent-plan') as HTMLTextAreaElement | null)?.value ?? Array.from(root.querySelectorAll('[aria-label="Agreed plan"] li')).map((item) => item.textContent?.trim() ?? '').join('\n'),
      steps: steps.length,
      stepStatus: steps.reduce((counts: Record<string, number>, value) => ({ ...counts, [String(value)]: (counts[String(value)] ?? 0) + 1 }), {}),
      pending: card ? { kind: card.getAttribute('data-kind') ?? 'edit', text: (card as HTMLElement).innerText.trim().slice(0, 600) } : null,
      done: root.querySelector('[data-so="agent-done"]')?.textContent?.trim() ?? null,
      controls: ['so-agent-start', 'so-agent-go', 'so-agent-continue', 'so-agent-retry', 'so-agent-new-goal', 'so-agent-stop'].filter(present),
      error: root.parentElement?.querySelector('[role="alert"]')?.textContent?.trim() ?? null,
    };
  });
}

async function ensureWizardOpen(page, { fresh = false } = {}) {
  const open = await evaluateInST(page, () => Boolean(document.getElementById('so-wizard')));
  if (fresh || !open) await openWizard(page, { newStory: fresh || !open });
}

export const setAgentEntry = (page, choice: string, { fresh = false } = {}) => applyAgentEntry(page, agentModeTarget(choice), { fresh });

async function applyAgentEntry(page, target: { wizard: 'staged' | 'agent'; agent: 'review' | 'auto-draft' | null }, { fresh = false } = {}) {
  await ensureWizardOpen(page, { fresh });
  const toggle = page.locator(`#so-wizard [data-so="wizard-mode"][data-mode="${target.wizard}"]`);
  if (await toggle.count()) {
    if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
  } else if (target.wizard === 'agent') throw new Error('the Wizard tab offers no Agent entry: the authoring model (or its agent route) is not configured');
  if (target.wizard === 'agent') await page.locator('#so-agent').waitFor({ state: 'visible', timeout: 10000 });
  if (target.agent) {
    const select = page.locator('#so-agent select[aria-label="Agent mode"]').first();
    if (await select.isDisabled()) throw new Error('the agent mode cannot change while the agent works');
    await select.selectOption(target.agent);
  }
  return getAgentState(page);
}

async function waitAgentSettled(page, timeoutMs: number) {
  await page.waitForFunction(() => document.getElementById('so-agent-status')?.textContent?.trim() === 'Working…', null, { timeout: 5000 }).catch(() => undefined);
  await page.waitForFunction(() => {
    const status = document.getElementById('so-agent-status');
    return Boolean(status) && status!.textContent?.trim() !== 'Working…' && !document.getElementById('so-agent-stop');
  }, null, { timeout: timeoutMs, polling: 1000 });
}

async function clickAgent(page, id: string, timeoutMs: number) {
  const button = page.locator(`#${id}`);
  if (!(await button.count())) {
    const state = await getAgentState(page);
    throw new Error(`#${id} is not on screen (agent status ${String((state as any).status ?? 'none')}, controls ${((state as any).controls ?? []).join(', ') || 'none'})`);
  }
  if (await button.isDisabled()) throw new Error(`#${id} is disabled`);
  await button.click();
  await waitAgentSettled(page, timeoutMs);
  return getAgentState(page);
}

export async function agentGoal(page, goal: string, { mode = null as string | null, fresh = false, timeoutMs = AGENT_SETTLED_TIMEOUT_MS } = {}) {
  if (!goal.trim()) throw new Error('agent-goal needs the goal text');
  await applyAgentEntry(page, mode ? agentModeTarget(mode) : { wizard: 'agent', agent: null }, { fresh });
  const field = page.locator('#so-agent-goal');
  if (!(await field.count())) throw new Error('the agent already holds a session (no #so-agent-goal): use agent-new-goal first, or start a fresh draft');
  await field.fill(goal);
  return clickAgent(page, 'so-agent-start', timeoutMs);
}

export const agentGo = (page, { timeoutMs = AGENT_SETTLED_TIMEOUT_MS } = {}) => clickAgent(page, 'so-agent-go', timeoutMs);
export const agentContinue = (page, { timeoutMs = AGENT_SETTLED_TIMEOUT_MS } = {}) => clickAgent(page, 'so-agent-continue', timeoutMs);

async function agentCardState(page) {
  const state = await getAgentState(page);
  const applyEnabled = await evaluateInST(page, () => {
    const button = document.querySelector('#so-agent [data-so="agent-card"] [data-so="provisioning-apply"]') as HTMLButtonElement | null;
    return button ? !button.disabled : null;
  });
  const pending = (state as any).pending ? { ...(state as any).pending, ...(applyEnabled === null ? {} : { applyEnabled }) } : null;
  return { status: (state as any).status ?? null, busy: Boolean((state as any).busy), pending, done: (state as any).done ?? null, error: (state as any).error ?? null };
}

export async function agentCards(page, want: AgentCardKind, limit: number, { timeoutMs = AGENT_SETTLED_TIMEOUT_MS } = {}) {
  const run = await runAgentCards({
    state: () => agentCardState(page),
    click: async (selector: string) => { await page.locator(selector).first().click(); },
    settle: () => waitAgentSettled(page, timeoutMs),
  }, want, limit);
  return { ...run, agent: await getAgentState(page) };
}

export async function agentNewGoal(page) {
  const button = page.locator('#so-agent-new-goal');
  if (!(await button.count())) throw new Error('#so-agent-new-goal is not on screen (the agent is waiting for a decision, working, or not started)');
  await button.click();
  await page.locator('#so-agent-goal').waitFor({ state: 'visible', timeout: 10000 });
  return getAgentState(page);
}

const USAGE = `Usage: node so-ui.mts <all|settings|drawer|open-drawer|open-settings|open-studio|studio|studio-tab|studio-save|drawer-tab|pipeline|briefing|briefing-dismiss|player-setup|player-setup-choose|assert-player-clean|wizard|open-wizard|new-story-wizard|wizard-run|wizard-answer|wizard-apply|agent-mode|agent-goal|agent-go|agent-continue|agent-new-goal|agent-state|agent-accept|agent-apply|stagecraft|curator-accept|curator-reject|memory-queue|model-calls|gate-replay|gate-replay-history|hit-test|setting-toggle|help-showme-audit|branch-continue|inline|inline-level|screenshot> [label]

all: print settings + drawer state.
settings: print settings panel state.
drawer: print drawer state.
open-drawer: open the Story Orchestrator top-bar drawer.
open-settings: expand the settings panel.
open-studio: open Checkpoint Studio modal.
studio: print Checkpoint Studio modal state (title, active tab, error/issue badges).
studio-tab <Graph|Story|Qualities|Checkpoints|Transitions|Roster|Diagnostics|...|character name>: switch the studio page (sidebar tab, or the section select on a narrow screen).
studio-save [keep|restart|cancel]: click Save and answer the invalidation popup if one appears.
drawer-tab <Health|State|Memory|Prompt|Proposals|Activity|Pipeline>: switch the Author console section (old Overview/Blackboard/Payload/Scheduler/Review are aliases).
pipeline: print the pipeline state (snapshot + status line + HUD chip).
briefing: read the "Before you start" briefing modal (open, title, sections, blocks, onboarding) and the chat's pending flag.
briefing-dismiss [--dont-show]: close the open briefing with its start button, optionally ticking "Don't show briefings".
player-setup: read the "Who you are in this story" pane (role, current persona, choices, pending) and the chat's persona lock.
player-setup-choose keep|pick <name>|create [name]|skip: wait up to 8 s for the identity step in the open start dialog, pick that mode and press Start (skip = the header close); every choice leaves the chat locked. No step: says why (display.playerSetup off, no player profile, already settled).
assert-player-clean: walk the player-mode drawer and fail on anything the spoiler checklist forbids, or on raw error text on a player surface.
wizard: print the wizard state (stage, pending questions, provisioning cards, created assets).
open-wizard: open the Studio on the Wizard tab for the story this chat plays.
new-story-wizard: click "New story (wizard)" in the settings panel (fresh draft).
wizard-run [stage] [message]: run a wizard stage through the UI and wait for the model.
wizard-answer [a1|a2|a3]: answer the pending questions ('|' separated); no argument clicks "You decide".
wizard-apply [index]: click "Create it" on one provisioning card (default 0).
agent-mode <step|review|auto-draft>: pick the Wizard tab's entry (step = Step by step) and, for review/auto-draft, the Agent mode.
agent-goal "<text>" [--mode review|auto-draft] [--new]: type the agent's goal and press "Plan it"; waits for the plan (--new opens a fresh draft first).
agent-go: approve the plan as shown (#so-agent-go) and wait until the agent settles (a card waits, done, out of budget, stopped).
agent-continue: press Continue after Stop or Out of budget and wait until the agent settles.
agent-new-goal: press New goal (drops the agent session for this draft).
agent-accept [n|all]: accept the agent's waiting edit cards one at a time (default all), waiting for the agent between cards; stops at a provisioning card.
agent-apply [n]: press "Create it" on the agent's waiting provisioning card (default 1), waiting for the agent after each; stops at an edit card or a refused step.
agent-state: print the agent pane (status, mode, steps, the pending card, controls on screen).
stagecraft: print the World Info curator review ring from the drawer (author view, Proposals section).
curator-accept [index|text-first] [text]: accept one proposed change, optionally replacing its text first. text-first picks the
  newest proposal's first pending text change (text applied) or, with none, its first pending switch.
curator-reject [index|text-first]: decline one proposed change.
memory-queue [action] [--key <conflictKey>] [--side <n>] [--index <n>]: the reconciliation queue (v2.3 plan 05, author view, Memory tab).
  No action reads it: each pair, both sides' rendered origin, which actions that side offers, and the quarantined rows below.
  Actions: keep|lock (--key, --side), reread|dismiss (--key), reconfirm|discard (--index into the quarantined list).
  It clicks the panel's own control, then re-reads, so the result shows what the author would see after the click.
hit-test <selector>: ask which element is topmost at the target's own centre. Exits 1 when a real pointer would not land on it.
setting-toggle <selector> on|off: set a settings toggle; a role=switch is clicked directly, a checkbox through its label. Exits 1 when it cannot.
help-showme-audit: open Help, click every offered Show me in turn and check its target lands topmost in the workspace. Prints offered/reached
  with each miss; exits 1 when offered != reached (v2.9 plan 09). Run per view (player, author), per story state and per viewport.
inline [mesid]: read the inline timeline under the chat (every chip opened in turn), the effective level and the attach-time median (v2.6 plan 08).
inline-level <0-4>: set the install-wide inline level; prints requested vs effective (Author view caps it at 2).
model-calls: the author Calls list (Pipeline section): each row's kind, route ("route not recorded" for LLM passes until plan 13 H4) and result (v2.5 plan 07 A5).
gate-replay [transitionIndex]: the Studio's gate replay panel for one transition (open the Studio from the drawer first) (v2.5 plan 07 A3).
gate-replay-history --out <file>: write this chat's {storyId, pinnedStory, engineHistory} for the offline A3 correctness check.
branch-continue: open the drawer Overview, hit-test #so-branch-continue, click it with a real pointer and wait for #so-branch-notice to go (v2.4 plan 02).
screenshot [label]: take an annotated screenshot.`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (hasHelpFlag()) {
    console.log(USAGE);
    process.exit(0);
  }
  runCli(async (page) => {
    await page.waitForFunction(
      () => document.querySelector('#story-orchestrator-settings') || document.querySelector('#drawer-manager'),
      null,
      { timeout: 5000 },
    ).catch(() => undefined);

    const subcommand = process.argv[2] || 'all';

    if (subcommand === 'settings' || subcommand === 'all') {
      console.log('--- Settings Panel State ---');
      const state = await getSettingsPanelState(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-settings');
    }

    if (subcommand === 'drawer' || subcommand === 'all') {
      console.log('--- Drawer State ---');
      const state = await getDrawerState(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-drawer');
    }

    if (subcommand === 'open-drawer') {
      const result = await openStoryDrawer(page);
      console.log('Story drawer opened:', JSON.stringify(result));
    }

    if (subcommand === 'open-settings') {
      const result = await openExtensionSettings(page);
      console.log('Settings panel opened:', JSON.stringify(result));
    }

    if (subcommand === 'open-studio') {
      const result = await openCheckpointStudio(page);
      console.log('Checkpoint Studio opened:', JSON.stringify(result));
    }

    if (subcommand === 'studio') {
      const state = await getStudioState(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-studio');
    }

    if (subcommand === 'studio-tab') {
      const label = process.argv[3];
      if (!label) throw new Error('studio-tab requires a tab label');
      const result = await switchStudioTab(page, label);
      console.log('Switched studio tab:', JSON.stringify(result));
    }

    if (subcommand === 'studio-save') {
      const value = (name) => {
        const index = process.argv.indexOf(name);
        return index >= 0 ? process.argv[index + 1] ?? undefined : undefined;
      };
      const result = await saveStudioDraft(page, process.argv[3] ?? null, { title: value('--title'), removeQuality: value('--remove-quality') });
      console.log(JSON.stringify(result, null, 2));
      await writeJSON(result, 'so-ui-studio-save');
    }

    if (subcommand === 'studio-diagnostics') {
      const diagnostics = await getStudioDiagnostics(page);
      console.log(JSON.stringify(diagnostics, null, 2));
      await writeJSON(diagnostics, 'so-ui-studio-diagnostics');
    }

    if (subcommand === 'drawer-tab') {
      const label = process.argv[3];
      if (!label) throw new Error('drawer-tab requires a section label (Health|State|Memory|Prompt|Proposals|Activity|Pipeline)');
      const result = await switchDrawerTab(page, label);
      console.log('Switched drawer tab:', JSON.stringify(result));
    }

    if (subcommand === 'briefing') {
      const state = await readBriefingModal(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-briefing');
    }

    if (subcommand === 'player-setup') {
      const state = await readPlayerSetup(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-player-setup');
    }

    if (subcommand === 'player-setup-choose') {
      const choice = process.argv[3] as PlayerSetupChoiceArg;
      if (!PLAYER_SETUP_CHOICES.includes(choice)) throw new Error(`player-setup-choose takes ${PLAYER_SETUP_CHOICES.join('|')}`);
      const result = await choosePlayerSetup(page, choice, process.argv.slice(4).join(' '));
      console.log(JSON.stringify(result, null, 2));
      if (!result.locked) process.exitCode = 1;
    }

    if (subcommand === 'briefing-dismiss') {
      const result = await dismissBriefing(page, { dontShow: process.argv.includes('--dont-show') });
      console.log(JSON.stringify(result, null, 2));
    }

    if (subcommand === 'pipeline') {
      const state = await getPipelineState(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-pipeline');
    }

    if (subcommand === 'model-calls') {
      const state = await getModelCallsState(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-model-calls');
    }

    if (subcommand === 'gate-replay') {
      const state = await getGateReplayState(page, { transition: Number(process.argv[3] ?? 0) || 0 });
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-gate-replay');
    }

    if (subcommand === 'gate-replay-history') {
      const history = await getGateReplayHistory(page);
      if (!history) throw new Error('this chat has no selected story record with a pinned story and an engine history');
      const index = process.argv.indexOf('--out');
      const out = index >= 0 ? process.argv[index + 1] : null;
      if (out) await writeFile(out, JSON.stringify(history, null, 2));
      console.log(JSON.stringify({ storyId: history.storyId, boundaries: history.engineHistory.log.length, out }, null, 2));
    }

    if (subcommand === 'assert-player-clean') {
      const result = await assertPlayerClean(page);
      console.log(JSON.stringify(result, null, 2));
      await writeJSON(result, 'so-ui-player-clean');
      if (!result.ok) throw new Error(`player surface leaks: ${result.findings.map((finding) => `${finding.tab}:${finding.needle}`).join(', ')}`);
    }

    if (subcommand === 'wizard') {
      const state = await getWizardState(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-wizard');
    }

    if (subcommand === 'open-wizard' || subcommand === 'new-story-wizard') {
      const state = await openWizard(page, { newStory: subcommand === 'new-story-wizard' });
      console.log(JSON.stringify(state, null, 2));
    }

    if (subcommand === 'wizard-run') {
      const state = await runWizardStage(page, { stage: process.argv[3] ?? null, message: process.argv[4] ?? '' });
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-wizard-run');
    }

    if (subcommand === 'wizard-answer') {
      const raw = process.argv[3];
      const state = await answerWizardQuestions(page, raw ? raw.split('|') : null);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-wizard-answer');
    }

    if (subcommand === 'wizard-apply') {
      const state = await applyWizardProvisioning(page, Number(process.argv[3] ?? 0));
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-wizard-apply');
    }

    if (subcommand.startsWith('agent-')) {
      const flag = (name: string) => {
        const at = process.argv.indexOf(name);
        return at >= 0 ? process.argv[at + 1] ?? null : null;
      };
      const positional = process.argv.slice(3).filter((value, at, all) => !value.startsWith('--') && !['--mode', '--timeout-ms'].includes(all[at - 1] ?? ''));
      const timeoutMs = Number(flag('--timeout-ms') ?? AGENT_SETTLED_TIMEOUT_MS);
      const state = subcommand === 'agent-mode' ? await setAgentEntry(page, positional[0] ?? '')
        : subcommand === 'agent-goal' ? await agentGoal(page, positional[0] ?? '', { mode: flag('--mode'), fresh: process.argv.includes('--new'), timeoutMs })
          : subcommand === 'agent-go' ? await agentGo(page, { timeoutMs })
            : subcommand === 'agent-continue' ? await agentContinue(page, { timeoutMs })
              : subcommand === 'agent-new-goal' ? await agentNewGoal(page)
                : subcommand === 'agent-state' ? await getAgentState(page)
                  : subcommand === 'agent-accept' ? await agentCards(page, 'edit', parseCardCount(positional[0] ?? 'all'), { timeoutMs })
                    : subcommand === 'agent-apply' ? await agentCards(page, 'provision', parseCardCount(positional[0] ?? '1'), { timeoutMs })
                      : null;
      if (!state) throw new Error(`unknown subcommand ${subcommand}`);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, `so-ui-${subcommand}`);
    }

    if (subcommand === 'stagecraft') {
      const state = await getStagecraftState(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-stagecraft');
    }

    if (subcommand === 'next-turn' || subcommand === 'memory-fates') {
      const state = subcommand === 'next-turn' ? await getNextTurnState(page) : await getMemoryFates(page);
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, `so-ui-${subcommand}`);
    }

    if (subcommand === 'jump') {
      const result = await jumpToCitation(page, { selector: process.argv[3] ?? '[data-so="jump-to-message"]', index: Number(argValue(process.argv, '--index') ?? 0) });
      console.log(JSON.stringify(result, null, 2));
      await writeJSON(result, 'so-ui-jump');
    }

    if (subcommand === 'memory-queue') {
      const action = process.argv[3] ?? null;
      const result = action
        ? await memoryQueueAction(page, {
          action,
          key: argValue(process.argv, '--key'),
          side: Number(argValue(process.argv, '--side') ?? 0),
          index: Number(argValue(process.argv, '--index') ?? 0),
        })
        : await getMemoryQueueState(page);
      console.log(JSON.stringify(result, null, 2));
      await writeJSON(result, 'so-ui-memory-queue');
    }

    if (subcommand === 'curator-accept' || subcommand === 'curator-reject') {
      const which = process.argv[3] ?? '0';
      const state = await decideCuratorOp(page, subcommand === 'curator-accept' ? 'accept' : 'reject', {
        index: which === 'text-first' ? 0 : Number(which),
        pick: which === 'text-first' ? 'text-first' : null,
        text: process.argv[4] ?? null,
      });
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, `so-ui-${subcommand}`);
    }

    if (subcommand === 'inline') {
      const raw = process.argv[3];
      const state = await getInlineState(page, { messageId: raw !== undefined && raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null });
      console.log(JSON.stringify(state, null, 2));
      await writeJSON(state, 'so-ui-inline');
    }

    if (subcommand === 'inline-level') {
      const level = Number(process.argv[3]);
      if (!Number.isInteger(level) || level < 0 || level > 4) throw new Error('inline-level needs 0-4');
      console.log(JSON.stringify(await setInlineLevel(page, level), null, 2));
    }

    if (subcommand === 'setting-toggle') {
      const selector = process.argv[3];
      if (!selector || !['on', 'off'].includes(process.argv[4] ?? '')) throw new Error('setting-toggle needs a selector and on|off');
      const result = await toggleSetting(page, selector, process.argv[4] === 'on');
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
    }

    if (subcommand === 'hit-test') {
      const selector = process.argv[3];
      if (!selector) throw new Error('hit-test needs a selector');
      const result = await hitTest(page, selector);
      console.log(JSON.stringify(result, null, 2));
      await writeJSON(result, 'so-ui-hit-test');
      if (!result.clickable) process.exitCode = 1;
    }

    if (subcommand === 'help-showme-audit') {
      const result = await helpShowMeAudit(page);
      const { rows, ...summary } = result;
      console.log(JSON.stringify(summary, null, 2));
      await writeJSON({ ...summary, rows }, 'so-ui-help-showme-audit');
      if (result.offered !== result.reached) process.exitCode = 1;
    }

    if (subcommand === 'branch-continue') {
      const result = await branchContinue(page);
      console.log(JSON.stringify(result, null, 2));
      await writeJSON(result, 'so-ui-branch-continue');
    }

    if (subcommand === 'screenshot') {
      const result = await takeAnnotatedScreenshot(page, 'so-ui-state');
      console.log(`Screenshot: ${result.path} (drawer visible: ${result.drawerVisible})`);
    }
  });
}

// v2.3 plan 01 §H. The review reported the wizard button being intercepted by the chat overlay on
// an isolated host; v2.2's J1 did not reproduce it. Both can be true, because J1 clicks through
// `element.click()`, which fires whatever is on top of it or not — a scripted click succeeds even
// when a real pointer would land on something else. This asks the browser the question a user's
// finger asks: at this element's own centre, which element is actually on top?
// V20c (J1.10): a hit-test says a pointer WOULD land on the control; this lands one. The click is real
// pointer input at the control's own centre (CDP mouse events, not `element.click()`), so an overlay or a
// handler bound to a covered element fails here, and `expectVisible` names what the click must open.
export async function pointerClick(page, selector: string, { expectVisible = null as string | null, answerPopup = false, timeoutMs = 10000 } = {}) {
  const hit = await hitTest(page, selector);
  if (!hit.clickable || !hit.at) throw new Error(`${selector} is not clickable by a pointer: ${hit.reason ?? hit.blocked}`);
  await page.mouse.click(hit.at.x, hit.at.y);
  if (answerPopup) await answerStudioPopup(page, '.popup-button-ok');
  if (expectVisible) {
    const opened = await page.locator(expectVisible).first().waitFor({ state: 'visible', timeout: timeoutMs }).then(() => true, () => false);
    if (!opened) throw new Error(`a pointer click on ${selector} did not open ${expectVisible} within ${timeoutMs} ms`);
  }
  return { ...hit, clicked: true, opened: expectVisible };
}

export const BRANCH_CONTINUE = '#so-branch-continue';
export const BRANCH_NOTICE = '#so-branch-notice';

const openOverview = async (page) => {
  await openStoryDrawer(page);
  await switchDrawerTab(page, 'Health');
};

// v2.4 plan 02 §10: "Continue from here" on a branch, pressed the way a player presses it — a pointer at
// the control's own centre after a hit-test — and proven by the notice going away, not by the click.
export async function branchContinue(page, { prepare = openOverview, timeoutMs = 10000, pollMs = 250 } = {}) {
  const prepared = await Promise.resolve(prepare(page)).then(() => null, (error) => (error instanceof Error ? error.message : String(error)));
  const hit = await hitTest(page, BRANCH_CONTINUE);
  if (!hit.clickable || !hit.at) {
    const why = hit.blocked === 'missing' ? ' — no branch notice is showing (not a branch, already continued, or a build without the plan 02 §5 notice)' : '';
    throw new Error(`${BRANCH_CONTINUE} is not clickable by a pointer (${hit.blocked}): ${hit.reason}${why}${prepared ? `; opening the drawer Overview failed first: ${prepared}` : ''}`);
  }
  await page.mouse.click(hit.at.x, hit.at.y);
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const showing = await evaluateInST(page, (selector: string) => Boolean(document.querySelector(selector)), BRANCH_NOTICE);
    if (!showing) return { ...hit, clicked: true, noticeGone: true };
    if (Date.now() >= deadline) throw new Error(`clicked ${BRANCH_CONTINUE}, and ${BRANCH_NOTICE} was still showing after ${timeoutMs} ms, so the branch was not continued`);
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

export async function hitTest(page, selector: string) {
  return evaluateInST(page, (selector: string) => {
    const describe = (node: HTMLElement | null) => (node ? `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${node.className && typeof node.className === 'string' ? `.${node.className.trim().split(/\s+/).slice(0, 3).join('.')}` : ''}` : 'nothing');
    const target = document.querySelector(selector) as HTMLElement | null;
    if (!target) return { selector, found: false, clickable: false, blocked: 'missing', reason: 'no element matches this selector' };

    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return { selector, found: true, clickable: false, blocked: 'no-box', reason: `element has no box (${rect.width}x${rect.height})` };

    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) {
      return { selector, found: true, clickable: false, blocked: 'offscreen', reason: `centre (${Math.round(x)},${Math.round(y)}) is outside the viewport`, at: { x: Math.round(x), y: Math.round(y) } };
    }

    // A DISABLED control is `pointer-events: none`, so elementFromPoint returns whatever is behind
    // it — usually its own flex ancestor. That is correct behaviour, not an overlay covering it,
    // and conflating the two would fail a journey for a control the product meant to disable.
    // Measured on `#so-self-test` (disabled, opacity 0.5) on 2026-09-20.
    const style = getComputedStyle(target);
    const disabled = (target as HTMLButtonElement).disabled === true
      || target.getAttribute('aria-disabled') === 'true'
      || style.pointerEvents === 'none';
    if (disabled) {
      return { selector, found: true, clickable: false, blocked: 'disabled', reason: 'the control is disabled, so a pointer passes through it', target: describe(target) };
    }

    const top = document.elementFromPoint(x, y) as HTMLElement | null;
    // The element itself, or something inside it (an icon, a span), both mean the user hits it.
    const clickable = Boolean(top && (top === target || target.contains(top)));
    // An ANCESTOR on top means the point is inside the parent's box but not over the child, which
    // is a layout problem; an unrelated element on top is something covering it. Both are failures,
    // and naming which one is the difference between a five-minute fix and an afternoon.
    const covering = top && top.contains(target) ? 'ancestor' : 'overlay';
    return {
      selector,
      found: true,
      clickable,
      at: { x: Math.round(x), y: Math.round(y) },
      topmost: describe(top),
      target: describe(target),
      ...(clickable ? {} : { blocked: covering, reason: `a pointer at this element's centre would hit ${describe(top)} instead (${covering})` }),
    };
  }, selector);
}
