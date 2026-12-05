import {
  EPISTEMIC_TAGS, MEMORY_ENTRY_TYPES, MEMORY_EXPIRATIONS, SCENE_BREAK_REASONS, TIER_FOR_ENTRY_TYPE, type EpistemicTag,
  type MemoryEntryType, type ParsedArcSignal, type ParsedEpistemicSignal, type ParsedLedgerSignal,
  type ParsedMemoryLine, type SceneBreakSignal,
} from "./types";
import { readTagsOf, rowTags } from "./readTags";
import { CLAIM_TYPE, cleanText } from "./cleanContract";
import { RELATION_ENDED_VALUE } from "./relations";

const isMemoryEntryType = (value: string, clean = false): value is MemoryEntryType =>
  (MEMORY_ENTRY_TYPES as readonly string[]).includes(value) && (clean || value !== CLAIM_TYPE);

const tokenPattern = /(\w+)=("(?:[^"\\]|\\.)*"|\S+)/g;

const parseFields = (rest: string): Map<string, string> => {
  const tokens = new Map<string, string>();
  let match: RegExpExecArray | null;
  tokenPattern.lastIndex = 0;
  while ((match = tokenPattern.exec(rest)) !== null) {
    const key = match[1].toLowerCase();
    const raw = match[2];
    const value = raw.startsWith("\"") && raw.endsWith("\"") ? raw.slice(1, -1) : raw;
    tokens.set(key, value);
  }
  return tokens;
};

const splitEntities = (raw: string | undefined): string[] => (raw ? raw.split(",").map((entity) => entity.trim()).filter(Boolean) : []);

export interface FactFields {
  importance: 1 | 2 | 3;
  type?: MemoryEntryType;
  entities?: string[];
  characterId?: string;
  keys?: string[];
  neighbour?: ParsedMemoryLine["neighbour"];
}

export function parseFactFields(rest: string): FactFields | null {
  const tokens = parseFields(rest);
  const importance = tokens.get("importance");
  if (!importance || !/^[123]$/.test(importance)) return null;
  const type = tokens.get("type");
  const entities = splitEntities(tokens.get("entity"));
  const characterId = tokens.get("character")?.trim();
  return {
    importance: Number(importance) as 1 | 2 | 3,
    ...(type && isMemoryEntryType(type) && TIER_FOR_ENTRY_TYPE[type] === "facts" ? { type } : {}),
    ...(entities.length ? { entities } : {}),
    ...(characterId ? { characterId } : {}),
    ...rowTags(readTagsOf(tokens, entities)),
  };
}

export interface MemoryLineParseResult {
  entry?: ParsedMemoryLine;
  reason?: string;
}

export interface MemoryLineOptions {
  durableField?: boolean;
  permanentFacts?: boolean;
  clean?: boolean;
}

const cleanTier = (type: MemoryEntryType, expiration: string, options: MemoryLineOptions): ParsedMemoryLine["tier"] => {
  if (type === CLAIM_TYPE) return "session_details";
  if (options.permanentFacts) return expiration === "permanent" ? "facts" : "session_details";
  return TIER_FOR_ENTRY_TYPE[type];
};

const tierOf = (type: MemoryEntryType, durable: string | undefined, expiration: string, options: MemoryLineOptions): ParsedMemoryLine["tier"] => {
  if (options.clean) return cleanTier(type, expiration, options);
  if (options.durableField && /^(yes|true)$/i.test(durable ?? "")) return "facts";
  if (options.durableField && /^(no|false)$/i.test(durable ?? "")) return "session_details";
  if (options.permanentFacts && expiration === "permanent") return "facts";
  return TIER_FOR_ENTRY_TYPE[type];
};

