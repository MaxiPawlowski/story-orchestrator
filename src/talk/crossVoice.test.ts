import { crossVoiceHits, partyNames, trimCrossVoice, trimSaidLines, type VoiceParty } from "./crossVoice";

const others: VoiceParty[] = [
  { id: "bram", names: partyNames("Bram Holt", ["the Smith"]) },
  { id: "max", names: partyNames("Max"), player: true },
];

const BODY = "*Mara checks the rope twice and ties it off at the post, then looks back at the dark water.* \"We leave at dawn.\"";

describe("cross-voice detector", () => {
  it("finds a header line for another member in its common shapes", () => {
    for (const header of ["Bram:", "**Bram:**", "**Bram Holt**:", "> Bram:", "the Smith:"]) {
      const hits = crossVoiceHits(`${BODY}\n${header} "Agreed."`, ["Mara"], others);
      expect(hits.map((hit) => [hit.kind, hit.party])).toEqual([["header", "bram"]]);
    }
  });

  it("finds prose attribution for another member or the player, never for the speaker", () => {
    expect(crossVoiceHits(`${BODY} "Fine," Bram said.`, ["Mara"], others).map((hit) => hit.kind)).toEqual(["said"]);
    expect(crossVoiceHits(`${BODY} Max asks, "Why?"`, ["Mara"], others)).toEqual([expect.objectContaining({ kind: "said", party: "max", player: true })]);
    expect(crossVoiceHits(`"Fine," Mara said.\nMara: "Go."`, ["Mara"], others)).toEqual([]);
  });

  it("ignores a name mid-line, a lowercase word and the speaker's own header", () => {
    expect(crossVoiceHits(`${BODY} She glances at Bram: nothing.`, ["Mara"], others)).toEqual([]);
    expect(crossVoiceHits(`${BODY}\nmax: a word`, ["Mara"], others)).toEqual([]);
    expect(crossVoiceHits(`Mara: ${BODY}`, ["Mara"], others)).toEqual([]);
  });

  it("does not let a shared given name count as another member when it is also the speaker's", () => {
    expect(crossVoiceHits(`${BODY}\nBram: "Yes."`, ["Bram Stone"], others)).toEqual([]);
  });
});

describe("cross-voice trim", () => {
  it("cuts from the first foreign header line and keeps the speaker's part", () => {
    const trim = trimCrossVoice(`${BODY}\n\n**Bram:** "Agreed." *He nods.*\nMax: "Then go."`, ["Mara"], others);
    expect(trim?.text).toBe(BODY);
    expect(trim?.hit.party).toBe("bram");
    expect(trim?.removed).toBeGreaterThan(0);
    expect(trim?.cut).toBe("tail");
  });

  it("drops only a foreign header block at the very start and keeps the narration after it", () => {
    const lead = "Bram: *Bram shifts the hammer on his shoulder.* \"Quiet out here.\"";
    for (const text of [`${lead}\n${BODY}`, `${lead}\n\n${BODY}`, `  **Bram:** *He nods.*\n"Too quiet."\n${BODY}`]) {
      const trim = trimCrossVoice(text, ["Narrator"], others);
      expect(trim).toEqual({ text: BODY, hit: expect.objectContaining({ party: "bram", at: expect.any(Number) }), removed: text.length - BODY.length, cut: "lead" });
    }
  });

  it("keeps the speaker's own header and cuts a later foreign header after a lead block", () => {
    const own = `Narrator: ${BODY}`;
    expect(trimCrossVoice(`Bram: "Agreed."\n${own}`, ["Narrator"], others)?.text).toBe(own);
    expect(trimCrossVoice(`Bram: "Agreed."\n${BODY}\nMax: "Then go."`, ["Narrator"], others)?.text).toBe(BODY);
  });

  it("leaves a reply whose lead block leaves too little untouched", () => {
    expect(trimCrossVoice("Bram: \"Agreed.\"\n*He nods.*", ["Narrator"], others)).toBeNull();
    expect(trimCrossVoice("Bram: \"Agreed.\"\n\"And we go at once, all of us, before the tide turns.\"", ["Narrator"], others)).toBeNull();
    expect(trimCrossVoice(`Bram: "Agreed."\nMax: ${BODY}`, ["Narrator"], others)).toBeNull();
  });

  it("keeps a reply that would be left too short, and one with no header", () => {
    expect(trimCrossVoice("*Nods.*\nBram: \"Agreed, we go now.\"", ["Mara"], others)).toBeNull();
    expect(trimCrossVoice("Bram: the whole reply is his.", ["Mara"], others)).toBeNull();
    expect(trimCrossVoice(`${BODY} "Fine," Bram said.`, ["Mara"], others)).toBeNull();
  });
});

describe("said-line trim", () => {
  const narration = "*The fog thickens over the street and the shrieking grows louder from every alley around them.*";

  it("drops a line where a member speaks in quotes and keeps the narration", () => {
    for (const line of [
      "\"We're out of time!\" *Bram's voice calls from the rooftop, sharp.* \"Get out of there!\"",
      "\"Hold the door,\" Bram said, and turned back to the street.",
      "Bram shouts, \"Down!\" and ducks behind the cart.",
      "\"Move,\" Bram barks.",
    ]) {
      const trim = trimSaidLines(`${narration}\n\n${line}`, ["Narrator"], others);
      expect(trim).toEqual({ text: narration, hit: expect.objectContaining({ kind: "said", party: "bram" }), removed: expect.any(Number), cut: "said" });
    }
  });

  it("keeps lines that name a member without giving them quoted words, and the speaker's own lines", () => {
    const text = `${narration}\nBram's voice is gone, swallowed by the fog. *Nobody answers.*\n"Run," Mara said.`;
    expect(trimSaidLines(text, ["Mara"], others)).toBeNull();
  });

  it("drops every member line but keeps a reply that would be left too short", () => {
    const two = `${narration}\n"Go," Bram said.\n\n"Now," the Smith said.`;
    expect(trimSaidLines(two, ["Narrator"], others)?.text).toBe(narration);
    expect(trimSaidLines(`*Nods.*\n"Go," Bram said.`, ["Narrator"], others)).toBeNull();
  });
});
