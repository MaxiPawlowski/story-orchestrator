import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, waitFor } from "@storybook/test";
import type { RuntimeSnapshot } from "@runtime/types";
import { InlineMount } from "./InlineMount";

const snapshot = (ready: boolean): RuntimeSnapshot => ({
  ready,
  ui: { authorView: false },
  inline: {
    level: 1, requested: 1, window: 20, categories: {}, newestMessageId: 2,
    byMessage: { 2: [{ id: "progress:transition:2", category: "progress", level: 1, text: "The Ruins: find the sealed door", persona: "player", state: "applied" }] },
  },
  inChat: null,
}) as unknown as RuntimeSnapshot;

const store = (ready: boolean) => {
  let current = snapshot(ready);
  const listeners = new Set<() => void>();
  return {
    read: () => current,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    becomeReady: () => { current = snapshot(true); listeners.forEach((listener) => listener()); },
  };
};

const hostsFor = () => ({
  sync: (messageIds: number[]) => new Map(messageIds.flatMap((messageId) => {
    const host = document.getElementById(`so-mount-mes-${messageId}`);
    return host ? [[messageId, host] as const] : [];
  })),
  slot: () => new Map<number, HTMLElement>(),
  onRebuild: () => () => {},
});

const Chat = ({ ready }: { ready: boolean }) => {
  const [runtime] = useState(() => store(ready));
  (globalThis as { __soMountStore?: ReturnType<typeof store> }).__soMountStore = runtime;
  return (
    <div>
      <div className="mes" data-mesid={2}>
        <div className="mes_text">Message 2</div>
        <div id="so-mount-mes-2" data-so="test-host" />
      </div>
      <InlineMount subscribe={runtime.subscribe} read={runtime.read} hosts={hostsFor()} actions={{ run: fn(), inspect: fn() }}
        inChatActions={{ fill: fn(() => ({ ok: true as const })), openSheet: fn() }} />
    </div>
  );
};

const meta: Meta<typeof Chat> = {
  title: "Inline/InlineMount",
  component: Chat,
};

export default meta;

type Story = StoryObj<typeof Chat>;

export const RendersTheTimelineOnceTheStoryIsReady: Story = {
  args: { ready: false },
  play: async ({ canvasElement }) => {
    const host = canvasElement.querySelector("#so-mount-mes-2") as HTMLElement;
    await expect(host.querySelector('[data-so="inline-line"]')).toBeNull();
    (globalThis as { __soMountStore?: { becomeReady: () => void } }).__soMountStore?.becomeReady();
    await waitFor(() => expect(host.querySelector('[data-so="inline-line"]')).not.toBeNull());
  },
};
