import { couldNot, wrote, type WriteResult } from "@utils/writeResult";
import { getContext } from "./context";
import { subscribeToHostEvent } from "./events";

// `saveMetadata` resolves to `saveChatConditional`, which CATCHES every
// save error, logs it and returns normally (`script.js:9412-9440`), so awaiting it proves nothing. The
// request itself is therefore observed: the chat-save endpoints are wrapped, and the status of the
// request that follows our persist is what says whether the write reached the server at all.

const SAVE_PATHS: Record<SaveKind, string[]> = { chat: ["/api/chats/save", "/api/chats/group/save"], settings: ["/api/settings/save"] };
export const SAVE_OBSERVE_MS = 8000;

type SaveKind = "chat" | "settings";

export interface SaveObservation {
  /** Did a save request even go out? A save that never left is as unconfirmed as one that failed. */
  requested: boolean;
  status: number | null;
  ok: boolean;
  timedOut: boolean;
  /** The request went out and never came back — an aborted route, a dead connection. Distinct from
   *  `timedOut`, which means no request was ever observed. */
  failed: boolean;
  /** Which request settled this, so every observation one request settled shares one read-back. */
  burst?: number;
  /** Why this save does not count for the chat it was asked for: held back, or written into another chat. */
  lost?: string;
  /** The tag of the earliest save of ours this request settled (null when that save carried none).
   *  Absent when no request settled it. One request serving several saves is one save, asked for by this one. */
  askedBy?: string | null;
  busy?: boolean;
  /** The chat save's body was not text (another extension compressed or streamed it), so the
   *  chat-switch check could not run on it. The request is sent and never decoded. */
  unreadable?: string;
}

export const UNREADABLE_SAVE_BODY = "the chat save's body was not text (another extension rewrote it), so the chat-switch check could not read which chat it wrote";

const unconfirmed = (busy = false): SaveObservation => ({ requested: false, status: null, ok: false, timedOut: true, failed: false, ...(busy ? { busy: true } : {}) });

interface Watch { kind: SaveKind; armedAt: number; sawRequest: boolean; busy: boolean; chatId: string | null; tag: string | null; settle: (observation: SaveObservation) => void }

const chatSaves = { started: 0, inFlight: 0 };
const SAVE_BUSY_POLL_MS = 100;
const SAVE_RESEND_GRACE_MS = 250;

let watching: Watch[] = [];
let ours: typeof fetch | null = null;
let wrapped: typeof fetch | null = null;
let clock = 0;
const stats = { wraps: 0, reports: 0, refused: 0, unreadable: 0 };
// The init objects our outermost wrapper minted. A wrapper of ours that meets one is
// an older wrapper still in the chain (a peer wrapped on top of us and we re-wrapped on top of it),
// and the request is already being reported.
const minted = new WeakSet<object>();
let readHead: typeof import("./saveHead").saveTarget | null = null;
let stSaving: (() => boolean) | null = null;
const chatSaveRunning = () => chatSaves.inFlight > 0 || stSaving?.() === true;

const urlOf = (input: unknown): unknown => (typeof input === "string" ? input : input instanceof URL ? input.href : (input as { url?: unknown } | undefined)?.url);

const GROUP_EDIT_PATH = "/api/groups/edit";
const groupEditListeners = new Set<() => void>();
const isGroupEdit = (input: unknown) => {
  const url = urlOf(input);
  return typeof url === "string" && url.includes(GROUP_EDIT_PATH);
};

export function onGroupEdited(listener: () => void): () => void {
  installSaveWatcher();
  groupEditListeners.add(listener);
  return () => { groupEditListeners.delete(listener); };
}

const saveKindOf = (input: unknown): SaveKind | null => {
  const url = urlOf(input);
  if (typeof url !== "string") return null;
  return (Object.keys(SAVE_PATHS) as SaveKind[]).find((kind) => SAVE_PATHS[kind].some((path) => url.includes(path))) ?? null;
};

const takeArmedBefore = (kind: SaveKind, startedAt: number) => {
  const due = watching.filter((entry) => entry.kind === kind && entry.armedAt < startedAt);
  watching = watching.filter((entry) => !due.includes(entry));
  return due;
};

function report(kind: SaveKind, startedAt: number, observation: Omit<SaveObservation, "burst">, target: { chatId: string } | null = null) {
  stats.reports += 1;
  const due = takeArmedBefore(kind, startedAt);
  const askedBy = due[0]?.tag ?? null;
  due.forEach((entry) => entry.settle(target && entry.chatId !== null && target.chatId !== entry.chatId
    ? { ...observation, ok: false, lost: observation.lost ?? `the save ran after the open chat changed: it wrote "${target.chatId}", not "${entry.chatId}"`, burst: startedAt, askedBy }
    : { ...observation, burst: startedAt, askedBy }));
}

