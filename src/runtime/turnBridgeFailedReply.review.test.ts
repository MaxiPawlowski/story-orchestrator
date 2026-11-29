import { TurnBridge } from "./turnBridge";
import type { RuntimeManager } from "./runtimeManager";
import { FailedReplyRecovery } from "./failedReply";
import { testOwnership } from "../../test/findings/testOwnership";
import { wrote } from "@utils/writeResult";

const handlers = new Map<string, (...args: unknown[]) => unknown>();
let chat: Array<Record<string, unknown>> = [];

jest.mock("@services/STAPI", () => ({
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,
  getContext: () => ({ chat, chatId: "chat-a" }),
  isHostGenerating: () => false,
  subscribeToHostEvents: (entries: Array<{ eventName: string; handler: (...args: unknown[]) => unknown }>) => {
    for (const entry of entries) handlers.set(entry.eventName, entry.handler);
    return () => handlers.clear();
  },
}));

const emit = async (eventName: string, ...args: unknown[]) => {
  await handlers.get(eventName)?.(...args);
};

const makeManager = () => ({
  commitBoundary: jest.fn(async () => undefined),
  fireAfterSpeak: jest.fn(async () => undefined),
  rollbackFromMessage: jest.fn(async () => undefined),
  rollbackOnEnter: jest.fn(async () => false),
  loadSelectedFromChat: jest.fn(async () => undefined),
  reapplyPromptBlocks: jest.fn(),
  reapplyCopilotNudge: jest.fn(),
  getOwnership: () => testOwnership(),
  getRunContext: () => ({ chatId: "chat-a", storyId: "s", storyHash: "h", sessionEpoch: 1, windowRevision: 0 }),
  getEngineState: () => null,
  notify: jest.fn(),
});

const player = { is_user: true, mes: "Where is the gate?" };
const blank = (name = "Belle") => ({ name, is_user: false, mes: "", swipe_id: 0, swipes: [""], extra: {} });

const wire = (bridge: TurnBridge) => {
  const journal: string[] = [];
  const recovery = new FailedReplyRecovery({
    storyChat: () => "chat-a",
    openChat: () => "chat-a",
    row: (messageId) => chat[messageId],
    chatLength: () => chat.length,
    busy: () => false,
    errored: () => true,
    removeLast: async (row) => {
      if (chat[chat.length - 1] !== row) return wrote();
      chat.pop();
      return wrote();
    },
    retry: async () => wrote(),
    ownership: () => testOwnership(),
    journal: (summary) => { journal.push(summary); },
    changed: () => undefined,
    wait: async () => undefined,
  });
  bridge.setFailedReplySeam({ claims: (messageId, type) => recovery.claims(messageId, type), playerSent: () => recovery.clear() });
  return { recovery, journal };
};

describe("TurnBridge: a reply whose generation failed at the backend", () => {
  beforeEach(() => {
    handlers.clear();
    chat = [];
  });

  it("counts no turn for the blank message, removes it and keeps the failure for the player until they write again", async () => {
    const manager = makeManager();
    const bridge = new TurnBridge(manager as unknown as RuntimeManager);
    bridge.start();
    chat = [player, blank()];
    const { recovery, journal } = wire(bridge);

    await emit("MESSAGE_RECEIVED", 1, "normal");
    await emit("CHARACTER_MESSAGE_RENDERED", 1, "normal");
    await recovery.settled();

    expect(manager.fireAfterSpeak).not.toHaveBeenCalled();
    expect(manager.commitBoundary).not.toHaveBeenCalled();
    expect(chat).toEqual([player]);
    expect(journal).toHaveLength(1);
    expect(recovery.current()?.members).toEqual(["Belle"]);

    await emit("MESSAGE_SENT", 2);
    expect(recovery.current()).toBeNull();
  });

  it("the round's other members still count their real replies", async () => {
    const manager = makeManager();
    const bridge = new TurnBridge(manager as unknown as RuntimeManager);
    bridge.start();
    chat = [player, blank("Belle"), { ...blank("Arin"), mes: "Arin points north." }];
    const { recovery } = wire(bridge);

    await emit("MESSAGE_RECEIVED", 1, "normal");
    await emit("MESSAGE_RECEIVED", 2, "normal");
    await recovery.settled();

    expect(manager.commitBoundary).toHaveBeenCalledTimes(1);
    expect(manager.commitBoundary).toHaveBeenCalledWith(2);
    expect(chat).toHaveLength(3);
  });

  it("negative control: a reply with visible text is never claimed", async () => {
    const manager = makeManager();
    const bridge = new TurnBridge(manager as unknown as RuntimeManager);
    bridge.start();
    chat = [player, { ...blank(), mes: "Belle points north." }];
    const { recovery } = wire(bridge);

    await emit("MESSAGE_RECEIVED", 1, "normal");

    expect(manager.commitBoundary).toHaveBeenCalledTimes(1);
    expect(recovery.current()).toBeNull();
  });
});
