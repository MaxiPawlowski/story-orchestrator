import { repairGluedCapitals } from "./gluedCapital";

describe("stray capital stuck to a word (plan 75 C)", () => {
  it("drops a capital letter glued to the end of a word before punctuation, a space or a mark", () => {
    expect(repairGluedCapitals("\"I hold the doorwayK. Nothing passes.\"")).toEqual({ text: "\"I hold the doorway. Nothing passes.\"", tokens: 1 });
    expect(repairGluedCapitals("\"It mustR wake now!\"")?.text).toBe("\"It must wake now!\"");
    expect(repairGluedCapitals("*The lamp gutters and fadesQ*")?.text).toBe("*The lamp gutters and fades*");
    expect(repairGluedCapitals("He waited for theZ\u2014for the signal.")?.text).toBe("He waited for the\u2014for the signal.");
  });

  it("drops the whole token when the same word follows it", () => {
    expect(repairGluedCapitals("She looks up at theW the old ferryman.")).toEqual({ text: "She looks up at the old ferryman.", tokens: 1 });
  });

  it("counts several tokens in one reply", () => {
    expect(repairGluedCapitals("The rowanB bends. The creekF runs.")).toEqual({ text: "The rowan bends. The creek runs.", tokens: 2 });
  });

  it("leaves names, mixed-case words and hyphenated glitches alone", () => {
    for (const text of [
      "Ask McAllister and DeWitt about the macOS box.",
      "Her eBay listing and the iPhone in the jQuery docs.",
      "A pH of five, ten dB, the camelCase key.",
      "The grain is theR-rank kind.",
      "Plain prose with nothing stuck to it.",
    ]) {
      expect(repairGluedCapitals(text)).toBeNull();
    }
  });

  it("is idempotent", () => {
    const once = repairGluedCapitals("I have the ridgeT. It will not pass me.")?.text ?? "";
    expect(repairGluedCapitals(once)).toBeNull();
  });
});
