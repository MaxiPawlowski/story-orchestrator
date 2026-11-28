/**
 * @jest-environment jsdom
 */
jest.mock("./modules", () => ({ worldInfoModule: {}, importSTModule: async () => ({}) }));
jest.mock("./worldInfo", () => ({ findLorebook: () => null, loadScanLorebook: async () => null }));

import { prepareLoreEntry, showLoreEntry, type LoreEditorDeps } from "./loreEditor";

const BOOKS: Record<string, Array<{ uid: number; comment: string }>> = {
  "Story Lore": Array.from({ length: 30 }, (_, uid) => ({ uid, comment: uid === 27 ? "Harbour" : uid === 3 || uid === 4 ? "Twin" : `Entry ${uid}` })),
  Empty: [],
};
const PAGE = 10;

const editor = (options: { renders?: boolean } = {}) => {
  document.body.innerHTML = `<div id="WorldInfo"><div id="world_popup_entries_list"><div class="world_entry" uid="27">old book</div></div></div>`;
  const list = document.getElementById("world_popup_entries_list")!;
  let shown: string | null = null;
  let page = 1;
  const draw = () => {
    if (options.renders === false || shown === null) return;
    list.innerHTML = "<div class=\"header\"></div>";
    BOOKS[shown].slice((page - 1) * PAGE, page * PAGE).forEach((entry) => {
      const block = document.createElement("div");
      block.className = "world_entry";
      block.setAttribute("uid", String(entry.uid));
      list.appendChild(block);
    });
  };
  const flashed: Element[] = [];
  const opened: string[] = [];
  const deps: LoreEditorDeps = {
    doc: document,
    findBook: (name) => Object.keys(BOOKS).find((book) => book.toLowerCase() === name.toLowerCase()) ?? null,
    readEntries: async (book) => BOOKS[book],
    openBook: (book) => { opened.push(book); shown = book; page = 1; setTimeout(draw, 0); },
    pager: (command) => {
      const total = shown ? Math.ceil(BOOKS[shown].length / PAGE) : 0;
      if (command === "total") return total;
      if (command === "current") return page;
      page = command.go;
      setTimeout(draw, 0);
      return page;
    },
    flash: (element) => flashed.push(element),
    wait: async (test, ms) => {
      for (let waited = 0; waited <= ms; waited += 10) {
        if (test()) return true;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      return false;
    },
  };
  Element.prototype.scrollIntoView = jest.fn();
  return { deps, flashed, opened };
};

describe("58 H3: open a lorebook entry in ST's editor", () => {
  it("resolves the book by its listed name and an entry by uid or by a unique comment", async () => {
    const { deps } = editor();
    expect(await prepareLoreEntry({ lorebook: "story lore", uid: 5 }, deps)).toEqual({ ok: true, book: "Story Lore", uid: 5 });
    expect(await prepareLoreEntry({ lorebook: "Story Lore", comment: "Harbour" }, deps)).toEqual({ ok: true, book: "Story Lore", uid: 27 });
    expect(await prepareLoreEntry({ lorebook: "Story Lore", comment: "Twin" }, deps)).toEqual({ ok: true, book: "Story Lore", uid: null });
    expect(await prepareLoreEntry({ lorebook: "Gone" }, deps)).toEqual({ ok: false, reason: "There is no lorebook named \"Gone\"." });
  });

  it("refuses on a host without the editor opener", async () => {
    const { deps } = editor();
    expect(await prepareLoreEntry({ lorebook: "Story Lore" }, { ...deps, openBook: null })).toMatchObject({ ok: false });
  });

  it("pages to the entry, never taking the old book's block with the same uid, then scrolls and flashes it", async () => {
    const { deps, flashed, opened } = editor();
    const result = await showLoreEntry({ book: "Story Lore", uid: 27 }, deps);
    expect(result).toEqual({ ok: true, book: "Story Lore", uid: 27 });
    expect(opened).toEqual(["Story Lore"]);
    expect(flashed).toHaveLength(1);
    expect(flashed[0].getAttribute("uid")).toBe("27");
    expect(flashed[0].textContent).toBe("");
    expect(flashed[0].scrollIntoView).toHaveBeenCalled();
  });

  it("opens the book alone when no entry is named, an empty book included", async () => {
    const { deps, flashed } = editor();
    expect(await showLoreEntry({ book: "Empty", uid: null }, deps)).toEqual({ ok: true, book: "Empty", uid: null });
    expect(flashed).toEqual([]);
  });

  it("says so when the entry is not in the book or the editor never draws", async () => {
    expect(await showLoreEntry({ book: "Story Lore", uid: 99 }, editor().deps)).toEqual({ ok: false, reason: "Entry 99 is not in \"Story Lore\" any more." });
    const silent = editor({ renders: false });
    expect(await showLoreEntry({ book: "Story Lore", uid: 1 }, { ...silent.deps, wait: async (test) => test() })).toEqual({ ok: false, reason: "The lorebook editor did not show \"Story Lore\"." });
  });
});
