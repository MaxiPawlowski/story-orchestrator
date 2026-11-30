import { PARTY_LOCATION_KEY, qualityAccepts, readsByStep, resolveStep, stepWord, TENSION_CURRENT_KEY, type NormalizedStory, type PrimitiveValue, type Quality } from "@engine/index";
import { parseArcLine, parseEpistemicLine, parseFactFields, parseLedgerLine, parseMemoryLine, parseRelationLine, parseSceneBreakLine, type MemoryLineOptions } from "@memory/parse";
import { readTagsOf, rowTags, socialAct, splitReadTags } from "@memory/readTags";
import { isTensionLevel, levelToNumeric } from "@pacing/index";
import type { ParsedDelta, ParsedFact, ParsedSharedRead } from "./types";

const deltaPattern = /^DELTA\s+(?:q=)?([^\s=]+)\s+value=(.+?)\s+evidence="([\s\S]*)"\s*$/;
const bareDeltaPattern = /^([A-Za-z0-9_]+)=(?:value=)?(.+?)\s+evidence="([\s\S]*)"\s*$/;
const bareWordPattern = /^[A-Za-z][\w -]*$/;
const FACT_FIELDS = String.raw`^FACT\s+((?:(?!text=|evidence=)\w+=(?:"[^"]*"|[^\s"]+)\s+)+)text="([\s\S]+?)"\s+`;
const factPattern = new RegExp(String.raw`${FACT_FIELDS}evidence="([\s\S]+)"\s*$`);
const UNTERMINATED_EVIDENCE = String.raw`evidence=("[\s\S]*[^"\s])\s*$`;
const openDeltaPattern = new RegExp(String.raw`^DELTA\s+(?:q=)?([^\s=]+)\s+value=(.+?)\s+${UNTERMINATED_EVIDENCE}`);
const openBareDeltaPattern = new RegExp(String.raw`^([A-Za-z0-9_]+)=(?:value=)?(.+?)\s+${UNTERMINATED_EVIDENCE}`);
const openFactPattern = new RegExp(String.raw`${FACT_FIELDS}${UNTERMINATED_EVIDENCE}`);
const channelNoisePattern = /^(?:\[\d+\]|<[^<>\n]{0,32}>)+\s*/;
const harmonyFinalPattern = /<\|channel\|>final<\|message\|>([\s\S]*?)(?:<\|(?:end|return|start)\|>|$)/i;
const harmonyTokenPattern = /<\|[^|>]*\|>/g;

const reasoningLeadPattern = /^(?:\s|\[\d+\]|<\|start\|>assistant|<\|assistant\|>)*/i;

interface ReasoningForm {
  open: string;
  close: string;
  orphanClose: boolean;
}

const reasoningForms: ReasoningForm[] = [
  { open: "<think>", close: "<\\/think>", orphanClose: true },
  { open: "<thinking>", close: "<\\/thinking>", orphanClose: true },
  { open: "<\\|channel>(?:thought|analysis)", close: "<channel\\|>", orphanClose: false },
  { open: "<\\|channel\\|>analysis<\\|message\\|>", close: "<\\|end\\|>|(?=<\\|(?:start|channel)\\|>)", orphanClose: false },
];

const reasoningBlockEnd = (text: string, form: ReasoningForm): number => {
  const tokens = new RegExp(`${form.open}|(${form.close})`, "gi");
  let depth = 0;
  let lastClose = -1;
  for (let match = tokens.exec(text); match; match = tokens.exec(text)) {
    if (!match[0]) tokens.lastIndex += 1;
    if (match[1] === undefined) {
      depth += 1;
      continue;
    }
    depth -= 1;
    lastClose = match.index + match[0].length;
    if (depth === 0) return lastClose;
  }
  return lastClose;
};

const orphanCloseEnd = (text: string, form: ReasoningForm): number => {
  const close = new RegExp(form.close, "i").exec(text);
  if (!close || new RegExp(form.open, "i").test(text.slice(0, close.index))) return -1;
  return close.index + close[0].length;
};

