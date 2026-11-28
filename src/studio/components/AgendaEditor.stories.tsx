import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";
import AgendaEditor from "./AgendaEditor";
import { useDraftStore } from "../draft";
import { agendaStory } from "./gameEditorFixtures";
import { seedDraft } from "../stories/fixtures";
import { fitsAt, VIEWPORTS } from "../../../.storybook/fit";

const meta: Meta<typeof AgendaEditor> = {
  title: "Studio/AgendaEditor",
  component: AgendaEditor,
  args: { memberId: "guide" },
};

export default meta;

type Story = StoryObj<typeof AgendaEditor>;

const seeded = { beforeEach: () => { seedDraft(agendaStory()); } };

const agendas = () => useDraftStore.getState().draft.roster[0].agenda ?? [];

export const EditsWaysEndsPriorityAndAsks: Story = {
  ...seeded,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = "guide agenda debt";
    await expect(canvasElement.querySelector('[data-so="field-guide"][data-topic="adaptive-agendas"]')).not.toBeNull();
    await userEvent.selectOptions(canvas.getByLabelText(`${name} priority`), "5");
    await expect(agendas()[0].priority).toBe(5);
    await userEvent.type(canvas.getByLabelText(`${name} way honest limit`), "never harms a child");
    await expect(agendas()[0].methods?.[0].limit).toBe("never harms a child");
    await userEvent.selectOptions(canvas.getByLabelText(`${name} way honest step 1 asks`), "keeper");
    await expect(agendas()[0].methods?.[0].steps[0].asks).toBe("keeper");
    await userEvent.click(canvas.getByRole("switch", { name: `${name} way honest tried while` }));
    await expect(agendas()[0].methods?.[0].when).toEqual({ all: [] });
    await userEvent.click(canvas.getByRole("button", { name: `+ ${name} way` }));
    await expect(agendas()[0].methods?.map((method) => method.id)).toEqual(["honest", "way-2"]);
    await userEvent.click(canvas.getByRole("button", { name: `+ ${name} way` }));
    await expect(canvas.getByRole("button", { name: `+ ${name} way` })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: `+ ${name} end` }));
    await expect(agendas()[0].ends?.map((end) => end.id)).toEqual(["paid", "end-2"]);
    await userEvent.type(canvas.getByLabelText(`${name} end end-2 label`), "gave up");
    await expect(agendas()[0].ends?.[1].label).toBe("gave up");
    await userEvent.click(within(canvas.getByRole("radiogroup", { name: `${name} plan shape` })).getByRole("radio", { name: "One plan" }));
    await expect(agendas()[0].methods).toBeUndefined();
    await expect(agendas()[0].steps.map((step) => step.text)).toEqual(["takes extra crossings"]);
  },
};

export const AddsAPlan: Story = {
  ...seeded,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("guide new agenda id"), "boat");
    await userEvent.click(canvas.getByRole("button", { name: "+ Plan for The Guide" }));
    await expect(agendas().map((agenda) => agenda.id)).toEqual(["debt", "boat"]);
    await userEvent.type(canvas.getByLabelText("guide agenda boat goal"), "buy a second boat");
    await expect(agendas()[1]).toEqual({ id: "boat", goal: "buy a second boat", steps: [{ text: "" }], pace: "per_n_boundaries" });
    await userEvent.click(canvas.getByRole("button", { name: "Remove guide agenda boat" }));
    await expect(agendas().map((agenda) => agenda.id)).toEqual(["debt"]);
  },
};

const primary = (canvasElement: HTMLElement) => canvasElement.querySelector('[data-so="agenda-editor"]');

export const Phone: Story = { ...seeded, ...fitsAt(VIEWPORTS.phone, primary) };
export const Wide: Story = { ...seeded, ...fitsAt(VIEWPORTS.wide, primary) };
