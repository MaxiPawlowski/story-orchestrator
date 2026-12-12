import { hiddenInWindow, hiddenRereadNote, rereadReportingHidden } from "./hiddenReread";

const row = (mes: string, patch: Record<string, unknown> = {}) => ({ name: "Mira", mes, is_user: false, is_system: false, ...patch });
const rows = [row("a"), row("b", { is_system: true }), row("c"), row("note", { is_system: true, extra: { so_row: "note" } }), row("sys", { is_system: true, extra: { type: "narrator" } }), row("d", { is_system: true })];

describe("v2.4 02 D5: a re-read over a hidden source reports hidden", () => {
  it("finds hidden rows inside the window only, never our own rows or narrator lines", () => {
    expect(hiddenInWindow(rows, { from: 0, to: 5 })).toEqual([1, 5]);
    expect(hiddenInWindow(rows, { from: 2, to: 4 })).toEqual([]);
    expect(hiddenInWindow(rows, { from: -1, to: -1 })).toEqual([]);
    expect(hiddenInWindow(rows, { from: 4, to: 99 })).toEqual([5]);
  });

  it("journals one author line that says hidden, never gone, and still runs the read", async () => {
    const notes: Array<[string, string]> = [];
    const runs: string[] = [];
    const reread = rereadReportingHidden(() => rows, (summary, note) => notes.push([summary, note]), async (window, reason) => { runs.push(`${window.from}-${window.to}:${reason}`); return true; });
    expect(await reread({ from: 0, to: 2 }, "conflict-reread")).toBe(true);
    expect(runs).toEqual(["0-2:conflict-reread"]);
    expect(notes).toEqual([[hiddenRereadNote([1], { from: 0, to: 2 }, "conflict-reread").summary, hiddenRereadNote([1], { from: 0, to: 2 }, "conflict-reread").note]]);
    expect(notes[0][0]).toBe("Re-read over hidden message (conflict-reread)");
    expect(notes[0][1]).toContain("hidden is not deleted");
    expect(notes[0][1]).not.toMatch(/evidence gone|source removed/i);
  });

  it("says nothing when the window holds no hidden message", async () => {
    const notes: string[] = [];
    await rereadReportingHidden(() => rows, (summary) => notes.push(summary), async () => false)({ from: 2, to: 4 }, "conflict-reread");
    expect(notes).toEqual([]);
  });
});
