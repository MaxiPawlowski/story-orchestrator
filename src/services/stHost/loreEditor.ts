import { couldNot, wrote, type WriteResult } from "@utils/writeResult";
import { log } from "@utils/log";
import { importSTModule, worldInfoModule } from "./modules";
import { findLorebook, loadScanLorebook } from "./worldInfo";

export interface LoreEditorTarget {
  lorebook: string;
  uid?: number;
  comment?: string;
}

export interface PreparedLoreEntry {
  book: string;
  uid: number | null;
}

export interface LoreEditorDeps {
  doc: Document;
  findBook: (name: string) => string | null;
  readEntries: (book: string) => Promise<Array<{ uid: number; comment: string }>>;
  openBook: ((book: string) => void) | null;
  pager: (command: "total" | "current" | { go: number }) => number;
  flash: (element: Element) => void;
  wait: (test: () => boolean, ms: number) => Promise<boolean>;
}

const LIST = "#world_popup_entries_list";
const STALE = "data-so-stale";
const WAIT_MS = 5000;

const markStale = (doc: Document) => doc.querySelectorAll(`${LIST} > *`).forEach((element) => element.setAttribute(STALE, ""));

const rendered = (doc: Document) => doc.querySelector(`${LIST} > :not([${STALE}])`) !== null;

const freshEntry = (doc: Document, uid: number) => doc.querySelector(`${LIST} [uid="${uid}"]:not([${STALE}])`);

const uidByComment = async (deps: LoreEditorDeps, book: string, comment: string | undefined): Promise<number | null> => {
  if (!comment) return null;
  const matches = (await deps.readEntries(book)).filter((entry) => entry.comment === comment);
  return matches.length === 1 ? matches[0].uid : null;
};

export async function prepareLoreEntry(target: LoreEditorTarget, deps: LoreEditorDeps = hostDeps()): Promise<WriteResult<PreparedLoreEntry>> {
  if (!deps.openBook) return couldNot("this SillyTavern cannot open a lorebook in its editor");
  const book = deps.findBook(target.lorebook);
  if (!book) return couldNot(`There is no lorebook named "${target.lorebook}".`);
  return wrote({ book, uid: target.uid ?? await uidByComment(deps, book, target.comment) });
}

const pageWith = async (deps: LoreEditorDeps, uid: number): Promise<Element | null> => {
  const found = freshEntry(deps.doc, uid);
  if (found) return found;
  const current = deps.pager("current");
  const total = deps.pager("total");
  for (let page = 1; page <= total; page += 1) {
    if (page === current) continue;
    markStale(deps.doc);
    deps.pager({ go: page });
    if (!await deps.wait(() => rendered(deps.doc), WAIT_MS)) return null;
    const entry = freshEntry(deps.doc, uid);
    if (entry) return entry;
  }
  return null;
};

export async function showLoreEntry(prepared: PreparedLoreEntry, deps: LoreEditorDeps = hostDeps()): Promise<WriteResult<PreparedLoreEntry>> {
  if (!deps.openBook) return couldNot("this SillyTavern cannot open a lorebook in its editor");
  markStale(deps.doc);
  deps.openBook(prepared.book);
  if (!await deps.wait(() => rendered(deps.doc), WAIT_MS)) return couldNot(`The lorebook editor did not show "${prepared.book}".`);
  if (prepared.uid === null) return wrote(prepared);
  const entry = await pageWith(deps, prepared.uid);
  if (!entry) return couldNot(`Entry ${prepared.uid} is not in "${prepared.book}" any more.`);
  entry.scrollIntoView({ block: "start" });
  deps.flash(entry);
  return wrote(prepared);
}

const poll = (test: () => boolean, ms: number): Promise<boolean> => new Promise((resolve) => {
  const started = Date.now();
  const tick = () => {
    if (test()) resolve(true);
    else if (Date.now() - started >= ms) resolve(false);
    else setTimeout(tick, 50);
  };
  tick();
});

type Pager = { pagination: (command: string, value?: number) => unknown };

const pagerOf = (): Pager | null => {
  const jquery = (globalThis as { jQuery?: (selector: string) => Pager }).jQuery;
  return jquery ? jquery("#world_info_pagination") : null;
};

const jqueryOf = (element: Element): unknown => (globalThis as { jQuery?: (element: Element) => unknown }).jQuery?.(element) ?? element;

let utils: Promise<{ flashHighlight?: (element: unknown) => void }> | null = null;

const flash = (element: Element) => {
  utils ??= importSTModule<{ flashHighlight?: (element: unknown) => void }>("/scripts/utils.js").catch((error: unknown) => {
    log.warn("open in editor: no highlight, utils.js did not load", error);
    return {};
  });
  void utils.then((loaded) => { if (typeof loaded.flashHighlight === "function") loaded.flashHighlight(jqueryOf(element)); });
};

const hostDeps = (): LoreEditorDeps => ({
  doc: document,
  findBook: findLorebook,
  readEntries: async (book) => (await loadScanLorebook(book))?.entries.map((entry) => ({ uid: Number(entry.uid), comment: typeof entry.comment === "string" ? entry.comment : "" })) ?? [],
  openBook: typeof worldInfoModule.openWorldInfoEditor === "function" ? worldInfoModule.openWorldInfoEditor : null,
  pager: (command) => {
    const pager = pagerOf();
    if (!pager) return 0;
    if (command === "total") return Number(pager.pagination("getTotalPage")) || 0;
    if (command === "current") return Number(pager.pagination("getCurrentPageNum")) || 0;
    pager.pagination("go", command.go);
    return command.go;
  },
  flash,
  wait: poll,
});