const answered = (status: number) => ({ requested: true, status, ok: status >= 200 && status < 300, timedOut: false, failed: false });

export interface ChatSaveTarget { chatId: string; empty: boolean; messages: number; integrity: boolean; slug: string | null }

export interface SaveRefusal { seq: number; at: number; url: string; file: string; rows: number; integrity: string | null; askedFor: string | null; open: string | null; reason: string }

const REFUSAL_RING_CAP = 50;
const refusals: SaveRefusal[] = [];
let refusalSeq = 0;

export const saveWatcherRefusals = (): SaveRefusal[] => refusals.slice();
export const saveWatcherRefusalRing = (): readonly SaveRefusal[] => refusals;

const openChatId = (): string | null => {
  const chatId = getContext()?.chatId;
  return typeof chatId === "string" && chatId ? chatId : null;
};

const armedFor = (startedAt: number) => watching.find((entry) => entry.kind === "chat" && entry.chatId !== null && entry.armedAt < startedAt)?.chatId ?? null;

const recordRefusal = (input: unknown, target: ChatSaveTarget, startedAt: number, reason: string) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : String((input as { url?: unknown } | undefined)?.url ?? "");
  refusals.push({ seq: ++refusalSeq, at: Date.now(), url, file: target.chatId, rows: target.messages, integrity: target.slug, askedFor: armedFor(startedAt), open: openChatId(), reason });
  if (refusals.length > REFUSAL_RING_CAP) refusals.splice(0, refusals.length - REFUSAL_RING_CAP);
};

// `saveChatConditional` waits at least one 100 ms poll before it
// reads which chat is open (`utils.js:1934`), and `openGroupChat` clears the chat and repoints
// `chat_id` before loading the next one (`group-chats.js:2203-2209`). A save asked for in one chat can
// therefore run inside the switch and write an EMPTY chat under the next chat's name: a new branch lost
// every message that way. Refused: a chat save carrying no messages, for a chat other than the one an
// armed save of ours was asked for; and a save of any length that follows the open
// chat when that is no longer the chat an armed save of ours was asked for. The same empty write made
// by anyone (ST's own save, another extension) carries a header with no `integrity`: `openGroupChat` resets the metadata to
// `{}` before loading, and the server only checks integrity when the header names one
// (`src/endpoints/chats.js:536`), so nothing else stops it. A chat ST has loaded always has one.
export const chatSaveTarget = (input: unknown, init: RequestInit | undefined): ChatSaveTarget | null => {
  if (saveKindOf(input) !== "chat" || typeof init?.body !== "string") return null;
  try {
    const body = JSON.parse(init.body) as { id?: unknown; file_name?: unknown; chat?: unknown };
    const chatId = typeof body.id === "string" ? body.id : typeof body.file_name === "string" ? body.file_name : null;
    if (!chatId || !Array.isArray(body.chat)) return null;
    const first = body.chat[0] as { chat_metadata?: { integrity?: unknown } } | undefined;
    const header = Boolean(first) && typeof first === "object" && "chat_metadata" in (first as object);
    const slug = typeof first?.chat_metadata?.integrity === "string" && first.chat_metadata.integrity ? first.chat_metadata.integrity : null;
    const messages = body.chat.length - (header ? 1 : 0);
    return { chatId, empty: messages === 0, messages, integrity: slug !== null, slug };
  } catch {
    return null;
  }
};

const switchRefusal = (target: ChatSaveTarget | null, startedAt: number) => {
  if (!target) return null;
  if (target.empty && !target.integrity) return `an empty save of "${target.chatId}" carried no chat integrity (the metadata a chat switch clears) and was held back`;
  const asked = armedFor(startedAt);
  if (!asked || asked === target.chatId) return null;
  if (target.empty) return `the open chat changed before the save ran: an empty save of "${target.chatId}" was held back (asked for "${asked}")`;
  return openChatId() === target.chatId ? `the open chat changed before the save ran: a save of "${target.chatId}" (${target.messages} messages) was held back (asked for "${asked}")` : null;
};

const refusedAnswer = () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });

/**
 * The request left and threw before any answer. `await original(...)` used to reject straight past the
 * report, so a blocked save route looked like a save that was never attempted — the observation
 * timed out at 8s and the reason read "no save request went out", which is false and sends a reader
 * after a scheduler that did fire.
 */
const threw = () => ({ requested: true, status: null, ok: false, timedOut: false, failed: true });

