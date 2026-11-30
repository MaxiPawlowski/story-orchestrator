import { repairStrayScript } from "./strayScript";

const LEAD = "*Mara kneels by the cold hearth and studies the ash for a long while.* ";

describe("stray script runs in English replies (plan 71 C47)", () => {
  it("keeps a parenthesised English gloss without the parentheses", () => {
    const text = `${LEAD}She hums the old tune with a wild,祈祷 (prayer-like) intensity.`;
    expect(repairStrayScript(text)).toEqual({ text: `${LEAD}She hums the old tune with a wild, prayer-like intensity.`, runs: 1, glosses: 1 });
  });

  it("takes a gloss in full-width parentheses or after a space", () => {
    expect(repairStrayScript(`${LEAD}Her voice turns 静か（quiet） and low.`)?.text).toBe(`${LEAD}Her voice turns quiet and low.`);
    expect(repairStrayScript(`${LEAD}Her voice turns 조용히 (softly) low.`)?.text).toBe(`${LEAD}Her voice turns softly low.`);
  });

  it("removes a run with no gloss and mends the spacing", () => {
    expect(repairStrayScript(`${LEAD}The rope creaks 突然 as the boat drifts.`)?.text).toBe(`${LEAD}The rope creaks as the boat drifts.`);
    expect(repairStrayScript(`${LEAD}The rope creaks 突然. The boat drifts.`)?.text).toBe(`${LEAD}The rope creaks. The boat drifts.`);
    expect(repairStrayScript(`${LEAD}The rope creaks,突然 the boat drifts.`)?.text).toBe(`${LEAD}The rope creaks, the boat drifts.`);
    expect(repairStrayScript(`ゆっくり ${LEAD.trim()}`)?.text).toBe(LEAD.trim());
    expect(repairStrayScript(`${LEAD.trim()} 終わり。`)?.text).toBe(LEAD.trim());
  });

  it("repairs several runs in one reply and counts them", () => {
    const result = repairStrayScript(`${LEAD}A gull cries 一度 (once) and the tide turns 速く.`);
    expect(result).toEqual({ text: `${LEAD}A gull cries once and the tide turns.`, runs: 2, glosses: 1 });
  });

  it("keeps a parenthesis that is not English", () => {
    expect(repairStrayScript(`${LEAD}She says 祈祷 (3) twice.`)?.text).toBe(`${LEAD}She says (3) twice.`);
  });

  it("leaves a reply alone when it is not mostly Latin script or has no run", () => {
    expect(repairStrayScript(`${LEAD}She hums the old tune softly.`)).toBeNull();
    expect(repairStrayScript("She hums 祈祷 softly.")).toBeNull();
    expect(repairStrayScript(`${LEAD}彼女は古い歌を静かに口ずさみ、灰を見つめている。`)).toBeNull();
    expect(repairStrayScript(`${LEAD}She stops。`)).toBeNull();
    expect(repairStrayScript("")).toBeNull();
  });

  it("is idempotent", () => {
    const once = repairStrayScript(`${LEAD}She hums with a wild,祈祷 (prayer-like) intensity.`)?.text ?? "";
    expect(repairStrayScript(once)).toBeNull();
  });
});
