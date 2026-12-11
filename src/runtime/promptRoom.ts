import { estimateTokens } from "@memory/budget";
import { isRecord } from "@utils/guards";
import { messageProbe } from "./promptWindow";

export const ROOM_SAMPLES = 4;

export function headTokens(prompt: string, rows: readonly unknown[], oldest: number | null): number | null {
  if (oldest === null || oldest < 0) return null;
  const history = rows.slice(oldest).reduce<number>((sum, row) => (isRecord(row) && row.is_system !== true && typeof row.mes === "string" ? sum + estimateTokens(row.mes) : sum), 0);
  const head = estimateTokens(prompt) - history;
  return head > 0 ? head : null;
}

export function oldestQuoted(prompt: string, rows: readonly unknown[]): number | null {
  const text = prompt.replace(/\s+/g, " ");
  const index = rows.findIndex((row) => {
    const probe = messageProbe(row);
    return probe !== null && text.includes(probe);
  });
  return index < 0 ? null : index;
}

export class PromptRoom {
  private readonly heads = new Map<string, number[]>();

  observe(key: string, head: number | null): void {
    if (head === null || !Number.isFinite(head) || head <= 0) return;
    const kept = this.heads.get(key) ?? [];
    this.heads.set(key, [...kept, head].slice(-ROOM_SAMPLES));
  }

  head(key: string): number | null {
    const kept = this.heads.get(key);
    return kept?.length ? Math.max(...kept) : null;
  }

  reset(): void {
    this.heads.clear();
  }
}

export const roomKey = (chatId: unknown, member: unknown): string | null => (chatId ? `${String(chatId)}:${member ?? "solo"}` : null);

export const promptRoom = new PromptRoom();
