import { foldedFind } from "@utils/foldedFind";
import { parseEpistemicLine, parseEpistemicRetire } from "./parse";
import type { ParsedEpistemicSignal } from "./types";

export interface RetireClaim {
  index: number;
  quote: string | null;
}

export interface RetireDecision {
  retire: string[];
  held: string[];
}

export const RETIRE_QUOTE_MIN_WORDS = 2;
export const RETIRE_QUOTE_MIN_CHARS = 8;

const RETIRE = /^\[retire\]\s*/i;
const QUOTED = /(?:quote\s*=\s*)?["“]([^"”]+)["”]/i;

export function parseRetireClaims(line: string): RetireClaim[] {
  const trimmed = line.trim();
  if (!RETIRE.test(trimmed)) return [];
  const rest = trimmed.replace(RETIRE, "");
  const quoted = QUOTED.exec(rest);
  const head = quoted ? rest.slice(0, quoted.index) : rest;
  const quote = quoted ? quoted[1].trim() : null;
  return (head.match(/\d+/g) ?? []).map((value) => ({ index: Number(value), quote }));
}

export function quoteResolves(quote: string | null, texts: readonly string[]): boolean {
  if (!quote) return false;
  const words = quote.split(/\s+/).filter((word) => /\w/.test(word));
  if (words.length < RETIRE_QUOTE_MIN_WORDS || quote.length < RETIRE_QUOTE_MIN_CHARS) return false;
  return texts.some((text) => text.includes(quote) || foldedFind(text, quote) !== null);
}

export function retireDecision(claims: readonly RetireClaim[], existingIds: readonly string[], texts: readonly string[]): RetireDecision {
  const retire = new Set<string>();
  const asked = new Set<string>();
  claims.forEach((claim) => {
    const id = existingIds[claim.index - 1];
    if (!id) return;
    asked.add(id);
    if (quoteResolves(claim.quote, texts)) retire.add(id);
  });
  return { retire: [...retire], held: [...asked].filter((id) => !retire.has(id)) };
}

export interface KnowledgeAnswer {
  signals: ParsedEpistemicSignal[];
  retire: string[];
  held: string[];
}

export function readKnowledgeAnswer(reply: string, existingIds: readonly string[], scene: readonly string[] | null): KnowledgeAnswer {
  const lines = reply.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && line.toUpperCase() !== "NONE");
  const signals = lines.flatMap((line) => parseEpistemicLine(line) ?? []);
  if (scene) return { signals, ...retireDecision(lines.flatMap(parseRetireClaims), existingIds, scene) };
  const retire = [...new Set(lines.flatMap(parseEpistemicRetire))].flatMap((index) => existingIds[index - 1] ?? []);
  return { signals, retire, held: [] };
}
