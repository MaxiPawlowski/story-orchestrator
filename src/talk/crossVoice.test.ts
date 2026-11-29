import { QUOTE_SHAPES, crossVoiceHits, partyNames, replyVoicing, trimCrossVoice, trimSaidLines, type VoiceParty } from "./crossVoice";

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

describe("reply voicing detector", () => {
  const cast: VoiceParty[] = [{ id: "bram", names: partyNames("Bram Holt") }, { id: "ilse", names: partyNames("Ilse") }];
  const shapes = (text: string) => replyVoicing(text, ["Narrator"], cast).lines.map((line) => [line.shape, line.party]);

  it("follows a member-led action line into the quoted line after it", () => {
    expect(shapes("Bram shifts his weight by the fire.\n\n\"The bridge is the honest way,\" he says.")).toEqual([["action", "bram"], ["pronoun", "bram"]]);
    expect(shapes("Ilse leans back against a tree.\n\"Three years ago I lost a map.\" She shrugs.")).toEqual([["action", "ilse"], ["carried", "ilse"]]);
  });

  it("reads a quote on a line led by a member, in or out of asterisks, and a possessive voice", () => {
    expect(shapes("*Bram snorts, crossing his arms.* \"So we die. Lovely.\"")).toEqual([["led", "bram"]]);
    expect(shapes("*Ilse's voice is like silk.* \"A fine tale.\"")).toEqual([["named", "ilse"]]);
    expect(shapes("Bram Holt grins. \"Ford.\"")).toEqual([["led", "bram"]]);
  });

  it("gives a pronoun-led quote to the member the same line names before it", () => {
    expect(shapes("*The waterskin reaches Ilse. She takes a sip.* \"Ready enough,\" she says.")).toEqual([["pronoun", "ilse"]]);
  });

  it("does not give a pronoun-led quote to a member named more than a sentence before it", () => {
    const text = "*The stranger flinches at the crack of Bram's arrows, then pulls the latch. The window swings open on a cramped attic. The figure is an old woman, her eyes milky.* She speaks in a voice like dry parchment. \"You came at last.\"";
    expect(shapes(text)).toEqual([]);
    expect(trimSaidLines(text, ["Narrator"], cast, QUOTE_SHAPES)).toBeNull();
    expect(shapes("*The rain eases. Bram lowers his bow. He speaks low.* \"Not yet.\"")).toEqual([["pronoun", "bram"]]);
  });

  it("does not carry a member past narration led by something else, or onto a stranger's words", () => {
    expect(shapes("Bram nods.\n*The fire pops.*\n\"Halt!\"")).toEqual([["action", "bram"]]);
    expect(shapes("Bram nods.\n\"Halt!\" a guard shouts from the trees.")).toEqual([["action", "bram"]]);
    expect(shapes("*The innkeeper wipes a mug.* \"More ale?\"")).toEqual([]);
    expect(shapes("Bram nods.\n\"A wise precaution,\" *the woman says, her voice low.*\n\"Go home.\"")).toEqual([["action", "bram"]]);
  });

  it("strips the speaker's own header and never counts the speaker", () => {
    expect(shapes("Narrator: Bram leans in.")).toEqual([["action", "bram"]]);
    expect(replyVoicing("Narrator: \"Night falls,\" Narrator says.", ["Narrator"], cast).lines).toEqual([]);
  });

  it("lists who was given words and who only acted", () => {
    const voicing = replyVoicing("Ilse sharpens a knife.\nBram laughs. \"Fine.\"", ["Narrator"], cast);
    expect(voicing.quoted).toEqual(["bram"]);
    expect(voicing.acted).toEqual(["ilse"]);
  });
});

describe("said-line trim, measured shapes (plan 71 C6 v2)", () => {
  const cast: VoiceParty[] = [{ id: "bram", names: partyNames("Bram Holt") }, { id: "max", names: partyNames("Max"), player: true }];
  const opening = "*Rain drums on the tavern roof while the fire burns low and the room empties out.*";
  const closing = "*Somewhere outside a cart rattles past and the lantern by the door gutters in the draught.*";

  it("drops a quote led by the member's name, a pronoun quote after the member's action, and that action as its lead-in", () => {
    for (const middle of ["*Bram snorts.* \"Fine.\"", "Bram sets down his mug.\n\n\"Fine,\" he says.", "Bram sets down his mug.\n\"Three winters ago I lost a map.\""]) {
      const trim = trimSaidLines(`${opening}\n\n${middle}\n\n${closing}`, ["Narrator"], cast, QUOTE_SHAPES);
      expect(trim?.text).toBe(`${opening}\n\n${closing}`);
      expect(trim?.hit).toEqual(expect.objectContaining({ party: "bram", player: false }));
    }
  });

  it("takes the member's whole beat around a removed quote, so no line about them is left dangling", () => {
    const beat = "Bram straightens.\n\"The ford.\"\n*He sheathes his knife and looks at the river.*";
    expect(trimSaidLines(`${opening}\n${beat}\n${closing}`, ["Narrator"], cast, QUOTE_SHAPES)?.text).toBe(`${opening}\n${closing}`);
    expect(trimSaidLines(`${beat}\n*He nods once.*`, ["Narrator"], cast, QUOTE_SHAPES)).toBeNull();
  });

  it("removes whole lines only, never part of one, and keeps the player's echoed words", () => {
    expect(trimSaidLines(`${opening}\nBram nods.\n"Wait," you say, and he stops.\n${closing}`, ["Narrator"], cast, QUOTE_SHAPES)).toBeNull();
    const trim = trimSaidLines(`${opening} Bram grins at the door.\n"Late again," he mutters.\n${closing}`, ["Narrator"], cast, QUOTE_SHAPES);
    expect(trim?.text).toBe(`${opening} Bram grins at the door.\n${closing}`);
  });

  it("by default drops only quotes attributed by name, and never a quote the speaker attributes to itself", () => {
    expect(trimSaidLines(`${opening}\nBram sets down his mug.\n"Fine," he says.\n${closing}`, ["Mara"], cast)).toBeNull();
    expect(trimSaidLines(`${opening}\nBram shrugs. "Fine," Mara says.\n${closing}`, ["Mara"], cast, QUOTE_SHAPES)).toBeNull();
  });
});
