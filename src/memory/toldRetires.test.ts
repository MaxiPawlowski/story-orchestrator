import { activeEpistemic, applyEpistemicSignals, rollbackEpistemic } from "./epistemic";
import { parseLedgerLine } from "./parse";
import { journalTold, TOLD_RETIRED, toldBy } from "./told";
import type { EpistemicEntry, ParsedEpistemicSignal } from "./types";

const row = (id: string, subject: string, tag: EpistemicEntry["tag"], content: string, extra: Partial<EpistemicEntry> = {}): EpistemicEntry => ({
  id, subject, tag, content, createdAt: 3, messageId: 27,
  provenance: { source: "extractor", messageId: 27, boundary: 3, pass: `epistemic:${tag}`, validity: "live" },
  ...extra,
} as EpistemicEntry);

const sig = (tag: ParsedEpistemicSignal["tag"], subject: string, content: string): ParsedEpistemicSignal => ({ tag, subject, content });

const SECRET = "The reasons she was thrown out of the hill clan.";
const stored = [
  row("hide", "Wren", "hiding", SECRET, { hiddenFrom: "Oren Vale" }),
  row("unaware", "Pell", "unaware", "The bridge at the ford has fallen."),
  row("pinned", "Wren", "hiding", "Where the ledger is buried.", { hiddenFrom: "Oren Vale", pinned: true }),
];

describe("v3.0 76.7: a secret told to its target is no longer kept from them (trial)", () => {
  it("a knows line for the target that restates the content retires the hiding and unaware rows", () => {
    const told = [sig("knows", "Oren", "Wren was thrown out of the hill clan, and the reasons."), sig("knows", "Pell", "The bridge at the ford has fallen.")];
    const applied = applyEpistemicSignals(stored, [], { boundary: 9, messageId: 28, toldAloud: toldBy(told) });
    expect(applied.retired.map((entry) => entry.id).sort()).toEqual(["hide", "unaware"]);
    expect(activeEpistemic(applied.entries).map((entry) => entry.id)).toEqual(["pinned"]);
    expect(activeEpistemic(rollbackEpistemic(applied.entries, 28)).map((entry) => entry.id)).toEqual(["hide", "unaware", "pinned"]);
  });

  it("keeps the row when the knows line names someone else, says something else, or the trial is off", () => {
    expect(applyEpistemicSignals(stored, [], { boundary: 9, messageId: 28, toldAloud: toldBy([sig("knows", "Pell", SECRET)]) }).retired).toEqual([]);
    expect(applyEpistemicSignals(stored, [], { boundary: 9, messageId: 28, toldAloud: toldBy([sig("knows", "Oren", "The clan lives in the hills.")]) }).retired).toEqual([]);
    expect(applyEpistemicSignals(stored, [sig("knows", "Oren", SECRET)], { boundary: 9, messageId: 28 }).retired).toEqual([]);
  });

  it("keeps the row when the same read restates the concealment", () => {
    const signals = [sig("hiding", "Wren", SECRET)].map((signal) => ({ ...signal, hiddenFrom: "Oren Vale" }));
    const applied = applyEpistemicSignals(stored, signals, { boundary: 9, messageId: 28, toldAloud: toldBy([...signals, sig("knows", "Oren", SECRET)]) });
    expect(applied.retired).toEqual([]);
  });
});

describe("v3.0 76.7: a ledger value holding another field is split, never stored", () => {
  it("reads a missing pipe as two fields and drops the empty one", () => {
    expect(parseLedgerLine("[state:Wren:character] outfit_disguise=carried_items=bow, arrows")).toEqual([
      { entity: "Wren", entityType: "character", field: "carried_items", value: "bow, arrows" },
    ]);
    expect(parseLedgerLine("[state:Wren:character] condition=tired | carried_items=rope")).toEqual([
      { entity: "Wren", entityType: "character", field: "condition", value: "tired" },
      { entity: "Wren", entityType: "character", field: "carried_items", value: "rope" },
    ]);
  });
});

describe("v3.0 84 batch B: journalTold marks only the rows the told check retired", () => {
  it("journals the told rows with a count and returns them; nothing told, nothing journalled", () => {
    const journal = jest.fn();
    const told = [sig("knows", "Oren", "Wren was thrown out of the hill clan, and the reasons.")];
    const applied = applyEpistemicSignals(stored, [], { boundary: 9, messageId: 28, toldAloud: toldBy(told) }, ["unaware"]);
    expect(journalTold(applied.retired, toldBy(told), journal).map((entry) => entry.id)).toEqual(["hide"]);
    expect(journal).toHaveBeenCalledWith(`1 ${TOLD_RETIRED}`, `Wren hiding from Oren Vale: "${SECRET}"`);
    const none = jest.fn();
    expect(journalTold(applied.retired, toldBy([]), none)).toEqual([]);
    expect(none).not.toHaveBeenCalled();
  });
});
