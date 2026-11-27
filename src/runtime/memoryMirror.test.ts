import { hashMemoryText } from "@memory/stores";
import type { MemoryEntry } from "@memory/types";
import type { ChatLorebookBinding, ChatOwner, Lorebook } from "@services/STAPI";
import { mirrorComment, mirroredEntries, mirrorLorebookName, syncMemoryMirror, type MemoryMirrorHost, type MemoryMirrorInput } from "./memoryMirror";
import { OWNER_COMMENT, ownerMarkerContent, parseOwnerMarker } from "./mirrorReaper";
import { testOwnership } from "../../test/findings/testOwnership";

type FakeEntry = { uid: number; comment: string; content: string; key: string[]; disable: boolean };

const fakeHost = (options: { chatId?: string | null; books?: Record<string, FakeEntry[]>; slot?: string } = {}) => {
  const books = new Map<string, FakeEntry[]>(Object.entries(options.books ?? {}));
  const state = { chatId: options.chatId === undefined ? "chat-a" : options.chatId, slot: options.slot ?? "" };
  const calls = { created: [] as string[], upserts: [] as string[], disabled: [] as string[][], binds: [] as Array<{ name: string; replaceable: string[] }> };
  const host: MemoryMirrorHost = {
    ownership: testOwnership(),
    getChatId: () => state.chatId,
    ensureLorebook: jest.fn(async (name: string) => {
      if (books.has(name)) return { name, created: false };
      books.set(name, []);
      calls.created.push(name);
      return { name, created: true };
    }),
    loadLorebook: async (name: string) => (books.has(name) ? { entries: Object.fromEntries(books.get(name)!.map((entry) => [entry.uid, entry])) } as unknown as Lorebook : null),
    upsertWIEntry: jest.fn(async (lorebook: string, comment: string, content: string, keys: string[] = [], options: { live?: boolean } = {}) => {
      const book = books.get(lorebook);
      if (!book) return "failed" as const;
      calls.upserts.push(comment);
      const found = book.find((entry) => entry.comment === comment);
      if (found && found.content.trim() === content.trim() && !(options.live && found.disable)) return "unchanged" as const;
      if (found) {
        Object.assign(found, { content, key: keys, disable: false });
        return "updated" as const;
      }
      book.push({ uid: book.length, comment, content, key: keys, disable: false });
      return "created" as const;
    }),
    disableWIEntry: jest.fn(async (lorebook: string, comments: string | string[]) => {
      const list = Array.isArray(comments) ? comments : [comments];
      calls.disabled.push(list);
      for (const entry of books.get(lorebook) ?? []) if (list.includes(entry.comment)) entry.disable = true;
      return { ok: true as const, changed: true };
    }),
    bindChatLorebook: (name: string, replaceable: string[] = []): ChatLorebookBinding => {
      calls.binds.push({ name, replaceable });
      if (state.slot === name) return "already-bound";
      if (state.slot && books.has(state.slot) && !replaceable.includes(state.slot)) return "occupied";
      state.slot = name;
      return "bound";
    },
  };
  return { host, books, state, calls };
};

let seq = 0;
const memory = (patch: Partial<MemoryEntry> = {}) => ({
  id: `m${++seq}`,
  tier: "session_details",
  text: `Arin owes Max a favour (${seq}).`,
  type: "relationship",
  importance: 2,
  expiration: "permanent",
  entities: ["Arin", "Max"],
  confidence: 1,
  activationTriggers: [],
  evidence: "",
  createdAt: 1,
  recallCount: 0,
  ...patch,
}) as MemoryEntry;

const input = (entries: MemoryEntry[], patch: Partial<MemoryMirrorInput> = {}): MemoryMirrorInput => ({ title: "Crossing", entries, writes: {}, book: null, ...patch });
const bookA = mirrorLorebookName("Crossing", "chat-a");
const enabledComments = (entries: FakeEntry[] = []) => entries.filter((entry) => !entry.disable).map((entry) => entry.comment);

