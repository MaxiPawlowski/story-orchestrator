import { TurnBridge } from "./turnBridge";
import type { RuntimeManager } from "./runtimeManager";
import { testOwnership } from "../../test/findings/testOwnership";

const handlers = new Map<string, (...args: unknown[]) => unknown>();
type Row = { send_date: string; name: string; is_user: boolean; mes: string; swipes?: string[]; swipe_id?: number; extra?: Record<string, unknown> };
const host = { chat: [] as Row[], chatId: "older-chat" };

jest.mock("./storyLibrary", () => ({ listStoryRecords: () => [] }));
jest.mock("@services/STAPI", () => ({
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  getContext: () => ({ chat: host.chat, chatId: host.chatId, chatMetadata: {}, saveMetadata: () => undefined }),
  isHostGenerating: () => false,
  subscribeToHostEvents: (entries: Array<{ eventName: string; handler: (...args: unknown[]) => unknown }>) => {
    for (const entry of entries) handlers.set(entry.eventName, entry.handler);
    return () => handlers.clear();
  },
}));

const settle = async () => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
};

const emit = async (eventName: string, ...args: unknown[]) => {
  await handlers.get(eventName)?.(...args);
  await settle();
};

function harness(lastMessageId: number) {
  const order: string[] = [];
  const engine = { lastMessageId };
  const manager = {
    commitBoundary: jest.fn(async (at?: number) => { order.push(`commit ${at}`); }),
    fireAfterSpeak: jest.fn(async () => undefined),
    rollbackFromMessage: jest.fn(async (id: number) => { order.push(`rollback ${id}`); }),
    rollbackOnEnter: jest.fn(async () => false),
    loadSelectedFromChat: jest.fn(async () => undefined),
    reapplyPromptBlocks: jest.fn(),
    reapplyCopilotNudge: jest.fn(),
    getOwnership: () => testOwnership(),
    getRunContext: () => ({}),
    getEngineState: () => engine,
    notify: jest.fn(),
  };
  new TurnBridge(manager as unknown as RuntimeManager).start();
  return { order, engine };
}

const row = (index: number, isUser = index % 2 === 1): Row => ({ send_date: `t${index}`, name: isUser ? "Max" : "Belle", is_user: isUser, mes: `line ${index}` });

beforeEach(() => {
  handlers.clear();
  host.chatId = "older-chat";
  host.chat = [0, 1, 2, 3, 4].map((index) => row(index));
});

describe("v3.0 58 G3: Deep Swipe's reply, made while the chat is cut back", () => {
  const deepSwipe = async (target: number, temp: boolean) => {
    const tail = host.chat.slice(target);
    host.chat.length = target;
    host.chat.push({ ...row(target, true), mes: "Execute.", ...(temp ? { extra: { isSmallSys: true, isDeepSwipeTemp: true } } : {}) });
    host.chat.push(row(target + 1, false));
    const id = host.chat.length - 1;
    await handlers.get("MESSAGE_RECEIVED")?.(id, "normal");
    await handlers.get("CHARACTER_MESSAGE_RENDERED")?.(id, "normal");
    host.chat.length = target;
    host.chat.push(...tail);
    await settle();
  };

  it("commits no boundary and rolls nothing back, after a chat open and in a running session", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    await deepSwipe(2, true);
    await deepSwipe(1, true);
    expect(order).toEqual([]);
  });

  it("control: the same cut chat without the temp row commits the stale id, which is what the guard stops", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    await deepSwipe(2, false);
    expect(order).toEqual(["commit 3"]);
  });

  it("the next real reply after the splice commits as usual", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    await deepSwipe(2, true);
    host.chat.push(row(5, false));
    await emit("CHARACTER_MESSAGE_RENDERED", 5, "normal");
    expect(order).toEqual(["commit 5"]);
  });
});

describe("a render for a message older than the engine's last boundary", () => {
  it("after a chat open commits no boundary and rolls nothing back", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    await emit("CHARACTER_MESSAGE_RENDERED", 2);
    await emit("CHARACTER_MESSAGE_RENDERED", "2", "normal");
    await emit("MESSAGE_RECEIVED", 0);
    expect(order).toEqual([]);
  });

  it("the newest reply still commits", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    host.chat.push(row(5, false));
    await emit("CHARACTER_MESSAGE_RENDERED", 5, "normal");
    expect(order).toEqual(["commit 5"]);
  });

  it("a re-render of the engine's own last message is not stepped back over", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    await emit("CHARACTER_MESSAGE_RENDERED", 4);
    expect(order).toEqual(["commit 4"]);
  });

  it("a regenerate render of an older message commits", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    await emit("CHARACTER_MESSAGE_RENDERED", 2, "regenerate");
    expect(order).toEqual(["commit 2"]);
  });

  it("a swipe marks the older message it rendered", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    host.chat[2] = { ...row(2, false), swipes: ["line 2", ""], swipe_id: 1, mes: "" };
    await emit("MESSAGE_SWIPED", 2);
    host.chat[2] = { ...row(2, false), swipes: ["line 2", "line 2b"], swipe_id: 1, mes: "line 2b" };
    await emit("CHARACTER_MESSAGE_RENDERED", 2);
    expect(order).toEqual(["rollback 2", "commit 2"]);
  });

  it("an edit marks the older message it rendered", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    await emit("MESSAGE_EDITED", 2);
    await emit("CHARACTER_MESSAGE_RENDERED", 2);
    expect(order).toEqual(["rollback 2", "commit 2"]);
  });

  it("a mark is spent by one render", async () => {
    const { order } = harness(4);
    await emit("CHAT_CHANGED");
    await emit("MESSAGE_EDITED", 2);
    await emit("CHARACTER_MESSAGE_RENDERED", 2);
    await emit("CHAT_CHANGED");
    await emit("CHARACTER_MESSAGE_RENDERED", 2);
    expect(order).toEqual(["rollback 2", "commit 2"]);
  });

  it("an engine ahead of the chat does not swallow the chat's newest reply", async () => {
    const { order } = harness(9);
    await emit("CHAT_CHANGED");
    await emit("CHARACTER_MESSAGE_RENDERED", 4, "normal");
    expect(order).toEqual(["commit 4"]);
  });
});
