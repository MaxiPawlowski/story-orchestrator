import { resolveFeatures } from "@runtime/featureResolve";
import { defaultGlobalSettings } from "@runtime/settingsModel";
import { installAutomation } from "./installAutomation";

const install = (mode: "manual" | "story" | "everyN" | "tool", everyN = 5) => {
  const global = defaultGlobalSettings();
  return { ...global, image: { ...global.image, automation: { mode, everyN } } };
};

describe("install-wide picture automation view", () => {
  it("shows the install value, not the story's value, and says what this chat uses", () => {
    const global = install("everyN");
    const resolved = resolveFeatures(global, { features: { illustrations: { mode: "story" } } });
    expect(resolved.illustrations.controls.mode.value).toBe("story");
    const view = installAutomation(global.image, resolved.illustrations);
    expect(view.mode).toBe("everyN");
    expect(view.everyN).toBe(5);
    expect(view.here).toEqual({ scope: "story", text: "This chat uses “Story moments”, set by the story. Change it under This chat → Story settings." });
  });

  it("names a chat override, and stays quiet when this chat follows the install", () => {
    const global = install("story");
    const chat = resolveFeatures(global, null, { illustrations: { mode: "manual" } });
    expect(installAutomation(global.image, chat.illustrations).here?.scope).toBe("chat");
    expect(installAutomation(global.image, resolveFeatures(global, null).illustrations).here).toBeNull();
    expect(installAutomation(global.image, undefined)).toEqual({ enabled: true, mode: "story", everyN: 5, here: null });
  });
});