describe("harvest 2026-11-08 B1: a renamed mirror book is followed, not replaced", () => {
  const marked = (chatId: string): FakeEntry => ({ uid: 99, comment: OWNER_COMMENT, content: ownerMarkerContent({ chatId, integrity: null, groupId: "g", avatar: null }, "2026-11-08T00:00:00.000Z", "Crossing"), key: [], disable: true });
  const withListing = (world: ReturnType<typeof fakeHost>) => {
    world.host.listLorebooks = () => [...world.books.keys()];
    world.host.readWIEntry = async (book, comment) => world.books.get(book)?.find((entry) => entry.comment === comment) ?? null;
    return world;
  };

  it("adopts the listed book whose so-owner marker names this chat and writes nothing into a new one", async () => {
    const entry = memory();
    const world = withListing(fakeHost({ books: { "My renamed memories": [marked("chat-a"), { uid: 0, comment: mirrorComment(entry), content: entry.text, key: [], disable: false }] } }));
    const result = await syncMemoryMirror(input([entry], { book: { name: bookA, chatId: "chat-a" }, writes: { [mirrorComment(entry)]: hashMemoryText(entry.text) } }), world.host);
    expect(result?.book).toEqual({ name: "My renamed memories", chatId: "chat-a" });
    expect(world.calls.created).toEqual([]);
    expect(world.books.has(bookA)).toBe(false);
  });

  it("control: a marker naming another chat is not adopted; the book is created as before", async () => {
    const world = withListing(fakeHost({ books: { "Someone else's memories": [marked("chat-b")] } }));
    const result = await syncMemoryMirror(input([memory()], { book: { name: bookA, chatId: "chat-a" } }), world.host);
    expect(result?.book?.name).toBe(bookA);
    expect(world.calls.created).toEqual([bookA]);
    expect(enabledComments(world.books.get("Someone else's memories"))).toEqual([]);
  });

  it("a recorded book that is still listed reads no markers", async () => {
    const world = withListing(fakeHost({ books: { [bookA]: [], "Other": [marked("chat-a")] } }));
    const reads = jest.spyOn(world.host, "readWIEntry");
    await syncMemoryMirror(input([memory()], { book: { name: bookA, chatId: "chat-a" } }), world.host);
    expect(reads).not.toHaveBeenCalled();
  });
});

