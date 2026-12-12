import { isRecord } from "@utils/guards";

export interface RereadWindow {
  from: number;
  to: number;
}

const hidden = (row: unknown): boolean => {
  if (!isRecord(row) || row.is_system !== true) return false;
  const extra = isRecord(row.extra) ? row.extra : {};
  return extra.type !== "narrator" && extra.so_row === undefined;
};

export const hiddenInWindow = (rows: readonly unknown[], window: RereadWindow): number[] => {
  if (window.from < 0 || window.to < window.from) return [];
  const end = Math.min(rows.length - 1, window.to);
  const found: number[] = [];
  for (let index = Math.max(0, window.from); index <= end; index += 1) if (hidden(rows[index])) found.push(index);
  return found;
};

export const hiddenRereadNote = (ids: readonly number[], window: RereadWindow, reason: string): { summary: string; note: string } => ({
  summary: `Re-read over hidden ${ids.length === 1 ? "message" : "messages"} (${reason})`,
  note: `hidden: ${ids.length === 1 ? "message" : "messages"} ${ids.join(", ")} in ${window.from}-${window.to}. The re-read cannot see hidden text, `
    + "and hidden is not deleted: nothing read from them is quarantined or marked gone, and unhiding returns them to later reads.",
});

export const rereadReportingHidden = <T,>(rows: () => readonly unknown[], journal: (summary: string, note: string) => void, run: (window: RereadWindow, reason: string) => Promise<T>) =>
  (window: RereadWindow, reason: string): Promise<T> => {
    const ids = hiddenInWindow(rows(), window);
    if (ids.length) {
      const report = hiddenRereadNote(ids, window, reason);
      journal(report.summary, report.note);
    }
    return run(window, reason);
  };
