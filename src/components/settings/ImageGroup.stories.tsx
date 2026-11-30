import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";
import type { RuntimeManager } from "@runtime/runtimeManager";
import { getGlobalSettings, setGlobalSettings } from "@runtime/settingsStore";
import { resolveFeatures } from "@runtime/featureResolve";
import ImageGroup from "../../image/ImageGroup";

const fakeManager = (storyMode?: "story" | "manual"): RuntimeManager =>
  ({
    getSnapshot: () => ({ storyId: null, ready: false,
      features: resolveFeatures(getGlobalSettings(), storyMode ? { features: { illustrations: { mode: storyMode } } } : null) }),
    getCachedSnapshot: () => ({ storyId: null, ready: false,
      features: resolveFeatures(getGlobalSettings(), storyMode ? { features: { illustrations: { mode: storyMode } } } : null) }),
    getStory: () => null,
    getEffectiveSettings: getGlobalSettings,
    getEngineState: () => null,
    ownsImageChat: () => false,
    subscribe: () => () => {},
    onBoundary: () => () => {},
    onSceneBreakConfirmed: () => () => {},
    onRollback: () => () => {},
    onEpochChanged: () => () => {},
  }) as unknown as RuntimeManager;

const meta: Meta<typeof ImageGroup> = {
  title: "Settings/ImageGroup",
  component: ImageGroup,
  args: { manager: fakeManager() },
  beforeEach: () => {
    setGlobalSettings({ image: { enabled: true, automation: { mode: "manual", everyN: 5 } } });
  },
};

export default meta;

type Story = StoryObj<typeof ImageGroup>;

export const ChangesInstallSettings: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const permit = canvas.getByRole("switch", { name: "Allow automatic illustrations on this install" });
    await expect(permit).toBeChecked();
    await userEvent.click(permit);
    await expect(permit).not.toBeChecked();
    await expect(getGlobalSettings().image.enabled).toBe(false);
    const mode = canvas.getByLabelText("When pictures are drawn");
    await expect(mode).toHaveValue("manual");
    await expect(canvas.queryByRole("spinbutton", { name: "Every N turns" })).toBeNull();
    await userEvent.selectOptions(mode, "everyN");
    await expect(await canvas.findByRole("spinbutton", { name: "Every N turns" })).toHaveValue(5);
    await expect(getGlobalSettings().image.automation.mode).toBe("everyN");
  },
};

export const ShowsTheInstallValueWhenTheStoryOverridesIt: Story = {
  args: { manager: fakeManager("story") },
  beforeEach: () => {
    setGlobalSettings({ image: { enabled: true, automation: { mode: "everyN", everyN: 5 } } });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const mode = canvas.getByLabelText("When pictures are drawn");
    await expect(mode).toHaveValue("everyN");
    await expect(canvas.getByRole("spinbutton", { name: "Every N turns" })).toHaveValue(5);
    const here = canvasElement.querySelector("[data-so=image-mode-here]");
    await expect(here).toHaveTextContent("This chat uses “Story moments”, set by the story.");
    await expect(mode.closest("[data-so=setting-row]")).toHaveAttribute("data-scope", "story");
    await userEvent.selectOptions(mode, "manual");
    await expect(getGlobalSettings().image.automation).toEqual({ mode: "manual", everyN: 5 });
  },
};

export const CharacterLooksBelongToTheStory: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Character appearances belong to the story/)).toBeInTheDocument();
    await expect(canvas.queryByText("Fallback character looks")).toBeNull();
    await expect(canvas.getByLabelText("Image-prompt model")).toHaveAttribute("id", "so-image-profile");
    await expect(canvas.getByLabelText("ComfyUI address")).toHaveAttribute("placeholder", "http://127.0.0.1:8188");
  },
};
