import { evaluateInST } from './evaluate.mts';
import { saveSettingsNow } from './settingsSave.mts';

export const SETTINGS_ROOT = 'story-orchestrator';

export interface SettingsCapture { trusted: boolean; present: boolean; value: Record<string, unknown> | null }

const sections = (value: Record<string, unknown> | null) => Object.keys(value ?? {});

export function changedSettingsSections(before: SettingsCapture, after: SettingsCapture): string[] {
  const keys = [...new Set([...sections(before.value), ...sections(after.value)])].sort();
  return keys.filter((key) => JSON.stringify(before.value?.[key]) !== JSON.stringify(after.value?.[key]));
}

export async function captureScenarioSettings(page): Promise<SettingsCapture> {
  return evaluateInST(page, (key) => {
    const all = SillyTavern.getContext().extensionSettings;
    const stored = all?.[key]?.settings;
    return { trusted: Boolean(all) && typeof all === 'object', present: stored !== undefined && stored !== null, value: stored ? JSON.parse(JSON.stringify(stored)) : null };
  }, SETTINGS_ROOT);
}

export async function restoreScenarioSettings(page, before: SettingsCapture | null) {
  if (!before?.trusted) return { restored: false, reason: 'no trusted pre-run capture' };
  const after = await captureScenarioSettings(page);
  const changed = changedSettingsSections(before, after);
  if (!changed.length && before.present === after.present) return { restored: false, unchanged: true };
  await evaluateInST(page, ({ key, value }) => {
    const all = SillyTavern.getContext().extensionSettings;
    const root = all[key] ?? (all[key] = {});
    if (value === null) delete root.settings;
    else root.settings = value;
    return true;
  }, { key: SETTINGS_ROOT, value: before.present ? before.value : null });
  const saved = await saveSettingsNow(page).catch((error) => ({ error: error.message as string }));
  const verified = await captureScenarioSettings(page);
  const left = changedSettingsSections(before, verified);
  const ok = !left.length && !('error' in saved);
  return { restored: true, changed, saved, ok, ...(ok ? {} : { error: 'error' in saved ? `install-wide settings were not saved: ${saved.error}` : `install-wide settings did not read back as restored: ${left.join(', ')}` }) };
}
