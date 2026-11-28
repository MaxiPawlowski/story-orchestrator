import { judgeGolden, readJudgeJson } from "../../test/support/judgeGolden";
import { buildLoreRequests, readLore, type LoreEntry } from "./lore";
import { loreArms, loreExclusivePasses, mentions, scoreLoreExclusive, titleKey, type LoreExclusiveCase, type LoreExclusiveFloors } from "./loreExclusiveCalibration";

type Row = Omit<LoreExclusiveCase, "candidates"> & { pool: string };
const fixture = readJudgeJson<{ floors: LoreExclusiveFloors; pools: Record<string, LoreEntry[]>; rows: Row[] }>("test/fixtures/judge/lore-exclusive.json");
const cases: LoreExclusiveCase[] = fixture.rows.map((row) => ({ id: row.id, scene: row.scene, needed: row.needed, candidates: fixture.pools[row.pool] }));

describe("v3.0 67 2.5: exclusive lore selection X1/X2 on the lore windows", () => {
  it("keys an entry by its title after the dash, as a whole phrase", () => {
    const entry = { world: "w", uid: 1, comment: "Place - Aegis City", content: "" };
    expect(titleKey(entry)).toBe("Aegis City");
    expect([mentions("They reach aegis city at dusk.", entry), mentions("Aegis Citys", entry)]).toEqual([true, false]);
  });

  it.each(["run1", "run2"])("%s: X2 noise passes, X1 recall is a recorded miss (59/70 against 0.85)", (run) => {
    const golden = judgeGolden(`lore-exclusive.${run}`);
    const arms = new Map(cases.map((entry) => {
      const chunks = buildLoreRequests(entry.candidates, entry.scene).map((chunk) => ({ chunk, answers: golden.answer(chunk.request) }));
      return [entry.id, chunks.every((item) => item.answers) ? loreArms(entry, chunks.flatMap((item) => readLore(item.answers ?? {}, item.chunk.entries))) : null];
    }));
    const score = scoreLoreExclusive(cases, arms);
    process.stdout.write(`${run} ${JSON.stringify(score)} pass=${loreExclusivePasses(score, fixture.floors)}\n`);
    expect(score.unanswered).toBe(0);
    expect(score).toMatchObject({ turns: 32, needed: 70, exclusiveHit: 59, forceHit: 61 });
    expect(score.noiseRatio).toBeLessThanOrEqual(fixture.floors.noiseRatioMax);
    expect(loreExclusivePasses(score, fixture.floors)).toBe(false);
  });
});
