import { observeNextSettingsSave, readServerExtensionSettings, saveSettingsSoon } from "@services/STAPI";
import type { JudgeProviderId, JudgeProviderRoutes, JudgeSettings, JudgeUses } from "@judge/index";
import { createSettingsWriteEvidence, recordSettingsWrite, type LibrarySaveEvidence } from "./librarySave";
import { SETTINGS_ROOT_KEY, settingsRoot, writableSettingsRoot } from "./settingsRoot";
import { globalSettingsDelta, readGlobalSettings, type GlobalSettings } from "./settingsModel";

export * from "./settingsModel";

const SETTINGS_KEY = "settings";

const WRITE_RING = 16;
let writeSeq = 0;
const recentWrites: Array<{ seq: number; json: string }> = [];

const heldByServer = (stored: { value: unknown } | null, write: { seq: number }): string | null => {
  if (stored === null) return "the server's settings could not be read back";
  const held = JSON.stringify(readGlobalSettings(stored.value));
  return recentWrites.some((entry) => entry.seq >= write.seq && entry.json === held) ? null : "the server holds other settings than this save wrote";
};

const confirmSettingsWrite = createSettingsWriteEvidence<{ seq: number }, { value: unknown }>({
  observe: () => observeNextSettingsSave(),
  readBack: async () => {
    const root = await readServerExtensionSettings(SETTINGS_ROOT_KEY);
    return root === null ? null : { value: root[SETTINGS_KEY] };
  },
}, heldByServer);

/** An install-wide settings write stores only what differs from the defaults, and reads its settings save. */
const writeSettings = (settings: GlobalSettings, label: string, confirmed = false): Promise<LibrarySaveEvidence> | null => {
  const delta = globalSettingsDelta(settings);
  writableSettingsRoot()[SETTINGS_KEY] = delta;
  const write = { seq: ++writeSeq };
  recentWrites.push({ ...write, json: JSON.stringify(readGlobalSettings(delta)) });
  if (recentWrites.length > WRITE_RING) recentWrites.shift();
  const evidence = recordSettingsWrite("settings save not confirmed", label, () => confirmSettingsWrite(write)) ?? (confirmed ? confirmSettingsWrite(write) : null);
  saveSettingsSoon();
  return evidence;
};

/** Defaults merged with the stored delta. A read never writes, so a changed default reaches every install that never set the key. */
export function getGlobalSettings(): GlobalSettings {
  return readGlobalSettings(settingsRoot()[SETTINGS_KEY]);
}

type SettingsPatch = Partial<{ [K in keyof GlobalSettings]: Partial<GlobalSettings[K]> }>;

function mergedSettings(patch: SettingsPatch): GlobalSettings {
  const current = getGlobalSettings();
  return {
    ...current,
    extraction: { ...current.extraction, ...(patch.extraction ?? {}) },
    pacing: { ...current.pacing, ...(patch.pacing ?? {}) },
    display: { ...current.display, ...(patch.display ?? {}) },
    copilot: { ...current.copilot, ...(patch.copilot ?? {}) },
    memory: { ...current.memory, ...(patch.memory ?? {}) },
    talk: { ...current.talk, ...(patch.talk ?? {}) },
    stagecraft: { ...current.stagecraft, ...(patch.stagecraft ?? {}) },
    judge: {
      ...current.judge,
      ...(patch.judge ?? {}),
      uses: { ...current.judge.uses, ...(patch.judge?.uses ?? {}) },
      expansion: { ...current.judge.expansion, ...(patch.judge?.expansion ?? {}) },
      provider: { ...current.judge.provider, ...(patch.judge?.provider ?? {}) },
    },
    worldInfo: { ...current.worldInfo, ...(patch.worldInfo ?? {}) },
    image: { ...current.image, ...(patch.image ?? {}) },
    sprites: { ...current.sprites, ...(patch.sprites ?? {}) },
    spikes: { ...current.spikes, ...(patch.spikes ?? {}) },
    help: { ...current.help, ...(patch.help ?? {}) },
    sidePass: { ...current.sidePass, ...(patch.sidePass ?? {}) },
    diagnostics: { ...current.diagnostics, ...(patch.diagnostics ?? {}) },
  };
}

export function setGlobalSettings(patch: SettingsPatch): GlobalSettings {
  writeSettings(mergedSettings(patch), Object.keys(patch).join(", "));
  return getGlobalSettings();
}

export function saveGlobalSettingsFirst(patch: SettingsPatch): Promise<LibrarySaveEvidence> {
  return writeSettings(mergedSettings(patch), Object.keys(patch).join(", "), true) ?? Promise.resolve({ confirmed: false, reason: "the settings save could not be watched" });
}

export interface JudgeSettingsWrite {
  enabled?: boolean;
  uses?: Partial<JudgeUses>;
  expansion?: Partial<JudgeSettings["expansion"]>;
  provider?: Partial<JudgeProviderRoutes>;
  noticesSeen?: JudgeProviderId[];
  driftSample?: boolean;
}

export function setJudgeSettings(patch: JudgeSettingsWrite): GlobalSettings {
  const current = getGlobalSettings().judge;
  return setGlobalSettings({ judge: {
    ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    uses: { ...current.uses, ...(patch.uses ?? {}) },
    expansion: { ...current.expansion, ...(patch.expansion ?? {}) },
    provider: { ...current.provider, ...(patch.provider ?? {}) },
    ...(patch.noticesSeen ? { noticesSeen: patch.noticesSeen } : {}),
    ...(patch.driftSample !== undefined ? { driftSample: patch.driftSample } : {}),
  } });
}