export function stripReasoningBlocks(raw: string): string {
  let text = raw;
  let stripped = false;
  for (;;) {
    const rest = text.slice(text.match(reasoningLeadPattern)?.[0].length ?? 0);
    const opened = reasoningForms.find((form) => new RegExp(`^(?:${form.open})`, "i").test(rest));
    const end = opened ? reasoningBlockEnd(rest, opened) : Math.max(-1, ...reasoningForms.filter((form) => form.orphanClose).map((form) => orphanCloseEnd(rest, form)));
    if (opened && end < 0) return "";
    if (end < 0) return stripped ? text.trim() : text;
    text = rest.slice(end);
    stripped = true;
  }
}

const stripChannelTokens = (line: string): string => line.replace(channelNoisePattern, "").trim();

export function stripChannelNoise(raw: string): string {
  const finalMatch = raw.match(harmonyFinalPattern);
  const body = stripReasoningBlocks(finalMatch ? finalMatch[1] : raw);
  const lines = body.replace(harmonyTokenPattern, "").split(/\r?\n/).map((line) => stripChannelTokens(line));
  while (lines.length && /^(?:thought|analysis|final)?$/i.test(lines[0])) lines.shift();
  return lines.join("\n").trim();
}

const parseBareWord = (raw: string): string | undefined => {
  const word = raw.match(/^'([^']*)'$/)?.[1] ?? raw;
  return bareWordPattern.test(word) ? word : undefined;
};

const parseJsonLiteral = (raw: string): PrimitiveValue | undefined => {
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string" || typeof parsed === "number" || typeof parsed === "boolean") return parsed;
  } catch {
    return undefined;
  }
  return undefined;
};

const STATED_NAME_WORDS = 8;

const trimStatedName = (quality: Quality, value: PrimitiveValue | undefined): PrimitiveValue | undefined => {
  if (quality.type !== "string" || typeof value !== "string") return value;
  const trimmed = value.trim();
  const body = trimmed.replace(/[.,;:]$/, "");
  if (body === trimmed || /[.!?…;:]/.test(body) || body.split(/\s+/).length > STATED_NAME_WORDS) return value;
  return body;
};

const restatedPattern = /^(\S+)\s+value=(\S+)$/;

const restatedValue = (raw: string): string => {
  const twice = raw.match(restatedPattern);
  return twice && twice[1] === twice[2] ? twice[1] : raw;
};

const taggable = /^(?:DELTA|FACT|MEMORY)\s|^[A-Za-z0-9_]+=/i;
export const CLAIM_AS_FACT = "claim written as FACT";

const factLine = (line: string, tags: ReadonlyMap<string, string>, clean: boolean): ParsedFact | string | null => {
  const fact = line.match(factPattern) ?? line.match(openFactPattern);
  if (!fact) return null;
  if (clean && /(?:^|\s)type=claim\b/i.test(fact[1])) return CLAIM_AS_FACT;
  const fields = parseFactFields(fact[1]);
  return fields ? { ...fields, ...rowTags(readTagsOf(tags, fields.entities ?? [])), text: fact[2], evidence: fact[3] } : null;
};
const NO_TAGS: ReadonlyMap<string, string> = new Map();
const UNLISTED_PLACE = /^other\s*:\s*(.{1,60})$/i;

export const unlistedPlace = (quality: Quality, value: unknown): string | null => {
  if (quality.key !== PARTY_LOCATION_KEY || quality.type !== "enum" || typeof value !== "string") return null;
  const label = value.trim().match(UNLISTED_PLACE)?.[1]?.trim().replace(/[.,;:]$/, "");
  return label && label.split(/\s+/).length <= 8 ? label : null;
};

