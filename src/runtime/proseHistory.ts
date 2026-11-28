import type { ProseRepairResult } from "../polish/proseRepair";

export interface HistoryRow {
  mes?: unknown;
  extra?: unknown;
  [key: string]: unknown;
}

interface LiveMessage {
  mes?: unknown;
  is_user?: unknown;
  is_system?: unknown;
  name?: unknown;
}

export type HistoryRepair = (text: string) => ProseRepairResult;

const HISTORY_CACHE_LIMIT = 4000;

export class HistoryRepairCache {
  private key = "";
  private texts = new Map<string, string>();

  repaired(key: string, saved: string, repairs: readonly HistoryRepair[]): string {
    if (key !== this.key || this.texts.size >= HISTORY_CACHE_LIMIT) {
      this.key = key;
      this.texts = new Map();
    }
    const held = this.texts.get(saved);
    if (held !== undefined) return held;
    const text = repairs.reduce((current, repair) => repair(current).text, saved);
    this.texts.set(saved, text);
    return text;
  }
}

const firstPlayerLine = (live: readonly unknown[]): number =>
  live.findIndex((message) => (message as LiveMessage | null)?.is_user === true && (message as LiveMessage).is_system !== true);

const characterReply = (message: LiveMessage | null | undefined): message is LiveMessage & { mes: string } =>
  Boolean(message) && message?.is_user !== true && message?.is_system !== true && typeof message?.name === "string" && Boolean(message.name)
  && typeof message?.mes === "string" && Boolean(message.mes.trim());

export function repairHistoryRows(
  rows: HistoryRow[], idOf: (row: HistoryRow) => number | null, live: readonly unknown[], repaired: (saved: string) => string,
): number {
  const opening = firstPlayerLine(live);
  if (opening < 0) return 0;
  let changed = 0;
  rows.forEach((row, index) => {
    if (index === rows.length - 1 || typeof row.mes !== "string") return;
    const id = idOf(row);
    const message = id === null ? null : (live[id] as LiveMessage | null | undefined);
    if (id === null || id < opening || !characterReply(message)) return;
    const text = repaired(message.mes);
    if (text === message.mes) return;
    const at = row.mes.lastIndexOf(message.mes);
    if (at < 0) return;
    row.mes = row.mes.slice(0, at) + text + row.mes.slice(at + message.mes.length);
    changed += 1;
  });
  return changed;
}
