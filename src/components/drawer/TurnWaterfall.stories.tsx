import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";
import type { TraceProjection, TraceSpan } from "@runtime/turnTrace";
import { TurnWaterfall } from "./TurnWaterfall";

const T0 = 1_700_000_000_000;
const TURN = "chat-a:12:0.abc";

const span = (spanId: string, kind: TraceSpan["kind"], name: string, from: number, to: number, extra: Partial<TraceSpan> = {}): TraceSpan => ({
  spanId, chatId: "chat-a", turnId: TURN, kind, name, startedAt: T0 + from, endedAt: T0 + to, ms: to - from, tokens: { input: null, output: null }, outcome: "ok", ...extra,
});

const view: TraceProjection = {
  untraced: 3,
  turns: [{
    turnId: TURN, chatId: "chat-a", messageId: 12, startedAt: T0,
    spans: [
      span("s1", "judge", "lore", 20, 900, { route: "typesafe", queueMs: 300, tokens: { input: 400, output: 6 } }),
      span("s2", "judge", "director", 950, 2400, { route: "typesafe", tokens: { input: 300, output: 4 } }),
      span("s3", "reply", "Arin", 2450, 9000, { firstTokenMs: 1150 }),
      span("s4", "boundary-work", "boundary 7", 9050, 9060),
      span("s5", "boundary-work", "inner", 9052, 9054, { parent: "s4" }),
      span("s6", "model-call", "read:read", 9100, 21000, { route: "Artemis", tokens: { input: 5200, output: 180 } }),
    ],
  }],
};

const meta: Meta<typeof TurnWaterfall> = {
  title: "Drawer/TurnWaterfall",
  component: TurnWaterfall,
};

export default meta;

type Story = StoryObj<typeof TurnWaterfall>;

export const OneTracedTurn: Story = {
  args: { view },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("region", { name: "Turns" })).toBeInTheDocument();
    await expect(canvas.getByText(/First reply after 3\.6 s/)).toBeInTheDocument();
    await expect(canvas.getByText(/2 judge calls, 1 model calls, 6090 tokens/)).toBeInTheDocument();
    const critical = [...canvasElement.querySelectorAll('[data-so="trace-span"][data-critical="true"]')].map((row) => row.getAttribute("data-kind"));
    await expect(critical).toEqual(["judge", "judge", "reply"]);
    await expect(canvasElement.querySelector('[data-so="trace-untraced"]')).not.toBeNull();
  },
};

export const NoTurnYet: Story = {
  args: { view: { turns: [], untraced: 0 } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-so="trace-empty"]')).not.toBeNull();
  },
};

export const AuthorViewOff: Story = {
  args: { view: null },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-so="turn-trace"]')).toBeNull();
  },
};
