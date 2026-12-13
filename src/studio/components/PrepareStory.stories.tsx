import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";
import PrepareStory, { type PrepareServices } from "./PrepareStory";
import { newStoryDraft, useDraftStore } from "../draft";
import type { PrepItem } from "../../image/prep/demand";

const items: PrepItem[] = [
  { id: "place:tavern", flow: "place", file: "tavern.png", prompt: "p", key: "aaaaaaaaaaaaaaaa", label: "tavern" },
  { id: "place:tavern:night", flow: "variant", file: "tavern__night.png", prompt: "p", key: "bbbbbbbbbbbbbbbb", base: "place:tavern", variant: "night", label: "tavern (night)" },
  { id: "focus:places:mill:letter", flow: "focus", file: "so-focus-x.png", prompt: "p", key: "cccccccccccccccc", label: "Mill: letter" },
];

const services = (done: string[]): PrepareServices => ({
  plan: async () => ({ items, done, ledger: { "focus:places:mill:letter": { key: "cccccccccccccccc", status: "rejected", attempts: 3, reason: "a person in the picture" } } }),
  run: async (_story, _signal, onProgress) => {
    const progress = { done: 3, total: 3, current: null, rendered: 2, skipped: 1, rejected: 0, failed: 0, checking: 0, graded: 0 };
    onProgress(progress);
    return progress;
  },
});

const meta: Meta<typeof PrepareStory> = {
  title: "Studio/PrepareStory", component: PrepareStory, args: { services: services(["place:tavern"]) },
  parameters: { a11y: { disable: false } },
  beforeEach: () => { useDraftStore.getState().loadDraft({ ...newStoryDraft(), id: "demo" }); },
};
export default meta;
type Story = StoryObj<typeof PrepareStory>;

export const PartlyPrepared: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/1 of 3 pictures ready/)).toBeVisible();
    await expect(canvas.getByText("a person in the picture")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Resume" }));
    await expect(await canvas.findByText(/2 drawn, 1 already ready/)).toBeVisible();
  },
};

export const AllReady: Story = {
  args: { services: services(items.map((item) => item.id)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("All 3 pictures are ready.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Resume" })).toBeDisabled();
  },
};
