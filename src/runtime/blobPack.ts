import { packHistory, unpackHistory, type StoredEngineHistory } from "@engine/historyPack";
import type { SharedReadAudit } from "@extraction/types";
import { isRecord } from "@utils/guards";
import type { PersistedStoryRuntime } from "./types";

export const KEPT_AUDIT_PROMPTS = 3;

type Raw = Record<string, unknown>;

export interface PinnedPrefix { keys: string[]; cut: Record<string, number> }

export type StoredAuthored = { raw: Raw; hash: string } | { hash: string; pinnedPrefix: PinnedPrefix };

const fromPinned = (pinned: Raw, prefix: PinnedPrefix): Raw => Object.fromEntries(prefix.keys.map((key) => {
  const value = pinned[key];
  return [key, Object.hasOwn(prefix.cut, key) && Array.isArray(value) ? value.slice(0, prefix.cut[key]) : value];
}));

const prefixCache = new WeakMap<object, { pinned: object; prefix: PinnedPrefix | null }>();

export function pinnedPrefixOf(raw: Raw, pinned: Raw): PinnedPrefix | null {
  const cached = prefixCache.get(raw);
  if (cached && cached.pinned === pinned) return cached.prefix;
  const keys = Object.keys(raw);
  const cut: Record<string, number> = {};
  keys.forEach((key) => {
    const own = raw[key];
    const theirs = pinned[key];
    if (Array.isArray(own) && Array.isArray(theirs) && own.length <= theirs.length) cut[key] = own.length;
  });
  const prefix = keys.every((key) => Object.hasOwn(pinned, key)) && JSON.stringify(fromPinned(pinned, { keys, cut })) === JSON.stringify(raw) ? { keys, cut } : null;
  prefixCache.set(raw, { pinned, prefix });
  return prefix;
}

const packAuthored = (authored: { raw: Raw; hash: string }, pinned: Raw): StoredAuthored => {
  const prefix = pinnedPrefixOf(authored.raw, pinned);
  return prefix ? { hash: authored.hash, pinnedPrefix: prefix } : authored;
};

const isPinnedPrefix = (value: unknown): value is PinnedPrefix => isRecord(value) && Array.isArray(value.keys) && value.keys.every((key) => typeof key === "string")
  && isRecord(value.cut) && Object.values(value.cut).every((cut) => typeof cut === "number");

const unpackAuthored = (authored: unknown, pinned: Raw): unknown => (isRecord(authored) && isPinnedPrefix(authored.pinnedPrefix) && typeof authored.hash === "string"
  ? { raw: fromPinned(pinned, authored.pinnedPrefix), hash: authored.hash } : authored);

export const droppedPrompt = (chars: number): string => `[prompt not kept in the chat after it was read: ${chars} chars]`;

const packAudits = (audits: SharedReadAudit[]): SharedReadAudit[] => audits.map((audit, index) => (index < audits.length - KEPT_AUDIT_PROMPTS && audit.prompt && !audit.promptChars
  ? { ...audit, prompt: droppedPrompt(audit.prompt.length), promptChars: audit.prompt.length } : audit));

export type StoredStoryRuntime = Omit<PersistedStoryRuntime, "engineHistory"> & { engineHistory: StoredEngineHistory };

export function packRecord(record: PersistedStoryRuntime): StoredStoryRuntime {
  const extras = record.extras as PersistedStoryRuntime["extras"] | undefined;
  const authored = extras?.living?.authored;
  const audits = extras?.extraction?.audits;
  const packed = extras ? {
    ...extras,
    ...(extras.living && authored ? { living: { ...extras.living, authored: packAuthored(authored, record.pinnedStory) } } : {}),
    ...(Array.isArray(audits) ? { extraction: { ...extras.extraction, audits: packAudits(audits) } } : {}),
  } as PersistedStoryRuntime["extras"] : record.extras;
  return { ...record, engineHistory: packHistory(record.engineHistory), extras: packed };
}

export function unpackRecord(record: StoredStoryRuntime): PersistedStoryRuntime {
  const extras = record.extras as (PersistedStoryRuntime["extras"] & { living?: { authored?: unknown } }) | undefined;
  const living = extras?.living ? { living: { ...extras.living, authored: unpackAuthored(extras.living.authored, record.pinnedStory) } } : {};
  return { ...record, engineHistory: unpackHistory(record.engineHistory), extras: (extras ? { ...extras, ...living } : record.extras) as PersistedStoryRuntime["extras"] };
}
