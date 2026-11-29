import type { FeatureSource, ResolvedFeature } from "@runtime/featureResolve";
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
  const differs = [
    enabled && enabled.source !== "install" && enabled.value !== install.enabled ? { source: enabled.source, text: enabled.value ? "draws pictures" : "draws no pictures" } : null,
    mode && mode.source !== "install" && mode.value !== install.automation.mode
      ? { source: mode.source, text: `uses “${AUTOMATION_LABELS[mode.value as ImageSettings["automation"]["mode"]] ?? String(mode.value)}”` } : null,
    every && every.source !== "install" && every.value !== install.automation.everyN ? { source: every.source, text: `draws every ${String(every.value)} turns` } : null,
  ].filter((entry): entry is { source: FeatureSource; text: string } => entry !== null);
  const scope = differs.some((entry) => entry.source === "chat") ? "chat" : "story";
  const by = scope === "chat" ? "this chat’s setting" : "the story";
  return { enabled: install.enabled, mode: install.automation.mode, everyN: install.automation.everyN,
    here: differs.length ? { scope, text: `This chat ${differs.map((entry) => entry.text).join(" and ")}, set by ${by}. Change it under This chat → Story settings.` } : null };
}
