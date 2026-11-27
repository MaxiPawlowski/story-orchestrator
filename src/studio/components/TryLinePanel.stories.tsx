import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import TryLinePanel from "./TryLinePanel";
import { sampleStory, seedDraft } from "../stories/fixtures";
import type { StoryDraft } from "../draft";

const testedStory = (): StoryDraft => {
  const story = sampleStory();
  return {
    ...story,
    qualities: (story.qualities ?? []).map((quality) => (quality.key === "route" ? { ...quality, commit_evidence: { stealth: "sneak|slip in" } } : quality)),
    roster: [{ id: "guide", name: "The Guide", topics: [{ id: "relic", keys: ["relic"], tiers: [{ cue: "the relic is older than the ruins" }] }] }],
  } as StoryDraft;
};

const meta: Meta<typeof TryLinePanel> = {
  title: "Studio/TryLinePanel",
  component: TryLinePanel,
};

export default meta;

type Story = StoryObj<typeof TryLinePanel>;

export const RaisesATopicAndPassesEvidence: Story = {
  beforeEach: () => { seedDraft(testedStory()); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("A player line"), "We sneak in by stealth to reach the relic.");
    await waitFor(() => expect(canvasElement.querySelector('[data-so="try-line-topic"][data-topic="relic"]')).not.toBeNull());
    await expect(canvasElement.querySelector('[data-so="try-line-evidence"][data-key="route"][data-value="stealth"]')?.getAttribute("data-passes")).toBe("true");
  },
};

export const HoldsANegatedLine: Story = {
  beforeEach: () => { seedDraft(testedStory()); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("A player line"), "We won't sneak in.");
    await waitFor(() => expect(canvasElement.querySelector('[data-so="try-line-evidence"][data-key="route"]')?.getAttribute("data-passes")).toBe("false"));
    await expect(canvas.getByText(/held: negated/)).toBeInTheDocument();
    await expect(canvasElement.querySelector('[data-so="try-line-no-topics"]')).not.toBeNull();
  },
};

export const OutOfCharacter: Story = {
  beforeEach: () => { seedDraft(testedStory()); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("A player line"), "(OOC: is the relic here?)");
    await waitFor(() => expect(canvasElement.querySelector('[data-so="try-line-ooc"]')).not.toBeNull());
    await expect(canvasElement.querySelector('[data-so="try-line-topic"]')).toBeNull();
  },
};

export const SchemaErrors: Story = {
  beforeEach: () => { seedDraft({ ...sampleStory(), transitions: [{ from: "start", to: "nowhere", priority: 0, gate: { all: [] } }] } as StoryDraft); },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Fix the schema errors first/)).toBeInTheDocument();
  },
};