export function parseSharedReadResponse(raw: string, story: Pick<NormalizedStory, "qualityByKey">, values: Readonly<Record<string, PrimitiveValue>> = {},
  options: MemoryLineOptions = {}): ParsedSharedRead {
  const result: ParsedSharedRead = { deltas: [], facts: [], memory: [], arcs: [], epistemic: [], ledger: [], rejected: [] };
  const lines = raw.split(/\r?\n/).map((line) => stripChannelTokens(line)).filter(Boolean);

  for (const rawLine of lines) {
    if (rawLine === "NO_DELTA") continue;
    const { line, tags } = taggable.test(rawLine) ? splitReadTags(rawLine) : { line: rawLine, tags: NO_TAGS };
    const bare = line.replace(/^DELTA\s+/, "");
    const delta = line.match(deltaPattern) ?? bare.match(bareDeltaPattern) ?? line.match(openDeltaPattern) ?? bare.match(openBareDeltaPattern);
    if (delta) {
      const q = delta[1];
      const act = q.startsWith("rel_") ? socialAct(tags.get("act")) : undefined;
      const pushDelta = (entry: ParsedDelta) => result.deltas.push(act ? { ...entry, delta: { ...entry.delta, act } } : entry);
      const quality = story.qualityByKey[q];
      if (!quality) {
        result.rejected.push({ line, reason: "unknown quality" });
        continue;
      }
      // The delta's origin is the parser's to state, never the story's to lend:
      // copying the declared source onto a model line made a code-owned quality look extractor-written
      // and walked past the blackboard's own source check.
      if (quality.source !== "extractor") {
        result.rejected.push({ line, reason: "code-owned quality" });
        continue;
      }
      if (!delta[3].trim()) {
        result.rejected.push({ line, reason: "missing evidence" });
        continue;
      }
      const rawValue = restatedValue(delta[2].trim());
      const value = trimStatedName(quality, parseJsonLiteral(rawValue) ?? parseBareWord(rawValue));
      if (q === TENSION_CURRENT_KEY) {
        if (!isTensionLevel(value)) {
          result.rejected.push({ line, reason: "invalid value" });
          continue;
        }
        result.deltas.push({ delta: { q, v: levelToNumeric(value), source: "extractor" }, evidence: delta[3], rawLevel: value, line });
        continue;
      }
      const word = stepWord(value);
      if (word && readsByStep(quality)) {
        pushDelta({ delta: { q, v: resolveStep(quality.step_rule, word, values[q]), source: "extractor" }, evidence: delta[3], line });
        continue;
      }
      const unlisted = unlistedPlace(quality, value);
      if (unlisted) {
        result.place = { label: unlisted, evidence: delta[3] };
        continue;
      }
      if (value === undefined || !qualityAccepts(quality, value)) {
        result.rejected.push({ line, reason: "invalid value" });
        continue;
      }
      pushDelta({ delta: { q, v: value, source: "extractor" }, evidence: delta[3], line });
      continue;
    }

    const fact = factLine(line, tags, options.clean === true);
    if (fact) {
      if (typeof fact === "string") result.rejected.push({ line, reason: fact });
      else result.facts.push(fact);
      continue;
    }

    if (/^MEMORY\s+/i.test(line)) {
      const parsed = parseMemoryLine(line, options);
      if (parsed.entry) result.memory.push({ ...parsed.entry, ...rowTags(readTagsOf(tags, parsed.entry.entities)) });
      else result.rejected.push({ line, reason: parsed.reason ?? "invalid memory line" });
      continue;
    }

    if (/^SCENE_(BREAK|NONE)\b/i.test(line)) {
      const signal = parseSceneBreakLine(line);
      if (signal === null) continue;
      if (signal) {
        result.sceneBreak = signal;
        continue;
      }
      result.rejected.push({ line, reason: "invalid scene break line" });
      continue;
    }

    if (/^\[(arc|resolved|deferred)\]/i.test(line)) {
      const arc = parseArcLine(line);
      if (arc) result.arcs.push(arc);
      else result.rejected.push({ line, reason: "invalid arc line" });
      continue;
    }

    if (/^\[(knows|unaware|suspects|believes|hiding|intends)\]/i.test(line)) {
      const signal = parseEpistemicLine(line);
      if (signal) result.epistemic.push(signal);
      else result.rejected.push({ line, reason: "invalid epistemic line" });
      continue;
    }

    if (/^(?:WITNESS|SPAN)\s/i.test(line)) {
      (result.witness ??= []).push(line);
      continue;
    }

    if (/^\[(promised|kept|broken|renegotiated|released)\]/i.test(line)) {
      (result.promises ??= []).push(line);
      continue;
    }

    if (/^\[rel(?:-end)?:/i.test(line)) {
      const relation = parseRelationLine(line);
      if (relation) result.ledger.push(relation);
      else result.rejected.push({ line, reason: "invalid relation line" });
      continue;
    }

    if (/^\[state:/i.test(line)) {
      const signals = parseLedgerLine(line);
      if (signals.length) result.ledger.push(...signals);
      else result.rejected.push({ line, reason: "invalid state line" });
      continue;
    }

    result.rejected.push({ line, reason: "unrecognized line" });
  }

  return result;
}