async function observed(original: typeof fetch, input: RequestInfo | URL, init: RequestInit) {
  const startedAt = ++clock;
  const kind = saveKindOf(input);
  const target = kind === "chat" ? (readHead && typeof init.body === "string" ? readHead(init.body, () => chatSaveTarget(input, init)) : chatSaveTarget(input, init)) : null;
  const unreadable = kind === "chat" && (init.body != null ? typeof init.body !== "string" : typeof Request !== "undefined" && input instanceof Request && input.body !== null);
  if (unreadable) stats.unreadable += 1;
  const marked = (observation: Omit<SaveObservation, "burst">) => (unreadable ? { ...observation, unreadable: UNREADABLE_SAVE_BODY } : observation);
  const refusal = switchRefusal(target, startedAt);
  if (refusal && target) {
    stats.refused += 1;
    recordRefusal(input, target, startedAt, refusal);
    report("chat", startedAt, { requested: false, status: null, ok: false, timedOut: false, failed: false, lost: refusal });
    return refusedAnswer();
  }
  if (kind) watching.forEach((entry) => { if (entry.kind === kind && entry.armedAt < startedAt) entry.sawRequest = true; });
  if (kind === "chat") {
    chatSaves.started += 1;
    chatSaves.inFlight += 1;
  }
  try {
    const response = await original(input, init);
    if (kind && watching.length) report(kind, startedAt, marked(answered(response.status)), target);
    if (response.ok && isGroupEdit(input)) groupEditListeners.forEach((listener) => listener());
    return response;
  } catch (error) {
    if (kind && watching.length) report(kind, startedAt, marked(threw()), target);
    throw error;
  } finally {
    if (kind === "chat") chatSaves.inFlight -= 1;
  }
}

/**
 * Wrap `globalThis.fetch` lazily: a session that never persists pays nothing. v2.4 plan 02 §7: the
 * wrap heals. A peer that captured `fetch` before us and later put it back removes us from the chain,
 * and every save after that read as "no save request went out" — sticky, and `withLedger` then refused
 * every effect. So each observation re-wraps when `globalThis.fetch` is not ours, and a request is
 * reported once however many of our wrappers it passes through (`minted`).
 */
export function installSaveWatcher() {
  if (!readHead) void import("./saveHead").then((kit) => { readHead = kit.saveTarget; });
  if (!stSaving) void import("./saveBusy").then((kit) => { stSaving = kit.hostChatSaving; }, () => undefined);
  const current = globalThis.fetch;
  if (typeof current !== "function" || current === ours) return;
  stats.wraps += 1;
  const wrapper = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (init && minted.has(init)) return current(input, init);
    const carried: RequestInit = { ...(init ?? {}) };
    minted.add(carried);
    return observed(current, input, carried);
  };
  ours = wrapper as typeof fetch;
  wrapped = current;
  globalThis.fetch = ours;
}

export function startSaveWatcherSurface(): () => void {
  (globalThis as { storyOrchestratorSaveRefusals?: SaveRefusal[] }).storyOrchestratorSaveRefusals = refusals;
  return () => {
    Reflect.deleteProperty(globalThis, "storyOrchestratorSaveRefusals");
    if (ours && wrapped && globalThis.fetch === ours) globalThis.fetch = wrapped;
    ours = null;
    wrapped = null;
    watching.slice().forEach((entry) => entry.settle(unconfirmed(entry.busy)));
  };
}

/** How many times the watcher wrapped `fetch`, and how many save requests it reported. */
export const saveWatcherStats = () => ({ ...stats });

function watch(kind: SaveKind, timeoutMs: number, chatId: string | null = null, tag: string | null = null): Promise<SaveObservation> {
  installSaveWatcher();
  return new Promise<SaveObservation>((resolve) => {
    let settled = false;
    const settle = (observation: SaveObservation) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      watching = watching.filter((candidate) => candidate.settle !== settle);
      resolve(observation);
    };
    const entry: Watch = { kind, armedAt: clock, sawRequest: false, busy: kind === "chat" && chatSaveRunning(), chatId, tag, settle };
    const timer = setTimeout(() => settle(unconfirmed(entry.busy || (kind === "chat" && chatSaveRunning()))), timeoutMs);
    watching.push(entry);
    if (entry.busy) void resendBehindBusy(() => settled, chatSaves.started, chatId);
  });
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function resendBehindBusy(settled: () => boolean, startedAtArm: number, chatId: string | null) {
  const due = () => !settled() && chatSaves.started === startedAtArm && (chatId === null || openChatId() === chatId);
  while (due() && chatSaveRunning()) await pause(SAVE_BUSY_POLL_MS);
  if (!due()) return;
  await pause(SAVE_RESEND_GRACE_MS);
  if (!due()) return;
  await getContext().saveMetadata?.();
}

/**
 * A save of the open chat that arms the watcher with that chat first, so that if ST only runs it after
 * the open chat changed, an empty write into the next chat is held back (see `switchRefusal`). Every
 * chat save of ours goes through here or through `observeNextSave`; a bare `saveMetadata` would not.
 */
