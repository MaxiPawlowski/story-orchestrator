import { buildEpistemicPassPrompt, QUOTED_RETIRE_LINE, RETIRE_LINE } from "./contract";
import { parseRetireClaims, quoteResolves, retireDecision } from "./removalEvidence";

const SCENE = ["Aria: I told Bram everything about the vault.", "Bram: So that’s where the key went."];

describe("v3.0 61 E2a: a knowledge retire carries words from the scene", () => {
  it("parses numbers and the quote in both forms; a bare retire has no quote", () => {
    expect(parseRetireClaims('[retire] 2 | "I told Bram everything"')).toEqual([{ index: 2, quote: "I told Bram everything" }]);
    expect(parseRetireClaims('[retire] 1, 3 quote="that’s where the key went"')).toEqual([{ index: 1, quote: "that’s where the key went" }, { index: 3, quote: "that’s where the key went" }]);
    expect(parseRetireClaims("[retire] 4")).toEqual([{ index: 4, quote: null }]);
    expect(parseRetireClaims("[knows] Aria | the vault")).toEqual([]);
  });

  it("a quote resolves when it is in a message, exactly or with folded quotes; too short or invented words do not", () => {
    expect(quoteResolves("I told Bram everything", SCENE)).toBe(true);
    expect(quoteResolves("So that's where the key went", SCENE)).toBe(true);
    expect(quoteResolves("Bram knows the secret", SCENE)).toBe(false);
    expect(quoteResolves("vault", SCENE)).toBe(false);
    expect(quoteResolves(null, SCENE)).toBe(false);
  });

  it("only a resolving quote retires; a bare or unresolved retire is held and the row kept", () => {
    const claims = [...parseRetireClaims('[retire] 1 | "I told Bram everything"'), ...parseRetireClaims("[retire] 2"), ...parseRetireClaims('[retire] 3 | "he forgave her"'), ...parseRetireClaims('[retire] 9 | "I told Bram everything"')];
    expect(retireDecision(claims, ["e1", "e2", "e3"], SCENE)).toEqual({ retire: ["e1"], held: ["e2", "e3"] });
  });
});

describe("v3.0 61 E2a: the knowledge prompt asks for the scene's words only when the switch is on", () => {
  it("quoted line on, the old line off; nothing changes without existing entries", () => {
    const existing = [{ tag: "hiding", subject: "Kael", hiddenFrom: "Mara", content: "the theft" }];
    expect(buildEpistemicPassPrompt("Kael: hi", ["Kael"], existing, "", true)).toContain(QUOTED_RETIRE_LINE);
    expect(buildEpistemicPassPrompt("Kael: hi", ["Kael"], existing)).toContain(RETIRE_LINE);
    expect(buildEpistemicPassPrompt("Kael: hi", ["Kael"], existing)).not.toContain("words copied exactly");
    expect(buildEpistemicPassPrompt("Kael: hi", ["Kael"], [], "", true)).toBe(buildEpistemicPassPrompt("Kael: hi", ["Kael"], []));
  });
});
