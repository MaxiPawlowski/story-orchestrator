import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";
import QuestSituationEditor from "./QuestSituationEditor";
import { useDraftStore } from "../draft";
import { situationStory } from "./gameEditorFixtures";
import { seedDraft } from "../stories/fixtures";
import { fitsAt, VIEWPORTS } from "../../../.storybook/fit";

const FirstQuest = () => {
  const quest = useDraftStore((state) => state.draft.quests?.[0]);
  return quest ? <QuestSituationEditor quest={quest} /> : null;
};

const meta: Meta<typeof QuestSituationEditor> = {
  title: "Studio/QuestSituationEditor",
  component: QuestSituationEditor,
  render: () => <FirstQuest />,
};

export default meta;

type Story = StoryObj<typeof QuestSituationEditor>;

const seeded = { beforeEach: () => { seedDraft(situationStory()); } };

const quest = () => useDraftStore.getState().draft.quests?.[0];

export const EditsStakesStakeholdersAndDiscoveries: Story = {
  ...seeded,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('[data-so="field-guide"][data-topic="situations"]')).not.toBeNull();
    const stakes = canvas.getByLabelText("debt stakes");
    await userEvent.clear(stakes);
    await userEvent.type(stakes, "The ferry stops.");
    await expect(quest()?.stakes).toBe("The ferry stops.");
    await userEvent.click(canvas.getByRole("button", { name: "+ Stakeholder" }));
    await userEvent.selectOptions(canvas.getByLabelText("debt stakeholder 2 who"), "keeper");
    await userEvent.type(canvas.getByLabelText("debt stakeholder 2 wants"), "the boat kept");
    await expect(quest()?.stakeholders).toEqual([{ who: "guide", wants: "the debt paid before the river freezes" }, { who: "keeper", wants: "the boat kept" }]);
    await userEvent.click(canvas.getByRole("button", { name: "+ Discovery" }));
    await expect(quest()?.discoveries).toEqual(["people:ferryman.job"]);
    await userEvent.selectOptions(canvas.getByLabelText("debt discovery 1"), "places:boathouse.door");
    await expect(quest()?.discoveries).toEqual(["places:boathouse.door"]);
    await userEvent.click(canvas.getByRole("button", { name: "Remove debt discovery 1" }));
    await expect(quest()?.discoveries).toBeUndefined();
    await userEvent.clear(canvas.getByLabelText("debt stakes"));
    await expect(quest()?.stakes).toBeUndefined();
  },
};

const primary = (canvasElement: HTMLElement) => canvasElement.querySelector('[data-so="quest-situation"]');

export const Phone: Story = { ...seeded, ...fitsAt(VIEWPORTS.phone, primary) };
export const Wide: Story = { ...seeded, ...fitsAt(VIEWPORTS.wide, primary) };