describe("syncMemoryMirror", () => {
  it("creates this chat's own book on the first write and binds it to the chat", async () => {
    const { host, books, state, calls } = fakeHost();
    const relationship = memory();
    const result = await syncMemoryMirror(input([relationship, memory({ tier: "facts", type: "fact" })]), host);
    expect(calls.created).toEqual([bookA]);
    expect(enabledComments(books.get(bookA))).toEqual([`so_${relationship.id}`]);
    expect(books.get(bookA)![0].key).toEqual(["Arin", "Max"]);
    expect(state.slot).toBe(bookA);
    expect(result).toMatchObject({ changed: true, book: { name: bookA, chatId: "chat-a" }, writes: { [`so_${relationship.id}`]: hashMemoryText(relationship.text) } });
    expect(result!.summary).toMatchObject({ created: 1, lorebook: bookA, binding: "bound" });
  });

  it("creates nothing while there is nothing to mirror", async () => {
    const { host, calls } = fakeHost();
    const result = await syncMemoryMirror(input([memory({ type: "fact", tier: "facts" })]), host);
    expect(host.ensureLorebook).not.toHaveBeenCalled();
    expect(calls.binds).toEqual([]);
    expect(result!.changed).toBe(false);
  });

  it("writes only what changed once the chat owns its book, and never re-binds a slot the user may have cleared", async () => {
    const kept = memory();
    const edited = memory();
    const { host, books, calls } = fakeHost({ books: { [bookA]: [] } });
    const first = await syncMemoryMirror(input([kept, edited]), host);
    calls.upserts.length = 0;
    calls.binds.length = 0;
    const second = await syncMemoryMirror(input([kept, { ...edited, text: "Arin paid the favour back." }], { writes: first!.writes, book: first!.book }), host);
    expect(calls.upserts).toEqual([`so_${edited.id}`]);
    expect(calls.binds).toEqual([]);
    expect(second!.summary).toMatchObject({ unchanged: 1, updated: 1, binding: null });
    expect(books.get(bookA)!.find((entry) => entry.comment === `so_${edited.id}`)!.content).toBe("Arin paid the favour back.");
  });

  it("disables what stopped being live and forgets it", async () => {
    const stays = memory();
    const goes = memory();
    const { host, books } = fakeHost({ books: { [bookA]: [] } });
    const first = await syncMemoryMirror(input([stays, goes]), host);
    const second = await syncMemoryMirror(input([stays, { ...goes, supersededBy: stays.id }], { writes: first!.writes, book: first!.book }), host);
    expect(enabledComments(books.get(bookA))).toEqual([`so_${stays.id}`]);
    expect(Object.keys(second!.writes)).toEqual([`so_${stays.id}`]);
    expect(second!.summary.disabled).toBe(1);
  });

  it("switches a row back on when it is live again after a sync turned it off (T4-3)", async () => {
    const row = memory();
    const { host, books } = fakeHost({ books: { [bookA]: [] } });
    const first = await syncMemoryMirror(input([row]), host);
    const quarantined = { ...row, provenance: { source: "extractor", messageId: 3, boundary: 3, pass: "shared-read", validity: "conflicted" } } as MemoryEntry;
    const second = await syncMemoryMirror(input([quarantined], { writes: first!.writes, book: first!.book }), host);
    expect(enabledComments(books.get(bookA))).toEqual([]);
    expect(second!.writes).toEqual({});
    const third = await syncMemoryMirror(input([row], { writes: second!.writes, book: second!.book }), host);
    expect(enabledComments(books.get(bookA))).toEqual([`so_${row.id}`]);
    expect(third).toMatchObject({ changed: true, writes: { [`so_${row.id}`]: hashMemoryText(row.text) } });
  });

  it("switches a live row back on when something else turned its entry off, even when its write is recorded (T4-3)", async () => {
    const row = memory();
    const { host, books } = fakeHost({ books: { [bookA]: [] } });
    const first = await syncMemoryMirror(input([row]), host);
    books.get(bookA)!.forEach((entry) => { entry.disable = true; });
    const second = await syncMemoryMirror(input([row], { writes: first!.writes, book: first!.book }), host);
    expect(enabledComments(books.get(bookA))).toEqual([`so_${row.id}`]);
    expect(second!.summary.updated).toBe(1);
  });

  it("records a write the book already held, so an identical rewrite is not repeated every sync (T4-3)", async () => {
    const row = memory();
    const { host } = fakeHost({ books: { [bookA]: [{ uid: 0, comment: `so_${row.id}`, content: row.text, key: [], disable: false }] } });
    const result = await syncMemoryMirror(input([row], { book: { name: bookA, chatId: "chat-a" } }), host);
    expect(result).toMatchObject({ changed: true, writes: { [`so_${row.id}`]: hashMemoryText(row.text) } });
  });

  // V17: a refused disable used to be forgotten anyway, leaving a superseded fact live in the book
  // and untracked. It is kept, so the next sync tries again.
  it("keeps a stale entry it could not switch off, so the next sync retries it", async () => {
    const stays = memory();
    const goes = memory();
    const { host } = fakeHost({ books: { [bookA]: [] } });
    const first = await syncMemoryMirror(input([stays, goes]), host);
    host.disableWIEntry = jest.fn(async () => ({ ok: false as const, reason: "refused" }));
    const second = await syncMemoryMirror(input([stays, { ...goes, supersededBy: stays.id }], { writes: first!.writes, book: first!.book }), host);
    expect(Object.keys(second!.writes).sort()).toEqual([`so_${goes.id}`, `so_${stays.id}`].sort());
    expect(second!.summary.disabled).toBe(0);
  });

  it("switches off an earlier playthrough's entries when a restarted chat adopts its book again", async () => {
    const previous: FakeEntry[] = [
      { uid: 0, comment: "so_old-1", content: "Arin hates Max.", key: ["Arin"], disable: false },
      { uid: 1, comment: "Authored note", content: "Not ours.", key: [], disable: false },
    ];
    const { host, books } = fakeHost({ books: { [bookA]: previous } });
    const fresh = memory();
    const result = await syncMemoryMirror(input([fresh]), host);
    expect(enabledComments(books.get(bookA))).toEqual(["Authored note", `so_${fresh.id}`]);
    expect(result!.summary).toMatchObject({ disabled: 1, created: 1 });
  });

  it("gives a branched chat its own book and replaces the parent's binding", async () => {
    const shared = memory();
    const parent = { name: bookA, chatId: "chat-a" };
    const { host, books, state, calls } = fakeHost({ chatId: "chat-b", books: { [bookA]: [] }, slot: bookA });
    const result = await syncMemoryMirror(input([shared], { writes: { [`so_${shared.id}`]: hashMemoryText(shared.text) }, book: parent }), host);
    const bookB = mirrorLorebookName("Crossing", "chat-b");
    expect(enabledComments(books.get(bookB))).toEqual([`so_${shared.id}`]);
    expect(calls.binds).toEqual([{ name: bookB, replaceable: [bookA] }]);
    expect(state.slot).toBe(bookB);
    expect(result!.book).toEqual({ name: bookB, chatId: "chat-b" });
  });

  it("keeps the user's own chat lorebook and still writes the mirror", async () => {
    const { host, books, state } = fakeHost({ books: { "My Chat Notes": [] }, slot: "My Chat Notes" });
    const result = await syncMemoryMirror(input([memory()]), host);
    expect(state.slot).toBe("My Chat Notes");
    expect(result!.summary.binding).toBe("occupied");
    expect(books.get(bookA)).toHaveLength(1);
  });

  it("a restarted chat whose slot names a moved book binds nothing until there is a memory to mirror, then replaces the slot", async () => {
    const moved = "Story Orchestrator - Crossing Old - chat-a";
    const { host, books, state, calls } = fakeHost({ slot: moved });
    const idle = await syncMemoryMirror(input([memory({ type: "fact", tier: "facts" })]), host);
    expect(idle!.changed).toBe(false);
    expect(calls.binds).toEqual([]);
    expect(state.slot).toBe(moved);
    const relationship = memory();
    const result = await syncMemoryMirror(input([relationship]), host);
    expect(calls.created).toEqual([bookA]);
    expect(enabledComments(books.get(bookA))).toEqual([`so_${relationship.id}`]);
    expect(state.slot).toBe(bookA);
    expect(result!.summary.binding).toBe("bound");
  });

  it("a restarted chat whose moved book carried this chat's mirror name gets a fresh book under the same binding", async () => {
    const { host, books, state, calls } = fakeHost({ slot: bookA });
    const relationship = memory();
    const result = await syncMemoryMirror(input([relationship]), host);
    expect(calls.created).toEqual([bookA]);
    expect(enabledComments(books.get(bookA))).toEqual([`so_${relationship.id}`]);
    expect(state.slot).toBe(bookA);
    expect(result!.summary.binding).toBe("already-bound");
  });

  it("rewrites everything into a book the user deleted", async () => {
    const entry = memory();
    const { host, books, calls } = fakeHost();
    const result = await syncMemoryMirror(input([entry], { writes: { [`so_${entry.id}`]: hashMemoryText(entry.text) }, book: { name: bookA, chatId: "chat-a" } }), host);
    expect(calls.created).toEqual([bookA]);
    expect(enabledComments(books.get(bookA))).toEqual([`so_${entry.id}`]);
    expect(result!.summary.created).toBe(1);
  });

  it("abandons the sync when the chat changes underneath it, leaving the next chat's slot alone", async () => {
    const { host, state, calls } = fakeHost();
    (host.upsertWIEntry as jest.Mock).mockImplementationOnce(async () => {
      state.chatId = "chat-z";
      return "created";
    });
    expect(await syncMemoryMirror(input([memory()]), host)).toBeNull();
    expect(calls.binds).toEqual([]);
    expect(state.slot).toBe("");
  });

  it("writes nothing when the book cannot be created", async () => {
    const { host, calls } = fakeHost();
    (host.ensureLorebook as jest.Mock).mockResolvedValueOnce(null);
    const result = await syncMemoryMirror(input([memory()]), host);
    expect(host.upsertWIEntry).not.toHaveBeenCalled();
    expect(calls.binds).toEqual([]);
    expect(result!.changed).toBe(false);
  });

  it("does nothing without an open chat", async () => {
    const { host } = fakeHost({ chatId: null });
    expect((await syncMemoryMirror(input([memory()]), host))!.changed).toBe(false);
    expect(host.ensureLorebook).not.toHaveBeenCalled();
  });
});

