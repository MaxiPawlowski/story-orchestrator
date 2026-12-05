import type { HostScannableEntry } from "@services/STAPI";
import type { Lorebook, LoreEntry } from "@services/stHost/worldInfoServer";
import { RUN_LAPSED } from "@services/stHost/writeGuard";
import type { LoreOverlayRow } from "@stagecraft/overlayRow";
import { couldNot, wrote } from "@utils/writeResult";
import { lorebookFileId } from "@utils/string";
import type { CuratorWiHost } from "./hostPorts";

export const OVERLAY_UID_BASE = 1_000_000;

const bookKey = (name: string): string => lorebookFileId(name).toLowerCase();

const rowKey = (book: string, uid: number): string => `${bookKey(book)}#${String(uid)}`;

const rowsOf = (rows: LoreOverlayRow[], book: string): LoreOverlayRow[] => rows.filter((row) => bookKey(row.lorebook) === bookKey(book));

const NOT_CREATED = "only an entry this chat's curator created can be removed";

const createdEntry = (row: LoreOverlayRow, template: Record<string, unknown>): LoreEntry => ({
  ...structuredClone(template), uid: row.uid, comment: row.comment, content: row.content, key: [...(row.keys ?? [])], disable: row.disabled,
});

export function overlayLorebook(book: Lorebook, name: string, rows: LoreOverlayRow[], template: Record<string, unknown> = {}): Lorebook {
  const entries: Record<number, LoreEntry> = { ...book.entries };
  for (const row of rowsOf(rows, name)) {
    const base = entries[row.uid];
    if (row.created) {
      if (!base) entries[row.uid] = createdEntry(row, template);
      continue;
    }
    if (base) entries[row.uid] = { ...base, content: row.content, disable: row.disabled };
  }
  return { ...book, entries };
}

const snapshot = (entry: LoreEntry) => ({
  comment: String(entry.comment ?? "").trim(),
  content: String(entry.content ?? ""),
  keys: Array.isArray(entry.key) ? entry.key.filter((key): key is string => typeof key === "string") : [],
  constant: Boolean(entry.constant),
  disabled: Boolean(entry.disable),
  uid: entry.uid,
});

export interface OverlayStore {
  rows: () => LoreOverlayRow[];
  setRows: (rows: LoreOverlayRow[]) => void;
}

export function overlayHost(base: CuratorWiHost, store: OverlayStore): CuratorWiHost {
  const load = async (name: string): Promise<Lorebook | null> => {
    const book = await base.loadLorebook(name);
    return book?.entries ? overlayLorebook(book, name, store.rows()) : null;
  };
  const fileEntry = async (book: string, uid: number) => (await base.loadLorebook(book))?.entries?.[uid] ?? null;
  const update: CuratorWiHost["updateWIEntryByUid"] = async (target, patch, guard) => {
    if (guard?.stillOwns() === false) return couldNot(RUN_LAPSED);
    const view = await load(target.lorebookFileId);
    const original = await fileEntry(target.lorebookFileId, target.uid);
    if (guard?.stillOwns() === false) return couldNot(RUN_LAPSED);
    const entry = view?.entries[target.uid];
    if (!view || !entry) return couldNot(`entry ${String(target.uid)} is no longer in "${target.lorebookFileId}"`);
    const current = store.rows().find((row) => rowKey(row.lorebook, row.uid) === rowKey(target.lorebookFileId, target.uid));
    const next: LoreOverlayRow = {
      lorebook: current?.lorebook ?? target.lorebookFileId, uid: target.uid, comment: String(entry.comment ?? "").trim(),
      content: patch.content ?? String(entry.content ?? ""), disabled: patch.disabled ?? Boolean(entry.disable),
      ...(current?.keys ? { keys: current.keys } : {}), ...(current?.created ? { created: true as const } : {}),
    };
    const asFile = !next.created && original !== null && String(original.content ?? "") === next.content && Boolean(original.disable) === next.disabled;
    const others = store.rows().filter((row) => row !== current);
    store.setRows(asFile ? others : [...others, next]);
    return wrote({ confirmed: true });
  };
  return {
    loadLorebook: load,
    readWIEntry: async (lorebook, comment) => {
      if (!comment) return null;
      const found = Object.values((await load(lorebook))?.entries ?? {}).find((entry) => String(entry.comment ?? "").trim() === comment);
      if (!found) return null;
      const { content, keys, constant, disabled, uid } = snapshot(found);
      return { content, keys, constant, disabled, uid };
    },
    readWIEntryAt: async (target) => {
      const found = (await load(target.lorebookFileId))?.entries[target.uid];
      return found ? snapshot(found) : null;
    },
    updateWIEntryByUid: update,
    restoreWIEntryAt: (target, image, guard) => update(target, image, guard),
    createWIEntry: async (lorebook, entry, guard) => {
      const comment = entry.comment.trim();
      if (!comment) return couldNot("a new entry needs a title");
      if (guard?.stillOwns() === false) return couldNot(RUN_LAPSED);
      const view = await load(lorebook);
      if (guard?.stillOwns() === false) return couldNot(RUN_LAPSED);
      if (!view) return couldNot(`there is no lorebook "${lorebook}"`);
      const entries = Object.values(view.entries);
      if (entries.some((existing) => String(existing.comment ?? "").trim().toLowerCase() === comment.toLowerCase())) return couldNot(`"${comment}" already exists in "${lorebook}"`);
      const uid = Math.max(OVERLAY_UID_BASE - 1, ...entries.map((existing) => existing.uid), ...rowsOf(store.rows(), lorebook).map((row) => row.uid)) + 1;
      store.setRows([...store.rows(), { lorebook, uid, comment, content: entry.content, disabled: false, keys: [...entry.keys], created: true }]);
      return wrote({ uid, lorebookFileId: lorebookFileId(lorebook), confirmed: true });
    },
    deleteWIEntryAt: async (target, guard) => {
      if (guard?.stillOwns() === false) return couldNot(RUN_LAPSED);
      const key = rowKey(target.lorebookFileId, target.uid);
      const row = store.rows().find((candidate) => rowKey(candidate.lorebook, candidate.uid) === key);
      if (!row?.created) return couldNot(NOT_CREATED);
      store.setRows(store.rows().filter((candidate) => candidate !== row));
      return wrote({ confirmed: true });
    },
  };
}

export function applyLoreOverlay(arrays: HostScannableEntry[][], rows: LoreOverlayRow[], template: Record<string, unknown> = {}): { patched: number; created: number } {
  const byKey = new Map(rows.map((row) => [rowKey(row.lorebook, row.uid), row]));
  const worlds = new Map<string, string>();
  const present = new Set<string>();
  let patched = 0;
  for (const list of arrays) {
    if (!Array.isArray(list)) continue;
    for (let at = 0; at < list.length; at += 1) {
      const entry = list[at];
      if (typeof entry?.world !== "string") continue;
      if (!worlds.has(bookKey(entry.world))) worlds.set(bookKey(entry.world), entry.world);
      const key = rowKey(entry.world, entry.uid);
      present.add(key);
      const row = byKey.get(key);
      if (!row || row.created) continue;
      list[at] = { ...entry, content: row.content, disable: row.disabled };
      patched += 1;
    }
  }
  const target = arrays[0];
  let created = 0;
  for (const row of rows) {
    const world = worlds.get(bookKey(row.lorebook));
    if (!row.created || !target || world === undefined || present.has(rowKey(row.lorebook, row.uid))) continue;
    target.push({ ...createdEntry(row, template), world } as HostScannableEntry);
    created += 1;
  }
  return { patched, created };
}
