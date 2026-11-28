import { cutChapterTail, keptRequired, parseChapterRecord } from "./chapterRecord";
import type { ChapterInput } from "./chapterInput";

const input = {
  items: [{ id: "s1", kind: "scene", text: "Max barred the gate at dusk." }], openArcs: [], roster: [{ id: "max", name: "Max" }], places: [], previous: null,
} as unknown as ChapterInput;

describe("v3.0 64 D6: optional sections last, parsed again without them before any re-ask", () => {
  it("a cut reply keeps every section finished before the cut; the section being written is dropped", () => {
    const cut = "SUMMARY:\nMax barred the gate.\nSHORT:\nThe gate held.\nCONSEQUENCES:\n- the gate is barred [src: s1]\nPEOPLE:\n- Max: wat";
    expect(cutChapterTail(cut)).toBe("SUMMARY:\nMax barred the gate.\nSHORT:\nThe gate held.\nCONSEQUENCES:\n- the gate is barred [src: s1]");
    expect(parseChapterRecord(cutChapterTail(cut)!, input)).toMatchObject({ ok: true, record: { consequences: [{ sources: ["s1"] }], people: [] } });
  });

  it("a cut inside SUMMARY or SHORT salvages nothing", () => {
    expect(cutChapterTail("SUMMARY:\nMax barred")).toBeNull();
    expect(cutChapterTail("SUMMARY:\nMax barred the gate.\nSHORT:\nThe ga")).toBeNull();
    expect(cutChapterTail("no sections at all")).toBeNull();
  });

  it("a failing optional consequence is dropped; a failing required summary is not rescued", () => {
    const parsed = parseChapterRecord("SUMMARY:\nMax barred the gate.\nSHORT:\nThe gate held.\nCONSEQUENCES:\n- kept [src: s1]\n- the gate fell to Zed [src: s1]\n- lost [src: x]", input);
    expect(parsed.ok && keptRequired(parsed.record, input)?.consequences.map((item) => item.text)).toEqual(["kept"]);
    const invented = parseChapterRecord("SUMMARY:\nMax met Zed at the gate.\nSHORT:\nThe gate held.", input);
    expect(invented.ok && keptRequired(invented.record, input)).toBeNull();
    const clean = parseChapterRecord("SUMMARY:\nMax barred the gate.\nSHORT:\nThe gate held.", input);
    expect(clean.ok && keptRequired(clean.record, input)).toBe(clean.ok && clean.record);
  });
});