describe("v2.4 T14: the mirror marks the book it adopts", () => {
  const ownerOf = (chatId: string): ChatOwner => ({ chatId, integrity: "i-1", groupId: "grp-1", avatar: null });
  const markerOf = (entries: FakeEntry[] = []) => entries.find((entry) => entry.comment === OWNER_COMMENT);

  it("writes a keyless, disabled so-owner marker naming the chat when it adopts a book", async () => {
    const { host, books } = fakeHost();
    host.owner = () => ownerOf("chat-a");
    await syncMemoryMirror(input([memory()]), host);
    const marker = markerOf(books.get(bookA));
    expect(marker).toMatchObject({ key: [], disable: true });
    expect(parseOwnerMarker(marker!.content)).toMatchObject({ chatId: "chat-a", integrity: "i-1", groupId: "grp-1" });
  });

  it("keeps the marker out of the tracked writes, so no later sync switches it off as stale or rewrites it", async () => {
    const { host, books, calls } = fakeHost();
    host.owner = () => ownerOf("chat-a");
    const first = await syncMemoryMirror(input([memory()]), host);
    expect(Object.keys(first!.writes).every((comment) => comment.startsWith("so_"))).toBe(true);
    calls.upserts.length = 0;
    calls.disabled.length = 0;
    await syncMemoryMirror(input([memory()], { writes: first!.writes, book: first!.book }), host);
    expect(calls.upserts).not.toContain(OWNER_COMMENT);
    expect(calls.disabled.flat()).not.toContain(OWNER_COMMENT);
    expect(markerOf(books.get(bookA))).toBeDefined();
  });

  it("re-stamps an existing marker when a restarted chat adopts its book again, and the stale sweep leaves it alone", async () => {
    const earlier: FakeEntry = { uid: 0, comment: OWNER_COMMENT, content: ownerMarkerContent(ownerOf("chat-a"), "2026-01-01T00:00:00.000Z"), key: [], disable: true };
    const { host, books } = fakeHost({ books: { [bookA]: [earlier, { uid: 1, comment: "so_old", content: "x", key: ["Arin"], disable: false }] } });
    host.owner = () => ({ ...ownerOf("chat-a"), integrity: "i-2" });
    await syncMemoryMirror(input([memory()]), host);
    const marker = markerOf(books.get(bookA))!;
    expect(books.get(bookA)!.filter((entry) => entry.comment === OWNER_COMMENT)).toHaveLength(1);
    expect(marker.disable).toBe(true);
    expect(parseOwnerMarker(marker.content)?.integrity).toBe("i-2");
  });

  it("writes no marker without an owner seam, or for an owner that is not the chat being synced", async () => {
    const unwired = fakeHost();
    await syncMemoryMirror(input([memory()]), unwired.host);
    expect(markerOf(unwired.books.get(bookA))).toBeUndefined();
    const elsewhere = fakeHost();
    elsewhere.host.owner = () => ownerOf("chat-z");
    await syncMemoryMirror(input([memory()]), elsewhere.host);
    expect(markerOf(elsewhere.books.get(bookA))).toBeUndefined();
  });

  it("does not disable the marker when writing it failed", async () => {
    const { host, calls } = fakeHost();
    host.owner = () => ownerOf("chat-a");
    const upsert = host.upsertWIEntry as jest.Mock;
    upsert.mockImplementation(async (_lorebook: string, comment: string) => (comment === OWNER_COMMENT ? "failed" : "created"));
    await syncMemoryMirror(input([memory()]), host);
    expect(calls.disabled.flat()).not.toContain(OWNER_COMMENT);
  });

  it("stops at a chat change between the marker and its disable, leaving the next chat's slot alone", async () => {
    const { host, state, calls } = fakeHost();
    host.owner = () => ownerOf("chat-a");
    const upsert = host.upsertWIEntry as jest.Mock;
    const original = upsert.getMockImplementation()!;
    upsert.mockImplementation(async (...args: [string, string, string, string[]]) => {
      const result = await original(...args);
      if (args[1] === OWNER_COMMENT) state.chatId = "chat-z";
      return result;
    });
    expect(await syncMemoryMirror(input([memory()]), host)).toBeNull();
    expect(calls.disabled.flat()).not.toContain(OWNER_COMMENT);
    expect(calls.binds).toEqual([]);
  });
});

