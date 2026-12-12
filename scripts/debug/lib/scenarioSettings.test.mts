import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedSettingsSections, restoreScenarioSettings, SETTINGS_ROOT } from './scenarioSettings.mts';

const capture = (value: Record<string, unknown> | null) => ({ trusted: true, present: value !== null, value });

test('changedSettingsSections names every section a run changed, added or removed (plan 86 I1)', () => {
  assert.deepEqual(changedSettingsSections(capture({ stagecraft: { livingEnabled: false } }), capture({ stagecraft: { livingEnabled: false } })), []);
  assert.deepEqual(changedSettingsSections(capture({ stagecraft: { livingEnabled: false } }), capture({ stagecraft: { livingEnabled: true }, judge: { enabled: false } })), ['judge', 'stagecraft']);
  assert.deepEqual(changedSettingsSections(capture({ memory: { witness: true } }), capture(null)), ['memory']);
});

test('restoreScenarioSettings puts a failed run\'s install-wide writes back and leaves the library alone (plan 86 I1)', async () => {
  const extensionSettings: Record<string, any> = { [SETTINGS_ROOT]: { stories: [{ id: 'kept' }], settings: { stagecraft: { livingEnabled: false } } } };
  const before = { trusted: true, present: true, value: structuredClone(extensionSettings[SETTINGS_ROOT].settings) };
  extensionSettings[SETTINGS_ROOT].settings.stagecraft.livingEnabled = true;
  extensionSettings[SETTINGS_ROOT].settings.judge = { enabled: false };
  extensionSettings[SETTINGS_ROOT].stories.push({ id: 'peer' });
  (globalThis as any).SillyTavern = { getContext: () => ({ extensionSettings }) };
  let saves = 0;
  const page = {
    evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) => {
      if (String(fn).includes('saveSettings')) { saves += 1; return true; }
      return fn(arg);
    },
    waitForResponse: async () => ({ ok: () => true, status: () => 200, url: () => '/api/settings/save', request: () => ({ method: () => 'POST' }) }),
  };
  try {
    const result = await restoreScenarioSettings(page, before);
    assert.ok('ok' in result, JSON.stringify(result));
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(result.changed, ['judge', 'stagecraft']);
    assert.deepEqual(extensionSettings[SETTINGS_ROOT].settings, { stagecraft: { livingEnabled: false } });
    assert.deepEqual(extensionSettings[SETTINGS_ROOT].stories, [{ id: 'kept' }, { id: 'peer' }]);
    assert.equal(saves, 1);
    assert.deepEqual(await restoreScenarioSettings(page, before), { restored: false, unchanged: true });
    assert.deepEqual(await restoreScenarioSettings(page, null), { restored: false, reason: 'no trusted pre-run capture' });
  } finally {
    delete (globalThis as any).SillyTavern;
  }
});
