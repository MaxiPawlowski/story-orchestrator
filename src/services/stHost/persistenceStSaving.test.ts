const host = { stSaving: false, sent: 0, chatId: "chat-1" };

jest.mock("./context", () => ({
  getContext: () => ({
    chatId: host.chatId,
    groupId: "g1",
    getRequestHeaders: () => ({ "Content-Type": "application/json" }),
    saveMetadata: async () => {
      if (host.stSaving) return;
      host.sent += 1;
      await fetch("/api/chats/group/save", { method: "POST", body: "{}" });
    },
  }),
}));

jest.mock("./saveBusy", () => ({ hostChatSaving: () => host.stSaving }));

type Deferred = { resolve: (response: { ok: boolean; status: number; json: () => Promise<unknown> }) => void };
const pending: Deferred[] = [];

globalThis.fetch = ((_url: string) => new Promise((resolve) => { pending.push({ resolve }); })) as unknown as typeof fetch;

import { installSaveWatcher, observeNextSave, saveOpenChat } from "./persistence";

const answer = (status: number) => pending.shift()!.resolve({ ok: status < 300, status, json: async () => ({}) });
const until = async (condition: () => boolean, ms = 3000) => {
  const deadline = Date.now() + ms;
  while (!condition() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
};

beforeAll(async () => {
  installSaveWatcher();
  await new Promise((resolve) => setTimeout(resolve, 0));
});
beforeEach(() => {
  host.stSaving = false;
  host.sent = 0;
  host.chatId = "chat-1";
});

describe("G3: ST still inside its own save with no request in flight (caches written after the fetch)", () => {
  it("a save ST drops then is reported busy, not 'no save request went out'", async () => {
    host.stSaving = true;
    expect(await observeNextSave(200)).toMatchObject({ requested: false, timedOut: true, busy: true });
  });

  it("is sent again once ST's save ends, so the observation settles on a real request", async () => {
    host.stSaving = true;
    const asked = saveOpenChat("persist");
    await until(() => host.sent > 0, 150);
    expect(host.sent).toBe(0);
    host.stSaving = false;
    await until(() => pending.length === 1);
    expect(host.sent).toBe(1);
    answer(200);
    const result = await asked;
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await result.observed).toMatchObject({ requested: true, ok: true, status: 200 });
  });

  it("with ST idle a save that never went out stays a plain timeout", async () => {
    expect((await observeNextSave(50)).busy).toBeFalsy();
  });
});