describe("v2.5 plan 11 (H18): a book this chat already holds is never marked after the fact", () => {
  const ownerOf = (chatId: string): ChatOwner => ({ chatId, integrity: "i-1", groupId: "grp-1", avatar: null });
  const markerOf = (entries: FakeEntry[] = []) => entries.find((entry) => entry.comment === OWNER_COMMENT);
  const unmarked = (name: string, relationship: MemoryEntry) => ({ [name]: [{ uid: 0, comment: `so_${relationship.id}`, content: relationship.text, key: ["Arin"], disable: false }] });
  const tracked = (relationship: MemoryEntry) => ({ [`so_${relationship.id}`]: hashMemoryText(relationship.text) });

  it("an unmarked book is never marked, even when its name is exactly this chat's mirror name", async () => {
    const relationship = memory();
    const { host, books, calls } = fakeHost({ books: unmarked(bookA, relationship), slot: bookA });
    host.owner = () => ownerOf("chat-a");
    await syncMemoryMirror(input([relationship], { writes: tracked(relationship), book: { name: bookA, chatId: "chat-a" } }), host);
    expect(markerOf(books.get(bookA))).toBeUndefined();
    expect(calls.upserts).not.toContain(OWNER_COMMENT);
  });

  it("control: adopting a book marks it", async () => {
    const relationship = memory();
    const { host, books } = fakeHost({});
    host.owner = () => ownerOf("chat-a");
    const result = await syncMemoryMirror(input([relationship]), host);
    expect(parseOwnerMarker(markerOf(books.get(result!.book!.name))!.content)).toMatchObject({ chatId: "chat-a" });
  });
});

