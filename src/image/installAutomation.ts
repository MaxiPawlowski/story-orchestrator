import type { FeatureSource, ResolvedControl, ResolvedFeature } from "@runtime/featureResolve";
import type { ImageSettings } from "./settings";

export const AUTOMATION_LABELS: Record<ImageSettings["automation"]["mode"], string> = {
  manual: "Only when asked", story: "Story moments", everyN: "Every few replies, and story moments", tool: "When the model asks",
};

export interface InstallAutomationView {
  enabled: boolean;
  mode: ImageSettings["automation"]["mode"];
  everyN: number;
  here: { scope: "story" | "chat"; text: string } | null;
}

export function installAutomation(install: ImageSettings, illustrations: ResolvedFeature | undefined): InstallAutomationView {
  const controls = illustrations?.controls;
  const mode = controls?.mode, every = controls?.everyN, enabled = controls?.enabled;
  const differs: Array<{ source: FeatureSource; text: string }> = [];
  const note = (control: ResolvedControl | undefined, installValue: unknown, text: (value: ResolvedControl["value"]) => string) => {
    if (control && control.source !== "install" && control.value !== installValue) differs.push({ source: control.source, text: text(control.value) });
  };
  note(enabled, install.enabled, (value) => (value ? "draws pictures" : "draws no pictures"));
  note(mode, install.automation.mode, (value) => `uses “${AUTOMATION_LABELS[value as ImageSettings["automation"]["mode"]] ?? String(value)}”`);
  note(every, install.automation.everyN, (value) => `draws every ${String(value)} turns`);
  const scope = differs.some((entry) => entry.source === "chat") ? "chat" : "story";
  const by = scope === "chat" ? "this chat’s setting" : "the story";
  return { enabled: install.enabled, mode: install.automation.mode, everyN: install.automation.everyN,
    here: differs.length ? { scope, text: `This chat ${differs.map((entry) => entry.text).join(" and ")}, set by ${by}. Change it under This chat → Story settings.` } : null };
}
