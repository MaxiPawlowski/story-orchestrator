import { STOCK_CONSTRUCTIONS } from "@stagecraft/repetition";
import {
  NEEDLE_FAMILIES, PROSE_FAMILIES, anaphoraRuns, diffTallies, measureProse, narrationOf, openerVariety, tallyProse, topFamilies, tricolons, vacuousNeedles,
  type ProseFamily,
} from "./measures";

interface Case { hit: string[]; miss: string[]; quoted: string }

const CONTEXT_ONLY = ["player-echo", "retold"];

const CASES: Record<Exclude<ProseFamily, "player-echo" | "retold">, Case> = {
  contrast: {
    hit: ["It was not fear, but resolve.", "Not anger - but something colder.", "It wasn't a threat. It was a promise."],
    miss: ["She did not answer, and he left.", "But the door was locked."],
    quoted: "\"It was not fear, but resolve,\" she said.",
  },
  "instead-of": {
    hit: ["Instead of answering, he poured the tea."],
    miss: ["He answered instead.", "She stood in for the guard."],
    quoted: "\"Instead of talking, walk,\" she said.",
  },
  dash: {
    hit: ["The road—long and wet—ran north.", "He paused – then moved.", "Wait -- no."],
    miss: ["A well-worn path ran north.", "Pages 10-12 were torn."],
    quoted: "\"Wait—no,\" he said.",
  },
  "staged-question": {
    hit: ["The guard waits. What do you do?", "The choice is yours.", "The bridge sways. Do you cross it now?"],
    miss: ["She asked where the road went.", "Does the bridge hold? It does."],
    quoted: "The guard leans in. \"What do you do?\" he asks.",
  },
  gaze: {
    hit: ["Her gaze settled on the map.", "He stared at the fire.", "Their eyes met across the hall.", "She met his eyes."],
    miss: ["He started the fire.", "She looked at the map.", "The stars were out."],
    quoted: "\"Stop staring,\" she said.",
  },
  tricolon: {
    hit: ["She was tired, hungry, and cold.", "He turned, walked out, and shut the door.", "The room smelled of smoke, ash, and rain."],
    miss: ["He bought apples and pears.", "She packed bread, cheese, rope, and a lamp.", "When he left, the room went quiet.", "Her voice drifts from the far end of the hall, soft and hollow.", "He turns to go, but stops and looks over his shoulder."],
    quoted: "\"I am tired, hungry, and cold,\" she said.",
  },
  "heartbeat-breath": {
    hit: ["Her heart pounded.", "His pulse quickened at the sound.", "Her breath caught.", "He let out a shaky breath.", "She held her breath.", "She let out a breath she didn't know she was holding."],
    miss: ["He took a breath of air before the climb.", "The heart of the city was quiet."],
    quoted: "\"My heart pounded,\" she said.",
  },
  apophasis: {
    hit: ["Needless to say, the plan failed.", "He did not need to say it.", "Not to mention the debt.", "Nothing more needed to be said."],
    miss: ["He said it plainly.", "She needed to rest."],
    quoted: "\"Needless to say, it failed,\" he said.",
  },
  litotes: {
    hit: ["The offer was not unwelcome.", "It was not without risk.", "That was no small feat.", "The wine was not bad."],
    miss: ["She did not understand.", "He would not leave until dawn.", "The wine was bad."],
    quoted: "\"Not unlike your father,\" she said.",
  },
  anaphora: {
    hit: ["She waited. She listened. She counted the steps."],
    miss: ["She waited. He listened. She counted.", "The door opened. The wind came in. The lamp went out."],
    quoted: "\"I waited. I listened. I counted,\" she said.",
  },
  melodrama: {
    hit: ["He gave a smile that didn't reach his eyes.", "The air grew thick.", "A shiver ran down her spine.", "Her voice was barely above a whisper.", "His jaw tightened.", "A heavy silence fell."],
    miss: ["He smiled.", "The air was cool.", "Her voice was quiet."],
    quoted: "\"The air grew thick,\" she said.",
  },
};

