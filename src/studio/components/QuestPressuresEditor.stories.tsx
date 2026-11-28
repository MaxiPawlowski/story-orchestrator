import type { Meta, StoryObj } from "@storybook/react";
import { expect, fireEvent, userEvent, within } from "@storybook/test";
import QuestPressuresEditor from "./QuestPressuresEditor";
import { useDraftStore } from "../draft";
import { situationStory } from "./gameEditorFixtures";
import { seedDraft } from "../stories/fixtures";
import { fitsAt, VIEWPORTS } from "../../../.storybook/fit";

const FirstQuest = () => {
  const quest = useDraftStore((state) => state.draft.quests?.[0]);
  return quest ? <QuestPressuresEditor quest={quest} /> : null;
};

const meta: Meta<typeof QuestPressuresEditor> = {
  title: "Studio/QuestPressuresEditor",
  component: QuestPressuresEditor,
  render: () => <FirstQuest />,
};

export default meta;

type Story = StoryObj<typeof QuestPressuresEditor>;

const seeded = { beforeEach: () => { seedDraft(situationStory()); } };

const pressures = () => useDraftStore.getState().draft.quests?.[0].pressures ?? [];

export const EditsPressureRulesAndThresholds: Story = {
  ...seeded,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = "debt pressure creditors";
    await expect(canvasElement.querySelector('[data-so="field-guide"][data-topic="quest-pressures"]')).not.toBeNull();
    const max = canvas.getByLabelText(`${name} max`);
    fireEvent.change(max, { target: { value: "6" } });
    await expect(pressures()[0].max).toBe(6);
    await userEvent.click(canvas.getByRole("button", { name: `+ ${name} recede rule` }));
    await userEvent.click(within(canvas.getByRole("radiogroup", { name: `${name} recede rule 1 kind` })).getByRole("radio", { name: "Every days" }));
    await expect(pressures()[0].recede).toEqual([{ every: { days: 1 } }]);
    await userEvent.click(canvas.getByRole("button", { name: `+ ${name} threshold` }));
    await expect(pressures()[0].at.map((threshold) => threshold.value)).toEqual([4, 6]);
    await userEvent.type(canvas.getByLabelText(`${name} threshold 2 label`), "the ferry is seized");
    await expect(pressures()[0].at[1]).toEqual({ value: 6, label: "the ferry is seized" });
    await userEvent.click(canvas.getByRole("switch", { name: `${name} shown to the player when` }));
    await expect(pressures()[0].visible_when).toEqual({ all: [] });
    await userEvent.type(canvas.getByLabelText("debt new pressure id"), "Bad id");
    await expect(canvas.getByRole("button", { name: "+ Pressure" })).toBeDisabled();
    await userEvent.clear(canvas.getByLabelText("debt new pressure id"));
    await userEvent.type(canvas.getByLabelText("debt new pressure id"), "flood");
    await userEvent.click(canvas.getByRole("button", { name: "+ Pressure" }));
    await expect(pressures().map((pressure) => pressure.id)).toEqual(["creditors", "flood"]);
    await userEvent.click(canvas.getByRole("button", { name: "Remove debt pressure flood" }));
    await expect(pressures().map((pressure) => pressure.id)).toEqual(["creditors"]);
  },
};

const primary = (canvasElement: HTMLElement) => canvasElement.querySelector('[data-so="quest-pressures"]');

export const Phone: Story = { ...seeded, ...fitsAt(VIEWPORTS.phone, primary) };
export const Wide: Story = { ...seeded, ...fitsAt(VIEWPORTS.wide, primary) };
