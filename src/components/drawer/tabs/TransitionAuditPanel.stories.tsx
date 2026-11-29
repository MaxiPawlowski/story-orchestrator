import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within, fn } from "@storybook/test";
import type { TransitionAuditView } from "@runtime/transitionAuditView";
import { TransitionAuditPanel } from "./TransitionAuditPanel";

const view: TransitionAuditView = {
  rows: [
    {
      boundary: 3, messageId: 6, from: "The Mill", to: "The Bridge", inCheckpoint: 3, pace: null, early: [],
      leaves: [{ q: "crossed", op: "==", v: true, value: true, source: "read", boundary: 2, since: 2, origin: "r1", reads: ["r1", "r2"], range: { from: 3, to: 5 },
        label: "Crossed the river", quote: "We wade across at the ford." }],
    },
    {
      boundary: 4, messageId: 8, from: "The Bridge", to: "The Keep", inCheckpoint: 1, pace: null, early: ["early-in-checkpoint", "single-read"],
      leaves: [
        { q: "oath", op: "==", v: "sworn", value: "sworn", source: "read", boundary: 4, since: 4, origin: "r3", reads: ["r3"], range: { from: 6, to: 7 }, label: "Oath", quote: "Swear it." },
        { q: "banner", op: "!=", v: "", value: "Red Hand", source: "read", boundary: 4, since: 4, origin: "r3", reads: ["r3"], range: { from: 6, to: 7 }, label: "Banner" },
      ],
    },
  ],
  rate: { fired: 2, early: 1, reasons: { "early-in-checkpoint": 1, "single-read": 1, "no-player-evidence": 0, "roll-decided": 0 } },
};

const meta: Meta<typeof TransitionAuditPanel> = { title: "Drawer/TransitionAuditPanel", component: TransitionAuditPanel };
export default meta;
type Story = StoryObj<typeof TransitionAuditPanel>;

export const Fired: Story = {
  args: { view, onJump: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('[data-so="early-fire-rate"]')).toHaveTextContent("1 of 2 fired transitions flagged as early");
    await expect(canvasElement.querySelectorAll('[data-so="transition-audit-row"][data-early="true"]')).toHaveLength(1);
    await expect(canvasElement.querySelectorAll('[data-so="early-fire"]')).toHaveLength(2);
    await expect(canvasElement.querySelector('[data-so="audit-quote"]')).toHaveTextContent("Swear it.");
    await expect(canvasElement.querySelector('[data-so="audit-leaf"][data-source="read"]')).toHaveTextContent("messages 6-7");
    await userEvent.click(canvas.getByRole("button", { name: "Turn 3" }));
    await expect(args.onJump).toHaveBeenCalledWith(6);
  },
};

export const NothingFired: Story = {
  args: { view: null },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-so="transition-audit"]')).toBeNull();
  },
};