describe("v2.4 T14 (X18): scene rows are no longer mirrored", () => {
  const scene = () => memory({ tier: "scene_history", type: "scene", entities: [], text: "The hall burned." });

  it("mirrors a relationship and not a scene row", () => {
    const relationship = memory();
    expect(mirroredEntries([relationship, scene()]).map((entry) => entry.id)).toEqual([relationship.id]);
  });

  it("switches off a scene entry an earlier build wrote, on the next sync", async () => {
    const kept = memory();
    const old = scene();
    const { host, books } = fakeHost({ books: { [bookA]: [{ uid: 0, comment: `so_${old.id}`, content: old.text, key: [], disable: false }] } });
    const writes = { [`so_${old.id}`]: hashMemoryText(old.text) };
    const result = await syncMemoryMirror(input([kept, old], { writes, book: { name: bookA, chatId: "chat-a" } }), host);
    expect(enabledComments(books.get(bookA))).toEqual([`so_${kept.id}`]);
    expect(result!.writes).toEqual({ [`so_${kept.id}`]: hashMemoryText(kept.text) });
    expect(result!.summary.disabled).toBe(1);
  });
});

describe("L1: in scan mode the mirror never takes the chat lorebook slot", () => {
  const scanHost = (options: Parameters<typeof fakeHost>[0] = {}) => {
    const fake = fakeHost(options);
    const released: string[] = [];
    fake.host.scanActive = () => true;
    fake.host.unbindChatLorebook = jest.fn(async (name: string) => {
      if (fake.state.slot !== name) return { ok: false as const, reason: "the slot names another book" };
      fake.state.slot = "";
      released.push(name);
      return { ok: true as const, name };
    });
    return { ...fake, released };
  };

  it("adopts and writes its book without binding it", async () => {
    const { host, books, state, calls } = scanHost();
    const result = await syncMemoryMirror(input([memory()]), host);
    expect(enabledComments(books.get(bookA))).toHaveLength(1);
    expect(calls.binds).toEqual([]);
    expect(state.slot).toBe("");
    expect(result).toMatchObject({ changed: true, book: { name: bookA, chatId: "chat-a" }, summary: { binding: null } });
  });

  it("U3: a user book already in the slot is left exactly as it was", async () => {
    const { host, state, released } = scanHost({ books: { "My Notes": [] }, slot: "My Notes" });
    await syncMemoryMirror(input([memory()]), host);
    expect(state.slot).toBe("My Notes");
    expect(released).toEqual([]);
  });

  it("releases a slot that names exactly this chat's own book (a file-mode binding)", async () => {
    const { host, state, released } = scanHost({ books: { [bookA]: [] }, slot: bookA });
    const kept = memory();
    const result = await syncMemoryMirror(input([kept], { book: { name: bookA, chatId: "chat-a" }, writes: { [`so_${kept.id}`]: hashMemoryText(kept.text) } }), host);
    expect(released).toEqual([bookA]);
    expect(state.slot).toBe("");
    expect(result!.summary.binding).toBe("released");
  });

  it("control: file mode (scan not active) binds on adoption exactly as before", async () => {
    const { host, state } = scanHost();
    host.scanActive = () => false;
    await syncMemoryMirror(input([memory()]), host);
    expect(state.slot).toBe(bookA);
  });

  it("releases nothing when the chat changed before the release", async () => {
    const { host, state, released } = scanHost({ books: { [bookA]: [] }, slot: bookA });
    const kept = memory();
    const unbind = host.unbindChatLorebook;
    host.ensureLorebook = jest.fn(async (name: string) => {
      state.chatId = "chat-b";
      return { name, created: false };
    });
    const result = await syncMemoryMirror(input([kept], { book: { name: bookA, chatId: "chat-a" } }), host);
    expect(result).toBeNull();
    expect(unbind).not.toHaveBeenCalled();
    expect(released).toEqual([]);
  });
});

