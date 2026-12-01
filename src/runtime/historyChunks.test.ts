import { addSample, CAPACITY_SAMPLES, capacityOf, chunkGrid, chunkTokens, droppableEnd, firstMissing, overflowSample, planChunks, probeOf, type ChunkRow } from "./historyChunks";

const row = (cost: number, player = false, id: number | null = null, ignored = false): ChunkRow => ({ cost, player, id, ignored });
const chatOf = (count: number, cost = 100): ChunkRow[] => Array.from({ length: count }, (_, index) => row(cost, index % 2 === 0, index));

describe("chunkGrid", () => {
  it("puts a grid point each time the cumulative cost passes a chunk, from the chat start", () => {
    expect(chunkGrid(chatOf(20), 500)).toEqual([0, 6, 10, 16]);
  });

  it("snaps a point forward to the next player row within half a chunk", () => {
    const rows = chatOf(20);
    expect(chunkGrid(rows, 500).slice(1).every((point) => rows[point].player)).toBe(true);
  });

  it("is prefix-stable: appending rows never moves an earlier point", () => {
    const full = chunkGrid(chatOf(60), 700);
    for (let length = 1; length <= 60; length += 1) {
      const grid = chunkGrid(chatOf(length), 700);
      expect(full.slice(0, grid.length)).toEqual(grid);
    }
  });

  it("does not depend on which rows are already ignored", () => {
    const rows = chatOf(30);
    const marked = rows.map((entry, index) => (index < 9 ? { ...entry, ignored: true } : entry));
    expect(chunkGrid(marked, 600)).toEqual(chunkGrid(rows, 600));
  });
});

describe("planChunks", () => {
  const plan = (rows: ChunkRow[], capacity: number | null, ceiling: number | null = 10_000) => planChunks(rows, { capacity, chunk: 500, ceiling });

  it("changes nothing without a measured capacity", () => {
    expect(plan(chatOf(40), null).floor).toBe(0);
  });

  it("picks the earliest grid point whose remainder fits", () => {
    const result = plan(chatOf(40), 2000);
    expect(result.fits).toBe(true);
    expect(result.grid).toContain(result.floor);
    expect(result.remainder).toBeLessThanOrEqual(2000);
    const before = result.grid[result.grid.indexOf(result.floor) - 1];
    expect((40 - before) * 100).toBeGreaterThan(2000);
  });

  it("keeps the floor fixed for many turns, then drops about a chunk at once", () => {
    const floors: number[] = [];
    for (let length = 1; length <= 120; length += 1) floors.push(plan(chatOf(length), 2000).floor);
    const moves = floors.filter((floor, index) => index > 0 && floor !== floors[index - 1]).length;
    const trimmedTurns = floors.filter((floor) => floor > 0).length;
    expect(moves).toBeLessThan(trimmedTurns / 4);
    floors.forEach((floor, index) => { if (index > 0 && floor !== floors[index - 1]) expect(floor - floors[index - 1]).toBeGreaterThanOrEqual(3); });
  });

  it("is a pure function of the rows: a rollback to an earlier length gives the floor that length had (rollback is replay)", () => {
    const forward = Array.from({ length: 90 }, (_, index) => plan(chatOf(index + 1), 2500).floor);
    const back = Array.from({ length: 90 }, (_, index) => plan(chatOf(90 - index), 2500).floor).reverse();
    expect(back).toEqual(forward);
  });

  it("never drops a message past the read ceiling", () => {
    const rows = chatOf(40);
    const result = plan(rows, 1000, 12);
    expect(result.floor).toBeLessThanOrEqual(droppableEnd(rows, 12));
    expect(result.fits).toBe(false);
    expect(result.clamped).toBe(true);
    expect(plan(rows, 1000, -1).floor).toBe(0);
    expect(plan(rows, 1000, null).floor).toBe(0);
  });

  it("counts only kept rows in the remainder", () => {
    const rows = chatOf(40).map((entry, index) => (index < 20 ? { ...entry, ignored: true } : entry));
    expect(plan(rows, 2500).floor).toBe(0);
  });

  it("gives each member its own floor from its own capacity", () => {
    const rows = chatOf(80);
    const narrator = Array.from({ length: 80 }, (_, index) => plan(rows.slice(0, index + 1), 1800).floor);
    const member = Array.from({ length: 80 }, (_, index) => plan(rows.slice(0, index + 1), 3000).floor);
    expect(narrator).not.toEqual(member);
    expect(Array.from({ length: 80 }, (_, index) => plan(rows.slice(0, index + 1), 1800).floor)).toEqual(narrator);
  });
});

describe("observation", () => {
  const texts = Array.from({ length: 10 }, (_, index) => `message number ${index} says something long enough to probe`);
  const probes = texts.map(probeOf);

  it("finds no missing row when the whole history is in the prompt", () => {
    expect(firstMissing(texts.join("\n"), probes)).toBeNull();
  });

  it("names the newest row SillyTavern dropped from the top", () => {
    expect(firstMissing(texts.slice(4).join("\n"), probes)).toBe(3);
  });

  it("refuses an inconsistent read (an older row still present)", () => {
    expect(firstMissing([texts[1], ...texts.slice(4)].join("\n"), probes)).toBeNull();
  });

  it("skips rows too short to probe", () => {
    expect(probeOf("ok")).toBeNull();
    expect(firstMissing(texts.slice(4).join("\n"), [null, null, null, null, ...probes.slice(4)])).toBeNull();
  });

  it("samples the kept cost only when SillyTavern trimmed into the kept rows", () => {
    const rows = texts.map((_, index) => row(100, false, index, index < 2));
    expect(overflowSample(rows, 3)).toBe(600);
    expect(overflowSample(rows, 1)).toBeNull();
    expect(overflowSample(rows, null)).toBeNull();
  });

  it("keeps the smallest of the last samples, with a margin", () => {
    let samples: number[] = [];
    for (const sample of [9000, 8000, 8500, null, 0]) samples = addSample(samples, sample);
    expect(samples).toEqual([9000, 8000, 8500]);
    expect(capacityOf(samples)).toBe(Math.floor(8000 * 0.97));
    for (let index = 0; index < CAPACITY_SAMPLES; index += 1) samples = addSample(samples, 9500);
    expect(capacityOf(samples)).toBe(Math.floor(9500 * 0.97));
    expect(capacityOf([])).toBeNull();
  });

  it("sizes a chunk from the reply context", () => {
    expect(chunkTokens(28000)).toBe(5600);
    expect(chunkTokens(0)).toBeNull();
  });
});
