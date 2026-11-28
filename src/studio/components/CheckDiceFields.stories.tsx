import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";
import CheckDiceFields from "./CheckDiceFields";
import { ChecksEditor } from "./ChecksEditor";
import { useDraftStore } from "../draft";
import { checkDiceStory } from "./gameEditorFixtures";
import { seedDraft } from "../stories/fixtures";
import { fitsAt, VIEWPORTS } from "../../../.storybook/fit";

const meta: Meta<typeof CheckDiceFields> = {
  title: "Studio/CheckDiceFields",
  component: CheckDiceFields,
  render: () => <ChecksEditor />,
};

export default meta;

type Story = StoryObj<typeof CheckDiceFields>;

const seeded = { beforeEach: () => { seedDraft(checkDiceStory()); } };

const check = () => useDraftStore.getState().draft.checkpoints[1].checks?.[0];

export const EditsAdvantageCostsCueAndPush: Story = {
  ...seeded,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = "Check climb at infiltrate";
    await expect(canvasElement.querySelector('[data-so="field-guide"][data-topic="check-dice"]')).not.toBeNull();
    await userEvent.selectOptions(canvas.getByLabelText(`${name} advantage`), "-2");
    await expect(check()?.advantage).toBe(-2);
    await userEvent.selectOptions(canvas.getByLabelText(`${name} advantage`), "0");
    await expect(check()?.advantage).toBeUndefined();
    await userEvent.click(canvas.getByRole("button", { name: `+ ${name} cost` }));
    await userEvent.type(canvas.getByLabelText(`${name} cost 2`), "a guard notices");
    await expect(check()?.outcome?.costs).toEqual(["the rope frays", "a guard notices"]);
    await userEvent.type(canvas.getByLabelText(`${name} twist cue`), "an old debt surfaces");
    await expect(check()?.outcome?.twist_cue).toBe("an old debt surfaces");
    await userEvent.type(canvas.getByLabelText(`${name} push cost`), "the rope snaps");
    await expect(check()?.push_cost).toBe("the rope snaps");
    await userEvent.click(canvas.getByRole("button", { name: `Remove ${name} cost 1` }));
    await expect(check()?.outcome?.costs).toEqual(["a guard notices"]);
  },
};

const primary = (canvasElement: HTMLElement) => canvasElement.querySelector('[data-so="check-dice-fields"]');

export const Phone: Story = { ...seeded, ...fitsAt(VIEWPORTS.phone, primary) };
export const Wide: Story = { ...seeded, ...fitsAt(VIEWPORTS.wide, primary) };
