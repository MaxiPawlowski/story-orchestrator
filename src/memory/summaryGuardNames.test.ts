import { guardSummary, retryNames } from "./summaryGuard";

const nothing = () => false;
const PREVIOUS = "Wren and Mira reached the Lantern Inn at dusk. Tobin warned them about the toll Esk keeps.";
const WINDOW = "Tobin: The road is clear.\nMira: Then we go.";

describe("v3.0 64 D3: a dropped-detail refusal names what was dropped", () => {
  it("returns the dropped names with the count, as the previous summary spells them", () => {
    const verdict = guardSummary({ summary: "Wren and Mira slept at the Lantern Inn.", previous: PREVIOUS, window: WINDOW, vocabulary: ["wren", "MIRA", "esk", "Tobin"], covered: nothing });
    expect(verdict).toEqual({ ok: false, reason: "dropped-detail", dropped: 2, names: ["Tobin", "Esk"] });
    if (verdict.ok) throw new Error("expected a refusal");
    verdict.names.forEach((name) => expect(PREVIOUS).toContain(name));
  });

  it("a name held elsewhere in memory is not reported, and a vocabulary name absent from the previous summary never is", () => {
    const verdict = guardSummary({ summary: "Wren and Mira slept at the Lantern Inn.", previous: PREVIOUS, window: WINDOW, vocabulary: ["Tobin", "Esk", "Orrin"], covered: (name) => name === "Tobin" });
    expect(verdict).toMatchObject({ ok: false, reason: "dropped-detail", dropped: 1, names: ["Esk"] });
  });

  it("other refusals carry no names", () => {
    expect(guardSummary({ summary: "I'm sorry, I can't help with that.", previous: PREVIOUS, window: WINDOW, vocabulary: [], covered: nothing }))
      .toEqual({ ok: false, reason: "refused", dropped: 0, names: [] });
    expect(guardSummary({ summary: "Wren, Mira, Tobin, Esk, Lantern Inn.", previous: PREVIOUS, window: WINDOW, vocabulary: [], covered: nothing }))
      .toEqual({ ok: false, reason: "collapsed", dropped: 0, names: [] });
  });

  it("retry names keep only names whose line survives the resting filter, adding each while the joined line still does", () => {
    const resting = (text: string) => (/silver|vault/i.test(text) ? "" : text);
    expect(retryNames(["Esk", "Silver Vault", "Tobin"], resting)).toEqual(["Esk", "Tobin"]);
    const joined = (text: string) => (text.includes(",") ? "" : text);
    expect(retryNames(["Esk", "Tobin", "Orrin"], joined)).toEqual(["Esk"]);
    expect(retryNames(["Esk"], joined)).toEqual(["Esk"]);
  });
});