export function parseMemoryLine(line: string, options: MemoryLineOptions = {}): MemoryLineParseResult {
  if (!/^MEMORY\s+/i.test(line)) return { reason: "not a memory line" };
  const tokens = parseFields(line.slice(line.indexOf(" ") + 1));

  const type = tokens.get("type");
  if (!type || !isMemoryEntryType(type, options.clean)) return { reason: "unknown memory type" };

  const importanceRaw = tokens.get("importance");
  if (!importanceRaw || !/^[123]$/.test(importanceRaw)) return { reason: "invalid importance" };
  const importance = Number(importanceRaw) as 1 | 2 | 3;

  const derived = options.clean && !options.permanentFacts;
  const expiration = derived ? cleanText().EXPIRATION_FOR_ENTRY_TYPE[type] : tokens.get("expiration");
  if (!expiration || !(MEMORY_EXPIRATIONS as readonly string[]).includes(expiration)) return { reason: "invalid expiration" };

  const written = tokens.get("text")?.trim();
  if (!written) return { reason: "missing text" };
  const speaker = type === CLAIM_TYPE ? tokens.get("speaker")?.trim() : undefined;
  if (type === CLAIM_TYPE && !speaker) return { reason: "claim without speaker" };
  const text = speaker ? cleanText().claimText(speaker, written) : written;

  const evidence = tokens.get("evidence")?.trim();
  if (!evidence) return { reason: "missing evidence" };

  const tier = tierOf(type, tokens.get("durable"), expiration, options);
  const minLength = tier === "facts" ? 5 : 3;
  if (text.length <= minLength) return { reason: "content too short" };

  const entities = splitEntities(tokens.get("entity"));
  const characterId = tokens.get("character")?.trim() || undefined;

  return {
    entry: {
      tier,
      type,
      importance,
      expiration: expiration as ParsedMemoryLine["expiration"],
      entities,
      characterId,
      text,
      evidence,
      ...(speaker ? { speaker } : {}),
      ...rowTags(readTagsOf(tokens, entities)),
    },
  };
}

const arcPattern = /^\[(arc|resolved)\]\s+(.+)$/i;
const deferredPattern = /^\[deferred\]\s+(.+?)\s*\|\s*(?:m\s*=\s*)?(\d+)\s*\|\s*["“](.+?)["”]\s*$/i;
const bareDeferredPattern = /^\[deferred\]\s+([^|]+?)\s*(?:\|.*)?$/i;

export function parseArcLine(line: string): ParsedArcSignal | null {
  const deferred = line.match(deferredPattern);
  if (deferred) return { kind: "deferred", text: deferred[1].trim(), messageId: Number(deferred[2]), quote: deferred[3] };
  const bare = line.match(bareDeferredPattern);
  if (bare) return bare[1].trim() ? { kind: "deferred", text: bare[1].trim() } : null;
  const match = line.match(arcPattern);
  if (!match) return null;
  const text = match[2].trim();
  if (!text) return null;
  return { kind: match[1].toLowerCase() === "resolved" ? "resolved" : "open", text };
}

const epistemicHidingPatterns = [
  /^\[hiding\]\s+([^|]+?)\s+from\s+([^|]+?)\s*\|\s*(.+)$/i,
  /^\[hiding\]\s+([^|]+?)\s*\|\s*from\s+([^|]+?)\s*\|\s*(.+)$/i,
];
const epistemicStandardPattern = /^\[(\w+)\]\s+([^|]+?)\s*\|\s*(.+)$/i;
const trailingTarget = /^(.+?),\s*from\s+([^,]+?)\.?$/i;
const isEpistemicTag = (value: string): value is EpistemicTag => (EPISTEMIC_TAGS as readonly string[]).includes(value);

const hidingSignal = (subject: string, content: string, hiddenFrom = ""): ParsedEpistemicSignal | null => {
  if (!subject.trim() || !content.trim()) return null;
  return { tag: "hiding", subject: subject.trim(), ...(hiddenFrom.trim() ? { hiddenFrom: hiddenFrom.trim() } : {}), content: content.trim() };
};

