import { foldJsonSpaces, normalizeJsonText } from "./json";

describe("57 H2: normalizeJsonText folds decorative spaces outside strings, for every JSON reply it serves", () => {
  it("makes a reply with a no-break or zero-width space between tokens parse", () => {
    const raw = "```json\n{\u00a0\"ops\":\u2009[\u200b{\"kind\":\u3000\"note\"}\ufeff]}\n```";
    expect(() => JSON.parse(raw.slice(8, -4))).toThrow();
    expect(JSON.parse(normalizeJsonText(raw))).toEqual({ ops: [{ kind: "note" }] });
  });

  it("leaves string contents byte-exact, escaped quotes included", () => {
    const value = { a: "one\u00a0two \\\"three\u200b\" four\u3000", b: ["\u2009"] };
    const text = JSON.stringify(value).replace(":", ":\u00a0");
    expect(JSON.parse(foldJsonSpaces(text))).toEqual(value);
  });

  it("returns text with nothing to fold as the same string", () => {
    const text = "{\"a\": \"b c\"}";
    expect(foldJsonSpaces(text)).toBe(text);
    expect(normalizeJsonText(` ${text} `)).toBe(text);
  });
});
