import React, { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import { expect, fireEvent, userEvent, within } from "@storybook/test";
import type { GateNode } from "@engine/index";
import { FieldGuide, LabeledNumber, SwitchGate } from "./StudioFields";
import { sampleStory } from "../stories/fixtures";

const Fields = () => {
  const [gate, setGate] = useState<GateNode | undefined>(undefined);
  const [count, setCount] = useState(3);
  return (
    <div className="flex flex-col gap-2">
      <span>Stakes<FieldGuide topic="situations" /></span>
      <LabeledNumber label="Count" value={count} min={1} max={5} onChange={setCount} />
      <output data-so="count">{count}</output>
      <SwitchGate label="Only when" text="Only when" gate={gate} qualities={sampleStory().qualities} onChange={setGate} />
      <output data-so="gate">{gate ? "on" : "off"}</output>
    </div>
  );
};

const meta: Meta<typeof Fields> = {
  title: "Studio/StudioFields",
  component: Fields,
};

export default meta;

type Story = StoryObj<typeof Fields>;

export const GuideLinkNumberAndGateSwitch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Help: / }));
    await expect(canvas.getByRole("note")).toHaveTextContent("Open in the guide");
    const count = canvas.getByLabelText("Count");
    fireEvent.change(count, { target: { value: "9" } });
    await expect(canvasElement.querySelector('[data-so="count"]')).toHaveTextContent("3");
    fireEvent.change(count, { target: { value: "4" } });
    await expect(canvasElement.querySelector('[data-so="count"]')).toHaveTextContent("4");
    await userEvent.click(canvas.getByRole("switch", { name: "Only when" }));
    await expect(canvasElement.querySelector('[data-so="gate"]')).toHaveTextContent("on");
  },
};
