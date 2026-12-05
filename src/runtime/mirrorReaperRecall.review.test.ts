import type { ChatOwner, ChatPresence, ConfirmAnswer } from "@services/STAPI";
import { couldNot, wrote } from "@utils/writeResult";
import { lifetimeOwnership, OrphanRegistry, ownerMarkerContent, reapQuestion } from "./mirrorReaper";
import { mirrorLorebookName } from "./memoryMirror";
import { MirrorReaper, type MirrorReaperDeps } from "./mirrorReaperCore";
import { recallCollectionOf } from "./recallIndex";
import { testOwnership } from "../../test/findings/testOwnership";

const owner = (chatId: string): ChatOwner => ({ chatId, integrity: "i-9", groupId: "grp-9", avatar: null });
const marker = (chatId: string) => ownerMarkerContent(owner(chatId), "2026-12-05T00:00:00.000Z");
const bookOf = (chatId: string) => mirrorLorebookName("Lantern Ferry", chatId);
const indexOf = (chatId: string) => recallCollectionOf(chatId, "transformers");

const harness = (books: Map<string, string | null>, answer: ConfirmAnswer, patch: Partial<MirrorReaperDeps> = {}) => {
  const calls = { asked: [] as Array<string | null>, purged: [] as string[], journal: [] as string[] };
  const deps: MirrorReaperDeps = {
    listLorebooks: () => [...books.keys()],
    readMarker: async (book) => books.get(book) ?? null,
    probeChat: async (): Promise<ChatPresence> => "absent",
    confirm: async (_book, _chat, _title, index) => { calls.asked.push(index); return answer; },
    deleteLorebook: async (name) => { books.delete(name); return wrote({ name }); },
    recallIndexOf: indexOf,
    purgeIndex: async (collection) => { calls.purged.push(collection); return wrote({ name: collection }); },
    notify: () => undefined,
    record: (decision) => { calls.journal.push(decision.summary); },
    registry: new OrphanRegistry(),
    ownership: testOwnership(),
    ...patch,
  };
  return { reaper: new MirrorReaper(deps), calls };
};

describe("plan 80.1: a deleted chat's recall index goes with its memory book", () => {
  it("offers the chat's own index in the same question and purges it after a yes", async () => {
    const { reaper, calls } = harness(new Map([[bookOf("chat-7"), marker("chat-7")], [bookOf("chat-8"), marker("chat-8")]]), "confirmed");
    expect(await reaper.onChatDeleted("chat-7")).toEqual([{ book: bookOf("chat-7"), result: "deleted" }]);
    expect(calls.asked).toEqual([indexOf("chat-7")]);
    expect(calls.purged).toEqual([indexOf("chat-7")]);
    expect(calls.purged).not.toContain(indexOf("chat-8"));
    expect(calls.journal.some((line) => line.startsWith("Deleted the recall index of"))).toBe(true);
  });

  it("keeps the index when the player keeps the book", async () => {
    const { reaper, calls } = harness(new Map([[bookOf("chat-7"), marker("chat-7")]]), "declined");
    await reaper.onChatDeleted("chat-7");
    expect(calls.asked).toEqual([indexOf("chat-7")]);
    expect(calls.purged).toEqual([]);
  });

  it("never offers or purges an index for a book whose marker names another chat", async () => {
    const { reaper, calls } = harness(new Map([[bookOf("chat-7"), marker("chat-70")]]), "confirmed");
    expect(await reaper.onChatDeleted("chat-7")).toEqual([{ book: bookOf("chat-7"), result: "not-ours" }]);
    expect(calls.asked).toEqual([]);
    expect(calls.purged).toEqual([]);
  });

  it("journals an index it could not delete, and the book stays deleted", async () => {
    const { reaper, calls } = harness(new Map([[bookOf("chat-7"), marker("chat-7")]]), "confirmed", { purgeIndex: async () => couldNot("vector purge failed: 500") });
    expect(await reaper.onChatDeleted("chat-7")).toEqual([{ book: bookOf("chat-7"), result: "deleted" }]);
    expect(calls.journal).toContainEqual(expect.stringContaining("vector purge failed: 500"));
  });

  it("does not purge after the extension stopped", async () => {
    const lifetime = lifetimeOwnership();
    let stop = () => undefined as void;
    const { reaper, calls } = harness(new Map([[bookOf("chat-7"), marker("chat-7")]]), "confirmed", {
      ownership: lifetime.ownership,
      deleteLorebook: async (name) => { stop(); return wrote({ name }); },
    });
    stop = () => lifetime.end();
    await reaper.onChatDeleted("chat-7");
    expect(calls.purged).toEqual([]);
  });

  it("names both in the question only when there is an index", () => {
    expect(reapQuestion(bookOf("chat-7"), "chat-7", "Lantern Ferry", indexOf("chat-7"))).toContain("lorebook and a recall index. Delete both too?");
    expect(reapQuestion(bookOf("chat-7"), "chat-7", "Lantern Ferry")).toContain("Delete that lorebook too?");
  });

  it("derives one index per chat, so two chats never share one", () => {
    expect(indexOf("chat-7")).not.toBe(indexOf("chat-70"));
    expect(indexOf("chat-7")).toBe(indexOf("chat-7"));
  });
});