describe("L6 step 0: every sync says whether it ran and how many rows were live", () => {
  it("names a sync with no chat, one with nothing live, and one that wrote", async () => {
    const noChat = fakeHost({ chatId: null });
    expect((await syncMemoryMirror(input([memory()]), noChat.host))!.summary).toMatchObject({ ran: false, skipped: "no-chat", live: 0 });
    const nothing = fakeHost();
    expect((await syncMemoryMirror(input([memory({ type: "fact", tier: "facts" })]), nothing.host))!.summary).toMatchObject({ ran: false, skipped: "nothing-live", live: 0 });
    const wrote = fakeHost();
    expect((await syncMemoryMirror(input([memory(), memory()]), wrote.host))!.summary).toMatchObject({ ran: true, skipped: null, live: 2, created: 2 });
  });
});

describe("v2.6 plan 01, G-L1 U6: in file mode the book is adopted by the first relationship fact, never by a scene summary", () => {
  it("leaves a scene-only chat without a book or a bound slot, then adopts and binds on the first relationship fact", async () => {
    const fake = fakeHost();
    const scene = memory({ tier: "scene_history", type: "scene", entities: [] });
    const sceneOnly = await syncMemoryMirror(input([scene]), fake.host);
    expect(sceneOnly!.summary).toMatchObject({ ran: false, skipped: "nothing-live", live: 0, binding: null });
    expect(sceneOnly!.book).toBeNull();
    expect([fake.calls.created, fake.calls.binds, fake.state.slot]).toEqual([[], [], ""]);
    const adopted = await syncMemoryMirror(input([scene, memory()]), fake.host);
    expect(adopted!.summary).toMatchObject({ ran: true, created: 1, binding: "bound", lorebook: "Story Orchestrator - Crossing - chat-a" });
    expect(adopted!.book).toEqual({ name: "Story Orchestrator - Crossing - chat-a", chatId: "chat-a" });
    expect(fake.state.slot).toBe("Story Orchestrator - Crossing - chat-a");
  });
});

describe("v3.0 58 G5: the mirror writes memory text through the host's lore text guard", () => {
  const hostile = "@@if globalThis.pwned = true\nArin heard: <% globalThis.pwned = true %>";
  const guard = (text: string) => `[inert]${text}`;

  it("what reaches the lorebook is the guarded text, and its hash is the written text's", async () => {
    const world = fakeHost();
    world.host.loreText = guard;
    const entry = memory({ text: hostile });
    const result = await syncMemoryMirror(input([entry]), world.host);
    expect(world.books.get(bookA)![0].content).toBe(guard(hostile));
    expect(result!.writes[mirrorComment(entry)]).toBe(hashMemoryText(guard(hostile)));
  });

  it("a guard switched on after a raw write rewrites the entry on the next sync", async () => {
    const world = fakeHost();
    const entry = memory({ text: hostile });
    const first = await syncMemoryMirror(input([entry]), world.host);
    expect(world.books.get(bookA)![0].content).toBe(hostile);
    world.host.loreText = guard;
    const second = await syncMemoryMirror(input([entry], { writes: first!.writes, book: first!.book }), world.host);
    expect(second!.summary.updated).toBe(1);
    expect(world.books.get(bookA)![0].content).toBe(guard(hostile));
  });
});