describe("v3.0 59 D1 + 64 E1: offline prose measures", () => {
  it("names every family once and pairs each with fixtures", () => {
    expect(new Set(PROSE_FAMILIES).size).toBe(PROSE_FAMILIES.length);
    expect(Object.keys(CASES).sort()).toEqual(PROSE_FAMILIES.filter((family) => !CONTEXT_ONLY.includes(family)).sort());
  });

  for (const [family, fixture] of Object.entries(CASES) as Array<[ProseFamily, Case]>) {
    describe(family, () => {
      it.each(fixture.hit)("counts %s", (text) => expect(measureProse(text).counts[family]).toBeGreaterThan(0));
      it.each(fixture.miss)("does not count the near miss %s", (text) => expect(measureProse(text).counts[family]).toBe(0));
      it("does not count quoted dialogue", () => expect(measureProse(fixture.quoted).counts[family]).toBe(0));
    });
  }

  it("counts player echo as shared 4-grams of the player's last line, outside dialogue", () => {
    const player = "I draw my sword and step toward the gate.";
    expect(measureProse("You draw your sword and step toward the gate, slow.", { player }).counts["player-echo"]).toBe(3);
    expect(measureProse("The gate creaks open.", { player }).counts["player-echo"]).toBe(0);
    expect(measureProse("\"I draw my sword and step toward the gate,\" he mocks.", { player }).counts["player-echo"]).toBe(0);
    expect(measureProse("You draw your sword and step toward the gate.").counts["player-echo"]).toBe(0);
  });

  it("v3.0 59 D4: counts a retold player line, a 'you' speech verb with the player's words", () => {
    const player = "*I lean over the map* \"Is the northern gate still open tonight?\"";
    expect(measureProse("You lean over the map and ask whether the northern gate is open tonight. Mira shrugs.", { player }).counts.retold).toBe(1);
    expect(measureProse("\"Is the northern gate still open tonight?\" you ask. Mira shrugs.", { player }).counts.retold).toBe(1);
    expect(measureProse("Mira studies the northern gate on the map. \"Open tonight? No.\"", { player }).counts.retold).toBe(0);
    expect(measureProse("You ask about supper. Mira shrugs.", { player }).counts.retold).toBe(0);
    expect(measureProse("You lean over the map and ask whether the northern gate is open tonight.").counts.retold).toBe(0);
    expect(measureProse("You ask whether it is so.", { player: "Is it so?" }).counts.retold).toBe(0);
  });

  it("counts one tricolon per list and one run per anaphora streak", () => {
    expect(tricolons("Bread, salt, and wine. Rope, oil and a lamp.")).toBe(2);
    expect(anaphoraRuns("He ran. He fell. He rose. He ran again.")).toBe(1);
  });

  it("masks dialogue by paragraph, closing an open quote at the paragraph end", () => {
    expect(narrationOf("A \"b\" c")).toBe("A     c");
    expect(narrationOf("He said, \"Stop.\nShe left.")).toBe("He said,       \nShe left.");
    expect(narrationOf("“Curly” x")).toBe("        x");
  });

  it("shares stock constructions with the runtime repetition detector", () => {
    const sources = NEEDLE_FAMILIES.flatMap((family) => family.needles.map((needle) => needle.source));
    for (const id of ["not-but", "held-breath", "mix-of"]) expect(sources).toContain(STOCK_CONSTRUCTIONS.find((entry) => entry.id === id)?.pattern.source);
  });

  it("has no vacuous needle, and the guard catches planted ones", () => {
    expect(vacuousNeedles()).toEqual([]);
    expect(vacuousNeedles([{ id: "planted", needles: [/x?/, /\s*/, /\bok\b/] }, { id: "empty", needles: [] }])).toEqual([
      "planted: /x?/", "planted: /\\s*/", "empty: no needles",
    ]);
    expect(measureProse("").counts).toEqual(Object.fromEntries(PROSE_FAMILIES.map((family) => [family, 0])));
  });

  it("tallies per 1,000 narration words, ranks families and diffs arms", () => {
    const a = tallyProse([measureProse("Her heart pounded. Her breath caught. He stared."), measureProse("The road ran north.")]);
    expect(a.texts).toBe(2);
    expect(a.totals["heartbeat-breath"]).toBe(2);
    expect(a.textsWithHit["heartbeat-breath"]).toBe(1);
    expect(a.per1000["heartbeat-breath"]).toBe(Number(((2 / a.narrationWords) * 1000).toFixed(3)));
    expect(topFamilies(a)).toEqual(["heartbeat-breath", "gaze"]);
    expect(tallyProse([]).per1000.gaze).toBeNull();
    const b = tallyProse([measureProse("The road ran north and the rain held off.")]);
    expect(diffTallies(a, b)["heartbeat-breath"]).toBeLessThan(0);
  });

  it("measures opener variety across a window", () => {
    expect(openerVariety(["She waits.", "She waits again.", "*The door opens.*"])).toEqual({ texts: 3, distinct: 2, ratio: 0.667 });
    expect(openerVariety([]).ratio).toBeNull();
  });
});