export async function saveOpenChat(tag: string | null = null): Promise<WriteResult<{ chatId: string; observed: Promise<SaveObservation> }>> {
  const context = getContext();
  const chatId = typeof context.chatId === "string" && context.chatId ? context.chatId : null;
  if (!chatId || typeof context.saveMetadata !== "function") return couldNot("no chat is open");
  const observed = watch("chat", SAVE_OBSERVE_MS, chatId, tag);
  await context.saveMetadata();
  return wrote({ chatId, observed });
}

/**
 * Watch the chat-save endpoints for one write, resolving with the first save request that follows —
 * or with a timeout, which is a real answer: nothing was sent.
 */
export async function observeNextSave(timeoutMs = SAVE_OBSERVE_MS, chatId: string | null = null): Promise<SaveObservation> {
  return await watch("chat", timeoutMs, chatId);
}

/**
 * v2.4 plan 02 §7 (H15). `saveSettings` never rejects: it defers silently while settings are not ready,
 * toasts on a failed answer and emits `SETTINGS_UPDATED` only after a 2xx (`script.js:8051-8115`). So
 * the next `/api/settings/save` answer is observed like a chat save, and `SETTINGS_UPDATED` settles the
 * observation only when the watcher saw no settings request at all — the event is then the only
 * evidence a request went out past a wrapper a peer removed. Whether the server holds what was written
 * is the caller's read-back; this answers only whether a save went out and what it answered.
 */
export async function observeNextSettingsSave(timeoutMs = SAVE_OBSERVE_MS): Promise<SaveObservation> {
  const pending = watch("settings", timeoutMs);
  const entry = watching[watching.length - 1];
  const unsubscribe = subscribeToHostEvent("SETTINGS_UPDATED", () => {
    if (!entry || entry.sawRequest || !watching.includes(entry)) return;
    entry.settle({ requested: true, status: null, ok: true, timedOut: false, failed: false, burst: ++clock });
  });
  try {
    return await pending;
  } finally {
    unsubscribe();
  }
}

/**
 * v2.4 plan 02 §7 (H16): the server's stored copy of one extension's settings. `/api/settings/get` answers
 * `settings` as a JSON STRING and reads every preset directory per call, so the caller rate-limits it.
 * `{}` when the file holds nothing under the key; null when it could not be read at all.
 */
export async function readServerExtensionSettings(key: string): Promise<Record<string, unknown> | null> {
  const context = getContext() as unknown as { getRequestHeaders?: () => Record<string, string> };
  if (typeof context.getRequestHeaders !== "function") return null;
  try {
    const response = await fetch("/api/settings/get", { method: "POST", headers: context.getRequestHeaders(), body: JSON.stringify({}), cache: "no-cache" });
    if (!response.ok) return null;
    const data = (await response.json()) as { settings?: unknown };
    if (typeof data.settings !== "string") return null;
    const parsed = JSON.parse(data.settings) as { extension_settings?: Record<string, unknown> };
    const root = parsed.extension_settings?.[key];
    return root && typeof root === "object" && !Array.isArray(root) ? (root as Record<string, unknown>) : {};
  } catch {
    return null;
  }
}

export const boundaryInBlob = (blob: Record<string, unknown> | null | undefined): number | null => {
  const selected = typeof blob?.selectedStoryId === "string" ? blob.selectedStoryId : null;
  const stories = blob?.stories as Record<string, { engineState?: { boundary?: unknown } }> | undefined;
  const boundary = selected ? stories?.[selected]?.engineState?.boundary : undefined;
  return typeof boundary === "number" ? boundary : null;
};

/**
 * The boundary the SERVER's stored copy of the open chat holds — a round trip to the chat file
 * (`/api/chats/group/get` or `/api/chats/get`), whose first line carries the chat metadata. Null when
 * it cannot be read, which the caller treats as unconfirmed, never as agreement.
 */
export async function readServerBoundary(): Promise<number | null> {
  const context = getContext() as unknown as { chatId?: unknown; groupId?: unknown; getRequestHeaders?: () => Record<string, string> };
  const chatId = typeof context.chatId === "string" ? context.chatId : null;
  if (!chatId || typeof context.getRequestHeaders !== "function") return null;
  const group = typeof context.groupId === "string" && context.groupId ? context.groupId : null;
  if (!group) return null;
  try {
    const response = await fetch("/api/chats/group/get", {
      method: "POST",
      headers: context.getRequestHeaders(),
      body: JSON.stringify({ id: chatId }),
    });
    if (!response.ok) return null;
    const lines = (await response.json()) as unknown;
    const header = Array.isArray(lines) ? (lines[0] as { chat_metadata?: Record<string, unknown> } | undefined) : undefined;
    return boundaryInBlob(header?.chat_metadata?.["story_orchestrator"] as Record<string, unknown> | undefined);
  } catch {
    return null;
  }
}
