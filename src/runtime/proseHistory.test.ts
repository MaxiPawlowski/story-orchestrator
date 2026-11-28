import { repairDashes, repairGaze } from "../polish/proseRepair";
import { liveIds } from "./compactHistory";
import { HistoryRepairCache, repairHistoryRows, type HistoryRow } from "./proseHistory";

const GAZE = "*Mara ties the rope off at the post, her gaze fixed on the water.* \"We leave at dawn.\"";
const GAZE_FIXED = "*Mara ties the rope off at the post.* \"We leave at dawn.\"";
const DASH = "*The dock is quiet—too quiet. A gull cries—once—and the rope creaks.*";

const chat = () => [
  { name: "Mara", is_user: false, mes: GAZE, extra: {} },
  { name: "You", is_user: true, mes: "I check the knots.", extra: {} },
  { name: "Mara", is_user: false, mes: GAZE, extra: {} },
  { name: "Note", is_user: false, is_system: true, mes: GAZE, extra: {} },
  { name: "Ivo", is_user: false, mes: DASH, extra: {} },
  { name: "You", is_user: true, mes: "Let's go.", extra: {} },
  { name: "Mara", is_user: false, mes: GAZE, extra: {} },
];

const promptCopy = (live: ReturnType<typeof chat>): HistoryRow[] => live.filter((row) => !row.is_system).map((row) => ({ ...row }));

const both = (text: string) => repairDashes(repairGaze(text).text).text;

const run = (rows: HistoryRow[], live: readonly unknown[], repaired: (text: string) => string = both) => {
  const ids = liveIds(live);
  return repairHistoryRows(rows, (row) => ids.get(row.extra) ?? null, live, repaired);
};

describe("v3.0 59 D3: clean only the prompt copy of past replies", () => {
  it("repairs character replies after the player's first line, never the saved text, the greeting, the player or the newest row", () => {
    const live = chat();
    const rows = promptCopy(live);
    expect(run(rows, live)).toBe(2);
    expect(rows.map((row) => row.mes)).toEqual([GAZE, "I check the knots.", GAZE_FIXED, both(DASH), "Let's go.", GAZE]);
    expect(live.map((row) => row.mes)).toEqual(chat().map((row) => row.mes));
  });

  it("is a no-op when the repairs leave the text alone, and idempotent on a second pass", () => {
    const live = chat();
    const rows = promptCopy(live);
    expect(run(rows, live, (text) => text)).toBe(0);
    run(rows, live);
    const once = rows.map((row) => row.mes);
    expect(run(rows, live)).toBe(0);
    expect(rows.map((row) => row.mes)).toEqual(once);
  });

  it("keeps text ST added around the reply (thinking prefix) and skips a row whose text a regex changed", () => {
    const live = chat();
    const rows = promptCopy(live);
    rows[2].mes = `<think>Plan—then act.</think>\n${GAZE}`;
    rows[3].mes = DASH.replace("quiet", "calm");
    expect(run(rows, live)).toBe(1);
    expect(rows[2].mes).toBe(`<think>Plan—then act.</think>\n${GAZE_FIXED}`);
    expect(rows[3].mes).toBe(DASH.replace("quiet", "calm"));
  });

  it("skips rows that are not live messages (folded or compacted summaries) and a chat with no player line", () => {
    const live = chat();
    const rows: HistoryRow[] = [{ mes: GAZE, extra: {} }, ...promptCopy(live)];
    expect(run(rows, live)).toBe(2);
    expect(rows[0].mes).toBe(GAZE);
    const greetings = [{ name: "Mara", is_user: false, mes: GAZE, extra: {} }, { name: "Ivo", is_user: false, mes: DASH, extra: {} }];
    expect(run(greetings.map((row) => ({ ...row })), greetings)).toBe(0);
  });

  it("gives the same prompt copy for a reply on every request (prefix stable), whatever its position", () => {
    const live = chat();
    const first = promptCopy(live);
    run(first, live);
    const next = [...live, { name: "You", is_user: true, mes: "Onward.", extra: {} }, { name: "Ivo", is_user: false, mes: DASH, extra: {} }];
    const second = promptCopy(next);
    run(second, next);
    expect(second.slice(0, first.length - 1).map((row) => row.mes)).toEqual(first.slice(0, -1).map((row) => row.mes));
    expect(second[first.length - 1].mes).toBe(GAZE_FIXED);
  });

  it("caches repaired text per scope and drops the cache when the scope changes", () => {
    const cache = new HistoryRepairCache();
    let calls = 0;
    const counted = (text: string) => { calls += 1; return repairGaze(text); };
    expect(cache.repaired("a", GAZE, [counted])).toBe(GAZE_FIXED);
    expect(cache.repaired("a", GAZE, [counted])).toBe(GAZE_FIXED);
    expect(calls).toBe(1);
    expect(cache.repaired("b", GAZE, [counted])).toBe(GAZE_FIXED);
    expect(calls).toBe(2);
  });
});
