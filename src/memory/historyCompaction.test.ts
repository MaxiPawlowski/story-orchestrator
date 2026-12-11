import { compactionBand, compactionCut, historyRoom, planCompaction, type CompactionBand } from "./historyCompaction";

const band: CompactionBand = { high: 100, low: 50, keep: 2 };
const entries = (costs: number[]) => costs.map((cost, id) => ({ id, cost }));

describe("chunked history compaction (v3.0 40 A3)", () => {
  it("drops nothing until the history passes the high mark, then drops down to the low mark at once", () => {
    expect(compactionCut(Array(10).fill(10), band)).toBe(0);
    expect(compactionCut(Array(11).fill(10), band)).toBe(6);
  });

  it("holds the cut for several turns after a drop (hysteresis)", () => {
    const cuts = Array.from({ length: 30 }, (_, length) => compactionCut(Array(length + 1).fill(10), band));
    const moves = cuts.filter((cut, index) => index > 0 && cut !== cuts[index - 1]).length;
    expect(moves).toBe(4);
    expect(new Set(cuts.slice(11, 16))).toEqual(new Set([6]));
  });

  it("is a replay of the chat's growth: the cut for any prefix is the cut that chat had at that length", () => {
    const costs = Array.from({ length: 80 }, (_, index) => 5 + ((index * 37) % 23));
    const online: number[] = [];
    let cut = 0;
    let held = 0;
    costs.forEach((cost, index) => {
      held += cost;
      if (held > band.high) while (cut < index + 1 - band.keep && held > band.low) { held -= costs[cut]; cut += 1; }
      if (held > band.high) while (cut < index && held > band.low) { held -= costs[cut]; cut += 1; }
      online.push(cut);
    });
    costs.forEach((_, index) => expect(compactionCut(costs.slice(0, index + 1), band)).toBe(online[index]));
  });

  it("always keeps the newest message; the keep floor yields only when the newest messages alone pass the high mark (plan 85 B4)", () => {
    expect(compactionCut([10, 10, 500], band)).toBe(2);
    expect(compactionCut([500, 500], band)).toBe(1);
    expect(compactionCut([500], band)).toBe(0);
    expect(compactionCut([60, 60, 60], band)).toBe(2);
  });

  it("never drops a message past the ceiling (the last read window and the short-term summary)", () => {
    const rows = entries(Array(11).fill(10));
    expect(planCompaction(rows, band, 99)).toEqual({ cutId: 6, dropped: 6, tokens: 60, clamped: false });
    expect(planCompaction(rows, band, 3)).toEqual({ cutId: 4, dropped: 4, tokens: 40, clamped: true });
    expect(planCompaction(rows, band, -1)).toBeNull();
    expect(planCompaction(entries(Array(5).fill(10)), band, 99)).toBeNull();
  });

  it("harvest 2026-11-08 D1: the kept history starts at a player message, moving the cut back, never past the ceiling", () => {
    const rows = entries(Array(11).fill(10)).map((entry) => ({ ...entry, player: entry.id % 4 === 0 }));
    expect(planCompaction(rows, band, 99)).toEqual({ cutId: 4, dropped: 4, tokens: 40, clamped: false });
    expect(planCompaction(rows, band, 2)).toEqual({ cutId: 3, dropped: 3, tokens: 30, clamped: true });
    const none = entries(Array(11).fill(10)).map((entry) => ({ ...entry, player: false }));
    expect(planCompaction(none, band, 99)).toEqual({ cutId: 6, dropped: 6, tokens: 60, clamped: false });
  });

  it("sizes the band from the room history gets once the head is known (plan 85 B4)", () => {
    expect(historyRoom(6792, 6100)).toBe(692);
    expect(historyRoom(6792, 9000)).toBe(0);
    expect(historyRoom(6792, null)).toBe(6792);
    expect(compactionBand(6792, 6100)).toEqual({ high: 588, low: 380, keep: 12 });
    expect(compactionBand(31368, 7500)).toEqual({ high: 20287, low: 13127, keep: 12 });
    expect(compactionBand(31368, 1000)).toEqual({ high: 23526, low: 15684, keep: 12 });
    expect(compactionBand(6792, 9000)).toEqual({ high: 0, low: 0, keep: 12 });
  });

  it("8K and 32K: with a measured head the window holds between cuts, so the history never outgrows the room", () => {
    const cases = [{ context: 6792, head: 6100, row: [40, 160], oldOver: true }, { context: 31368, head: 7500, row: [120, 700], oldOver: false }, { context: 31368, head: 10500, row: [120, 700], oldOver: true }];
    cases.forEach(({ context, head, row, oldOver }) => {
      const room = context - head;
      const live = compactionBand(context, head)!;
      const costs = Array.from({ length: 300 }, (_, index) => row[0] + ((index * 53) % (row[1] - row[0])));
      const cuts = costs.map((_, index) => compactionCut(costs.slice(0, index + 1), live));
      costs.forEach((_, index) => {
        const held = costs.slice(cuts[index], index + 1).reduce((sum, cost) => sum + cost, 0);
        expect(held <= room || index === cuts[index]).toBe(true);
      });
      const moves = cuts.filter((cut, index) => index > 0 && cut !== cuts[index - 1]).length;
      expect(moves).toBeLessThan(costs.length / 2);
      const old = compactionBand(context)!;
      const oldCuts = costs.map((_, index) => compactionCut(costs.slice(0, index + 1), old));
      const over = costs.filter((_, index) => costs.slice(oldCuts[index], index + 1).reduce((sum, cost) => sum + cost, 0) > room).length;
      expect(over > 0).toBe(oldOver);
    });
  });

  it("sizes the band from the prompt budget and refuses a missing one", () => {
    expect(compactionBand(32000)).toEqual({ high: 24000, low: 16000, keep: 12 });
    expect(compactionBand(0)).toBeNull();
    expect(compactionBand(Number.NaN)).toBeNull();
  });
});
