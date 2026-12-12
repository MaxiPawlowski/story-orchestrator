import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, waitFor, within } from "@storybook/test";
import type { RuntimeSnapshot } from "@runtime/types";
import { StateTable } from "./StateSection";
import "../author.css";

const snapshot = {
  boundary: 4,
  blackboard: { has_key: true, guardian_respect: 2, door_open: false },
  pendingDeltas: [],
  gateQualities: ["door_open"],
  blackboardMeta: {
    has_key: { version: 2, latched: false, source: "extractor", evidence: "I pick up the brass key." },
    guardian_respect: { version: 1, latched: false, source: "code" },
    door_open: { version: 1, latched: true, source: "extractor" },
  },
} as unknown as RuntimeSnapshot;

const meta: Meta<typeof StateTable> = {
  title: "Drawer/StateTable",
  component: StateTable,
  decorators: [(Story) => <div className="so-console" data-author="true"><div className="so-console-main"><Story /></div></div>],
};
export default meta;
type Story = StoryObj<typeof StateTable>;

export const RereadOneValue: Story = {
  args: { snapshot, onReread: fn(async () => true) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const buttons = canvasElement.querySelectorAll('[data-so="state-reread"]');
    await expect(buttons).toHaveLength(1);
    await expect(canvasElement.querySelector('[data-key="has_key"] [data-so="state-reread"]')).not.toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Reread just has_key from the chat" }));
    await expect(args.onReread).toHaveBeenCalledWith("has_key");
    await waitFor(() => expect(canvasElement.querySelector('[data-so="state-reread"]')).toHaveAttribute("data-state", "done"));
  },
};

export const ReadFailed: Story = {
  args: { snapshot, onReread: fn(async () => false) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Reread just has_key from the chat" }));
    await waitFor(() => expect(canvasElement.querySelector('[data-so="state-reread"]')).toHaveTextContent("Could not read"));
  },
};

export const NoAction: Story = {
  args: { snapshot },
  render: (args) => <StateTable snapshot={args.snapshot} />,
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('[data-so="state-reread"]')).toHaveLength(0);
  },
};
