import type { HostScannableEntry } from "@services/STAPI";
import type { LoreOverlayRow } from "@stagecraft/overlayRow";
import type { CuratorWiHost } from "./hostPorts";
import { applyLoreOverlay, overlayHost, OVERLAY_UID_BASE } from "./loreOverlay";

const file = () => ({
  entries: {
    1: { uid: 1, comment: "The mill", content: "The mill wheel turns.", key: ["mill"], disable: false },
    2: { uid: 2, comment: "The ferry", content: "The ferry waits.", key: ["ferry"], disable: true },
  },
});

const harness = () => {
  const book = file();
  let rows: LoreOverlayRow[] = [];
  const base = { loadLorebook: jest.fn(async (name: string) => (name === "Vale Lore" ? book : null)) } as unknown as CuratorWiHost;
  const host = overlayHost(base, { rows: () => rows, setRows: (next) => { rows = next; } });
  return { host, book, rows: () => rows };
};

const target = (uid: number) => ({ lorebookFileId: "Vale Lore", uid });
const owned = { stillOwns: () => true };
const lapsedRun = { stillOwns: () => false };

describe("lore overlay host", () => {
  it("a rewrite lands in the chat's rows and never in the book", async () => {
    const run = harness();
    expect((await run.host.updateWIEntryByUid(target(1), { content: "The mill burned." }, owned)).ok).toBe(true);
    expect(run.book.entries[1].content).toBe("The mill wheel turns.");
    expect(run.rows()).toEqual([expect.objectContaining({ uid: 1, content: "The mill burned.", disabled: false })]);
    expect((await run.host.readWIEntryAt(target(1)))?.content).toBe("The mill burned.");
    expect((await run.host.readWIEntry("Vale Lore", "The mill"))?.content).toBe("The mill burned.");
    expect((await run.host.loadLorebook("Vale Lore"))?.entries[1].content).toBe("The mill burned.");
  });

  it("restoring the book's own text drops the row, so later author edits show through", async () => {
    const run = harness();
    await run.host.updateWIEntryByUid(target(2), { disabled: false }, owned);
    expect(run.rows()).toHaveLength(1);
    await run.host.restoreWIEntryAt(target(2), { content: "The ferry waits.", disabled: true }, owned);
    expect(run.rows()).toEqual([]);
  });

  it("a lapsed run writes nothing", async () => {
    const run = harness();
    expect((await run.host.updateWIEntryByUid(target(1), { content: "x" }, lapsedRun)).ok).toBe(false);
    expect((await run.host.createWIEntry("Vale Lore", { comment: "Inn", keys: ["inn"], content: "x" }, lapsedRun)).ok).toBe(false);
    expect(run.rows()).toEqual([]);
  });

  it("a create is an overlay entry above the book's uids, readable by title, and only it can be deleted", async () => {
    const run = harness();
    const created = await run.host.createWIEntry("Vale Lore", { comment: "The inn", keys: ["inn"], content: "A low inn." }, owned);
    expect(created).toEqual({ ok: true, uid: OVERLAY_UID_BASE, lorebookFileId: "Vale Lore", confirmed: true });
    expect(Object.keys(run.book.entries)).toEqual(["1", "2"]);
    expect((await run.host.readWIEntry("Vale Lore", "The inn"))?.content).toBe("A low inn.");
    expect((await run.host.createWIEntry("Vale Lore", { comment: "the inn", keys: [], content: "y" }, owned)).ok).toBe(false);
    expect((await run.host.deleteWIEntryAt(target(1), owned)).ok).toBe(false);
    expect((await run.host.deleteWIEntryAt(target(OVERLAY_UID_BASE), owned)).ok).toBe(true);
    expect(run.rows()).toEqual([]);
  });

  it("an entry gone from the book is not written", async () => {
    const run = harness();
    expect((await run.host.updateWIEntryByUid(target(9), { content: "x" }, owned)).ok).toBe(false);
    expect(run.rows()).toEqual([]);
  });
});

const scanEntry = (world: string, uid: number, content: string): HostScannableEntry => ({ world, uid, content, comment: `e${String(uid)}`, disable: false });

describe("applyLoreOverlay", () => {
  const rows: LoreOverlayRow[] = [
    { lorebook: "Vale Lore", uid: 1, comment: "The mill", content: "The mill burned.", disabled: false },
    { lorebook: "Vale Lore", uid: 2, comment: "The ferry", content: "The ferry waits.", disabled: false },
    { lorebook: "Vale Lore", uid: OVERLAY_UID_BASE, comment: "The inn", content: "A low inn.", disabled: false, keys: ["inn"], created: true },
    { lorebook: "Hill Lore", uid: OVERLAY_UID_BASE, comment: "The cairn", content: "Stones.", disabled: false, keys: ["cairn"], created: true },
  ];

  it("patches every scanned copy of the entry, adds created entries of scanned books only, and leaves other books alone", () => {
    const global = [scanEntry("Vale Lore", 1, "The mill wheel turns."), scanEntry("Other", 1, "Unrelated.")];
    const chat = [{ ...scanEntry("vale lore", 2, "The ferry waits."), disable: true }];
    const result = applyLoreOverlay([global, [], chat, []], rows, { order: 100, position: 0 });
    expect(result).toEqual({ patched: 2, created: 1 });
    expect(global[0].content).toBe("The mill burned.");
    expect(global[1].content).toBe("Unrelated.");
    expect(chat[0].disable).toBe(false);
    expect(global[2]).toEqual(expect.objectContaining({ world: "Vale Lore", uid: OVERLAY_UID_BASE, content: "A low inn.", key: ["inn"], order: 100, disable: false }));
    expect(global.some((entry) => entry.world === "Hill Lore")).toBe(false);
  });

  it("an empty overlay changes nothing", () => {
    const global = [scanEntry("Vale Lore", 1, "The mill wheel turns.")];
    expect(applyLoreOverlay([global], [])).toEqual({ patched: 0, created: 0 });
    expect(global[0].content).toBe("The mill wheel turns.");
  });
});
