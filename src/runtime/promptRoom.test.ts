import { headTokens, oldestQuoted, PromptRoom, roomKey } from "./promptRoom";
import { compactionBand, compactionCut } from "@memory/historyCompaction";

const row = (text: string, extra: Record<string, unknown> = {}) => ({ mes: text, ...extra });

describe("plan 85 B4: the room history gets is the prompt minus its head", () => {
  it("measures the head as the prompt's tokens minus the rows in the window, system rows not counted", () => {
    const rows = [row("a".repeat(400)), row("b".repeat(400)), row("note".repeat(50), { is_system: true }), row("c".repeat(400))];
    const prompt = `${"h".repeat(4000)}${"b".repeat(400)}${"c".repeat(400)}`;
    expect(headTokens(prompt, rows, 1)).toBe(1000);
    expect(headTokens(prompt, rows, null)).toBeNull();
    expect(headTokens("x", rows, 0)).toBeNull();
  });

  it("starts the history at the oldest row quoted anywhere, so a reworded row inside the window cannot inflate the head", () => {
    const line = (tag: string) => `On the ${tag} day the keeper ${tag.repeat(3)} counted boats until dark`;
    const rows = [row(line("first")), row(line("second")), row(line("third")), row(line("fourth"))];
    const prompt = `head text\n${line("second")}\nthird, reworded by a repair pass\n${line("fourth")}`;
    expect(oldestQuoted(prompt, rows)).toBe(1);
    expect(oldestQuoted("nothing here", rows)).toBeNull();
  });

  it("keeps the largest of the last few heads per chat and member, and forgets on reset", () => {
    const room = new PromptRoom();
    [1500, 900, 800, 700, 650].forEach((head) => room.observe("c:3", head));
    expect(room.head("c:3")).toBe(900);
    room.observe("c:3", null);
    room.observe("c:3", -5);
    expect(room.head("c:3")).toBe(900);
    expect(room.head("c:4")).toBeNull();
    room.reset();
    expect(room.head("c:3")).toBeNull();
    expect(roomKey("c", 3)).toBe("c:3");
    expect(roomKey("c", undefined)).toBe("c:solo");
    expect(roomKey(null, 3)).toBeNull();
  });

  it("recorded 8K shape (2026-12-07): about 6,100 of 6,792 tokens are head, so the old band let ST trim every turn and the measured one does not", () => {
    const context = 6792;
    const head = 6100;
    const costs = Array.from({ length: 120 }, (_, index) => 60 + ((index * 41) % 140));
    const keptOver = (band: NonNullable<ReturnType<typeof compactionBand>>) => costs.filter((_, index) => {
      const cut = compactionCut(costs.slice(0, index + 1), band);
      return costs.slice(cut, index + 1).reduce((sum, cost) => sum + cost, 0) > context - head;
    }).length;
    expect(keptOver(compactionBand(context)!)).toBeGreaterThan(100);
    expect(keptOver(compactionBand(context, head)!)).toBe(0);
  });
});
