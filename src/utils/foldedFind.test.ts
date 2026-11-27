import { foldedFind, foldedSpans, foldWithMap } from "./foldedFind";

describe("v3.0 61 E4: quote folding with an offset map", () => {
  it.each([
    ["I’ll bring him home", "I'll bring him home"],
    ["I'll bring him home", "I’ll bring him home"],
    ["“Stay,” she said", "\"Stay,\" she said"],
    ["\"Stay,\" she said", "“Stay,” she said"],
    ["north—before dawn", "north-before dawn"],
  ])("curly and straight pairs match both ways: %s", (text, needle) => {
    expect(foldedFind(text, needle)).toEqual([0, text.length]);
  });

  it("offsets point into the original text when folding changes length", () => {
    const text = "Wait… the ﬁre. I’ll ﬁnd him.";
    const span = foldedFind(text, "I'll find him");
    expect(span).not.toBeNull();
    const [from, to] = span as [number, number];
    expect(text.slice(from, to)).toBe("I’ll ﬁnd him");
    expect(foldWithMap("…").folded).toBe("...");
    expect(foldWithMap("ﬁ").folded).toBe("fi");
  });

  it("never matches half of a folded character or a base letter without its mark", () => {
    expect(foldedFind("ﬁre", "ire")).toBeNull();
    expect(foldedFind("café au lait", "cafe au")).toBeNull();
    expect(foldedFind("café au lait", "café au")).toEqual([0, 8]);
  });

  it("is case sensitive and lists every occurrence by original offset", () => {
    expect(foldedFind("I'll go", "i'll go")).toBeNull();
    expect(foldedSpans("it’s here, it's there", "it's")).toEqual([[0, 4], [11, 15]]);
    expect(foldedSpans("anything", "")).toEqual([]);
  });
});
