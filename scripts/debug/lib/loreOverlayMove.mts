export interface WorldEntry {
  uid: number;
  comment?: string;
  content?: string;
  key?: unknown;
  disable?: boolean;
  [field: string]: unknown;
}

export interface WorldBook {
  entries: Record<string, WorldEntry>;
}

export interface OverlayRow {
  lorebook: string;
  uid: number;
  comment: string;
  content: string;
  disabled: boolean;
  keys?: string[];
  created?: true;
}

export interface OverlayMovePlan {
  rows: OverlayRow[];
  patched: number[];
  created: number[];
  foreignCreated: Array<{ uid: number; chats: string[] }>;
  unstamped: number[];
  restored: number[];
  otherFields: Array<{ uid: number; fields: string[] }>;
  replaced: number[];
}

export const BLOB_VERSION = 7;
const STAMP = /\{\{\/\/\s*so:created\s+([^}|]*?)\s*(?:\|\s*([^}]*?)\s*)?\}\}/gi;
const CARRIED = new Set(["content", "disable", "comment", "uid", "displayIndex"]);

const clean = (value: string) => value.replace(/[{}|\r\n]/g, " ").replace(/\s+/g, " ").trim();
export const stampChats = (content: string): string[] => [...content.matchAll(new RegExp(STAMP.source, "gi"))].map((match) => clean(match[1] ?? "")).filter(Boolean);
export const withoutStamps = (content: string): string => content.replace(new RegExp(STAMP.source, "gi"), "").replace(/\n{2,}$/, "\n").trimEnd();

const text = (entry: WorldEntry) => (typeof entry.content === "string" ? entry.content : "");
const keysOf = (entry: WorldEntry): string[] => (Array.isArray(entry.key) ? entry.key.filter((key): key is string => typeof key === "string") : []);
const sameValue = (left: unknown, right: unknown) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null);

const byUid = (book: WorldBook): Map<number, WorldEntry> => new Map(Object.values(book.entries ?? {}).filter((entry) => typeof entry?.uid === "number").map((entry) => [entry.uid, entry]));

export function planOverlayMove(input: { book: string; chatId: string; current: WorldBook; build: WorldBook; existing?: OverlayRow[]; adoptUnstamped?: boolean }): OverlayMovePlan {
  const current = byUid(input.current);
  const build = byUid(input.build);
  const plan: OverlayMovePlan = { rows: [], patched: [], created: [], foreignCreated: [], unstamped: [], restored: [], otherFields: [], replaced: [] };
  for (const [uid, entry] of [...current].sort((left, right) => left[0] - right[0])) {
    const authored = build.get(uid);
    const comment = String(entry.comment ?? "").trim();
    if (authored) {
      const fields = [...new Set([...Object.keys(entry), ...Object.keys(authored)])].filter((field) => !CARRIED.has(field) && !sameValue(entry[field], authored[field]));
      if (fields.length) plan.otherFields.push({ uid, fields: fields.sort() });
      if (text(entry) === text(authored) && Boolean(entry.disable) === Boolean(authored.disable)) continue;
      plan.rows.push({ lorebook: input.book, uid, comment, content: text(entry), disabled: Boolean(entry.disable) });
      plan.patched.push(uid);
      continue;
    }
    const chats = stampChats(text(entry));
    if (chats.length && !chats.includes(clean(input.chatId))) {
      plan.foreignCreated.push({ uid, chats });
      continue;
    }
    if (!chats.length && !input.adoptUnstamped) {
      plan.unstamped.push(uid);
      continue;
    }
    plan.rows.push({ lorebook: input.book, uid, comment, content: withoutStamps(text(entry)), disabled: Boolean(entry.disable), keys: keysOf(entry), created: true });
    plan.created.push(uid);
  }
  plan.restored = [...build.keys()].filter((uid) => !current.has(uid)).sort((left, right) => left - right);
  const bookKey = input.book.toLowerCase();
  const planned = new Set(plan.rows.map((row) => row.uid));
  plan.replaced = (input.existing ?? []).filter((row) => row.lorebook.toLowerCase() === bookKey && planned.has(row.uid)).map((row) => row.uid);
  return plan;
}

export function mergeOverlay(existing: OverlayRow[] | undefined, plan: OverlayMovePlan, book: string): OverlayRow[] {
  const bookKey = book.toLowerCase();
  const planned = new Set(plan.rows.map((row) => row.uid));
  return [...(existing ?? []).filter((row) => row.lorebook.toLowerCase() !== bookKey || !planned.has(row.uid)), ...plan.rows];
}

export interface ChatBlob {
  version: number;
  chatId: string;
  selectedStoryId: string | null;
  stories: Record<string, { extras?: { stagecraft?: { overlay?: OverlayRow[] } & Record<string, unknown> } & Record<string, unknown>; pinnedStory?: { stagecraft?: { lorebooks?: string[] } } } & Record<string, unknown>>;
}

export function storyOf(blob: ChatBlob, chatId: string, storyId?: string): { id: string; problem: string | null } {
  if (blob.version !== BLOB_VERSION) return { id: "", problem: `the chat's story state is version ${String(blob.version)}, not 7` };
  if (blob.chatId !== chatId) return { id: "", problem: `the chat's story state belongs to chat ${blob.chatId}` };
  const id = storyId ?? blob.selectedStoryId ?? "";
  if (!id || !blob.stories[id]) return { id, problem: `no story state for "${id || "(none selected)"}" in this chat` };
  if (!blob.stories[id].extras?.stagecraft) return { id, problem: `story "${id}" has no curator state in this chat` };
  return { id, problem: null };
}

export function splitChatFile(raw: string): { header: Record<string, unknown>; rest: string } {
  const end = raw.indexOf("\n");
  const first = end < 0 ? raw : raw.slice(0, end);
  const cr = first.endsWith("\r");
  return { header: JSON.parse(cr ? first.slice(0, -1) : first) as Record<string, unknown>, rest: `${cr ? "\r" : ""}${end < 0 ? "" : raw.slice(end)}` };
}

export const joinChatFile = (header: Record<string, unknown>, rest: string): string => `${JSON.stringify(header)}${rest}`;
