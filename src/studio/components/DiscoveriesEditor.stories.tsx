import type { Meta, StoryObj } from "@storybook/react";
import { within, userEvent, expect } from "@storybook/test";
import DiscoveriesEditor from "./DiscoveriesEditor";
import { useDraftStore } from "../draft";
import { sampleStory, seedDraft } from "../stories/fixtures";

const withCodex = (): ReturnType<typeof sampleStory> => ({
  ...sampleStory(),
  codex: { people: [{ id: "keeper", name: "The Keeper", facts: [
    { id: "debt", text: "Owes the harbour a debt.", known_when: { q: "trust", op: ">=", v: 1 } },
    { id: "lamp", text: "Lit the false lamp.", known_when: { q: "trust", op: ">=", v: 2 } },
  ] }] },
});

const Harness = () => {
  const draft = useDraftStore((state) => state.draft);
  const checkpoint = draft.checkpoints[0];
  return <DiscoveriesEditor checkpoint={checkpoint} codex={draft.codex} />;
};

const meta: Meta<typeof Harness> = {
  title: "Studio/DiscoveriesEditor",
  component: Harness,
  beforeEach: () => {
    seedDraft(withCodex());
  },
};

export default meta;

type Story = StoryObj<typeof Harness>;

const discoveries = () => useDraftStore.getState().draft.checkpoints[0].discoveries;

export const PicksAndReordersCodexFacts: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByLabelText("Add a discovery"), "people:keeper.debt");
    await userEvent.selectOptions(canvas.getByLabelText("Add a discovery"), "people:keeper.lamp");
    await expect(discoveries()).toEqual(["people:keeper.debt", "people:keeper.lamp"]);
    await userEvent.click(canvas.getByRole("button", { name: "Move discovery 2 up" }));
    await expect(discoveries()).toEqual(["people:keeper.lamp", "people:keeper.debt"]);
    await userEvent.click(canvas.getByRole("button", { name: "Remove discovery 1" }));
    await userEvent.click(canvas.getByRole("button", { name: "Remove discovery 1" }));
    await expect(discoveries()).toBeUndefined();
  },
};

export const NoCodexSaysWhereToStart: Story = {
  beforeEach: () => {
    seedDraft(sampleStory());
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Add codex facts/)).toBeTruthy();
  },
};