export function parseEpistemicLine(line: string): ParsedEpistemicSignal | null {
  for (const pattern of epistemicHidingPatterns) {
    const hiding = line.match(pattern);
    if (hiding) return hidingSignal(hiding[1], hiding[3], hiding[2]);
  }
  const standard = line.match(epistemicStandardPattern);
  if (!standard) return null;
  const tag = standard[1].toLowerCase();
  if (!isEpistemicTag(tag)) return null;
  const subject = standard[2].trim();
  const content = standard[3].trim();
  if (tag === "hiding") {
    const targeted = content.match(trailingTarget);
    return targeted ? hidingSignal(subject, targeted[1], targeted[2]) : hidingSignal(subject, content);
  }
  if (!subject || !content) return null;
  return { tag, subject, content };
}

const epistemicRetirePattern = /^\[retire\]/i;

export function parseEpistemicRetire(line: string): number[] {
  if (!epistemicRetirePattern.test(line.trim())) return [];
  const nums = line.trim().replace(epistemicRetirePattern, "").match(/\d+/g);
  return nums ? nums.map(Number) : [];
}

const ledgerLinePattern = /^\[state:([^\]]+):([^\]]+)\]\s*(.*)$/i;
const LEDGER_NOISE_VALUES = new Set(["unknown", "none", "n/a", "na", "not mentioned", "not specified", "unspecified", "unclear", "nothing"]);

const NESTED_FIELD = /^[a-z][a-z_ ]*=/i;

export function parseLedgerLine(line: string): ParsedLedgerSignal[] {
  const match = line.match(ledgerLinePattern);
  if (!match) return [];
  const entity = match[1].trim();
  const entityType = match[2].trim().toLowerCase();
  const rest = match[3].trim();
  if (!entity || !entityType || !rest) return [];
  const signals: ParsedLedgerSignal[] = [];
  const chunks = rest.split("|");
  for (const chunk of chunks) {
    const eqIndex = chunk.indexOf("=");
    if (eqIndex === -1) continue;
    const field = chunk.slice(0, eqIndex).trim().toLowerCase().replace(/\s+/g, "_");
    const value = chunk.slice(eqIndex + 1).trim();
    if (NESTED_FIELD.test(value)) chunks.push(value);
    if (!field || !value || NESTED_FIELD.test(value)) continue;
    if (LEDGER_NOISE_VALUES.has(value.toLowerCase())) continue;
    signals.push({ entity, entityType, field, value });
  }
  return signals;
}

const relationLinePattern = /^\[rel(-end)?:([^:\]]+):([^\]]+)\]\s*(.+?)\s*\.?$/i;
export const RELATION_ENTITY_TYPE = "relation";
export const RELATION_ACTIVE = "yes";

export const relationName = (raw: string): string => raw.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/[^\p{L}\p{N}_]/gu, "");

export function parseRelationLine(line: string): ParsedLedgerSignal | null {
  const match = line.match(relationLinePattern);
  if (!match) return null;
  const entity = match[2].trim();
  const relation = relationName(match[3]);
  const object = match[4].trim();
  if (!entity || !relation || !object || object.toLowerCase() === entity.toLowerCase() || LEDGER_NOISE_VALUES.has(object.toLowerCase())) return null;
  return { entity, entityType: RELATION_ENTITY_TYPE, field: relation, value: match[1] ? RELATION_ENDED_VALUE : RELATION_ACTIVE, object };
}

export function parseSceneBreakLine(line: string): SceneBreakSignal | null | undefined {
  if (/^SCENE_NONE\s*$/i.test(line)) return null;
  const match = line.match(/^SCENE_BREAK\s+at=(\d+)\s+reason=(\w+)\s*$/i);
  if (!match) return undefined;
  const reason = match[2].toLowerCase();
  if (!(SCENE_BREAK_REASONS as readonly string[]).includes(reason)) return undefined;
  return { at: Number(match[1]), reason: reason as SceneBreakSignal["reason"] };
}
