const CITATION = /\[\s*(r\d+(?:\s*,\s*r\d+)*)\s*\]/gi;

export const citationNumbers = (text: string): number[] =>
  [...text.matchAll(CITATION)].flatMap((hit) => hit[1].split(",").map((id) => Number(id.trim().slice(1))));

export const withoutCitations = (text: string): string => text.replace(/\s*\[\s*r\d+(?:\s*,\s*r\d+)*\s*\]/gi, "").replace(/\s+([.!?,;:])/g, "$1").trim();

export const citedRowLines = (rows: readonly string[]): string[] => rows.map((row, at) => `[r${at + 1}] ${row}`);
