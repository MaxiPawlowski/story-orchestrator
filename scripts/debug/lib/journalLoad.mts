import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

export interface JournalLine<T = any> { line: number; value: T }

export interface JournalLoad<T = any> { rows: JournalLine<T>[]; total: number; unique: number; duplicates: number; malformed: number }

const digest = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 16);

export function journalRowKey(row: Record<string, any>): string {
  const body = `${String(row?.summary ?? '')}\u0001${JSON.stringify(row?.detail ?? null)}`;
  return [row?.chatId ?? '', row?.at ?? '', row?.kind ?? '', row?.boundary ?? '', row?.messageId ?? '', digest(body)].join('|');
}

export function parseJournal(text: string): JournalLoad {
  const seen = new Set<string>();
  const rows: JournalLine[] = [];
  let total = 0;
  let duplicates = 0;
  let malformed = 0;
  text.split(/\r?\n/).forEach((raw, at) => {
    if (!raw.trim()) return;
    total += 1;
    let value: any;
    try { value = JSON.parse(raw); } catch {
      malformed += 1;
      rows.push({ line: at + 1, value: { unparsed: raw } });
      return;
    }
    const key = value && typeof value === 'object' ? journalRowKey(value) : `raw|${digest(raw)}`;
    if (seen.has(key)) { duplicates += 1; return; }
    seen.add(key);
    rows.push({ line: at + 1, value });
  });
  return { rows, total, unique: rows.length, duplicates, malformed };
}

export const journalRows = (text: string): Array<Record<string, any>> =>
  parseJournal(text).rows.filter((row) => row.value && typeof row.value === 'object' && !row.value.unparsed).map((row) => row.value);

export const dedupeJournalText = (text: string): string => {
  const lines = text.split(/\r?\n/);
  const kept = new Set(parseJournal(text).rows.map((row) => row.line));
  const out = lines.filter((raw, at) => raw.trim() && kept.has(at + 1));
  return out.length ? `${out.join('\n')}\n` : '';
};

export function loadJournal(path: string): JournalLoad {
  return existsSync(path) ? parseJournal(readFileSync(path, 'utf-8')) : { rows: [], total: 0, unique: 0, duplicates: 0, malformed: 0 };
}

export const loadJournalRows = (path: string) => loadJournal(path).rows.filter((row) => row.value && !row.value.unparsed).map((row) => row.value as Record<string, any>);

export function journalKeys(path: string): Set<string> {
  return new Set(loadJournal(path).rows.filter((row) => row.value && !row.value.unparsed).map((row) => journalRowKey(row.value)));
}
