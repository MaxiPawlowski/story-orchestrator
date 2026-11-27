import { candidateKey, ConsumptionLedger, ContinuedPrefixes, rowIneligible, writeMismatch, type LedgerEvent, type PolishRow } from "./ledger";

const hash = (row: PolishRow) => String(row.mes);
const row = (): PolishRow => ({ name: "Mara", mes: "*Mara smirks.*", send_date: "t3", swipe_id: 0 });

const open = (ledger = new ConsumptionLedger(), at = 1000) => {
  const target = row();
  const candidate = ledger.start(candidateKey(target, "chat-a", 3, hash), 1, at, 45000);
  return { ledger, target, candidate };
};

describe("v2.9 plan 03 S0: consumption ledger", () => {
  it.each<[string, LedgerEvent]>([
    ["generation-started", { kind: "generation-started", chatId: "chat-a" }],
    ["player-sent", { kind: "player-sent" }],
    ["chat-changed", { kind: "chat-changed" }],
    ["row-mutated", { kind: "mutation", id: 3 }],
    ["row-mutated", { kind: "mutation", id: 1 }],
    ["row-mutated", { kind: "mutation", id: null }],
    ["generation-stopped", { kind: "generation-stopped", lastId: 3 }],
    ["deadline", { kind: "tick", now: 46000 }],
    ["story-updated", { kind: "story-updated" }],
  ])("abandons on %s", (reason, event) => {
    const { ledger, candidate } = open();
    expect(ledger.observe(event)).toEqual([candidate]);
    expect(candidate.abandoned).toBe(reason);
  });

  it.each<[string, LedgerEvent]>([
    ["a dry run", { kind: "generation-started", chatId: "chat-a", dryRun: true }],
    ["another chat's generation", { kind: "generation-started", chatId: "chat-b" }],
    ["a later row's mutation", { kind: "mutation", id: 4 }],
    ["another row stopped", { kind: "generation-stopped", lastId: 5 }],
    ["a tick before the deadline", { kind: "tick", now: 45999 }],
  ])("keeps the candidate live through %s", (_label, event) => {
    const { ledger, candidate } = open();
    expect(ledger.observe(event)).toEqual([]);
    expect(candidate.abandoned).toBeNull();
  });

  it("is idempotent per reply revision: the same row opens the same candidate, a new swipe a new one", () => {
    const { ledger, target, candidate } = open();
    expect(ledger.start(candidateKey(target, "chat-a", 3, hash), 1, 2000, 45000)).toBe(candidate);
    const swiped = { ...target, swipe_id: 1, mes: "*Mara shrugs.*" };
    expect(ledger.start(candidateKey(swiped, "chat-a", 3, hash), 1, 2000, 45000)).not.toBe(candidate);
  });

  it("refuses the write when the row is another object, another swipe, changed text or past the deadline", () => {
    const { target, candidate } = open();
    expect(writeMismatch(candidate, { row: target, sameObject: true, chatId: "chat-a" }, hash, 2000)).toBeNull();
    expect(writeMismatch(candidate, { row: target, sameObject: false, chatId: "chat-a" }, hash, 2000)).toBe("write-mismatch");
    expect(writeMismatch(candidate, { row: { ...target, swipe_id: 1, mes: "*Mara shrugs.*" }, sameObject: true, chatId: "chat-a" }, hash, 2000)).toBe("write-mismatch");
    expect(writeMismatch(candidate, { row: { ...target, mes: "edited" }, sameObject: true, chatId: "chat-a" }, hash, 2000)).toBe("write-mismatch");
    expect(writeMismatch(candidate, { row: target, sameObject: true, chatId: "chat-b" }, hash, 2000)).toBe("write-mismatch");
    expect(writeMismatch(candidate, { row: target, sameObject: true, chatId: "chat-a" }, hash, 46000)).toBe("deadline");
  });
});

describe("v2.9 plan 03: rows never eligible in v1", () => {
  it.each<[string, PolishRow | null, unknown, boolean]>([
    ["player-row", { mes: "Hi", is_user: true }, "normal", false],
    ["system-row", { mes: "Note", is_system: true }, "normal", false],
    ["impersonate", { mes: "Hi" }, "impersonate", false],
    ["scripted", { mes: "Authored line." }, "command", false],
    ["stopped", { mes: "Half a rep" }, "normal", true],
    ["thought-only", { mes: "  " }, "normal", false],
    ["no-row", null, "normal", false],
  ])("%s", (reason, target, type, stopped) => {
    expect(rowIneligible(target, type, stopped)).toBe(reason);
  });

  it("a normal, swipe or continue reply is eligible", () => {
    for (const type of ["normal", "swipe", "continue", undefined]) expect(rowIneligible({ mes: "*Mara smirks.*" }, type, false)).toBeNull();
  });
});

describe("57 B1: the polish ledger and the continue prefix never key on the swipe number", () => {
  it("a candidate opened before a lower swipe was deleted still writes; the swipe number is not its identity", () => {
    const ledger = new ConsumptionLedger();
    const target: PolishRow = { ...row(), swipe_id: 2 };
    const candidate = ledger.start(candidateKey(target, "chat-a", 3, hash), 1, 1000, 45000);
    target.swipe_id = 1;
    expect(writeMismatch(candidate, { row: target, sameObject: true, chatId: "chat-a" }, hash, 2000)).toBeNull();
    expect(ledger.start(candidateKey(target, "chat-a", 3, hash), 1, 2000, 45000)).toBe(candidate);
  });

  it("a continue after a lower swipe was deleted finds the text it continues", () => {
    const prefixes = new ContinuedPrefixes();
    const target: PolishRow = { ...row(), swipe_id: 2 };
    prefixes.remember(target, "*Mara smirks.*");
    target.swipe_id = 1;
    expect(prefixes.prefixOf(target, "*Mara smirks.* *She waits.*")).toBe("*Mara smirks.*");
  });

  it("swipes sharing a send_date: a continue finds the text it continues, never a text it does not", () => {
    const prefixes = new ContinuedPrefixes();
    prefixes.remember({ ...row(), swipe_id: 0 }, "*Mara smirks.*");
    prefixes.remember({ ...row(), swipe_id: 1 }, "*Mara shrugs.*");
    expect(prefixes.prefixOf({ ...row(), swipe_id: 0 }, "*Mara smirks.* *Again.*")).toBe("*Mara smirks.*");
    expect(prefixes.prefixOf({ ...row(), swipe_id: 0 }, "*Mara shrugs.* *Again.*")).toBe("*Mara shrugs.*");
    expect(prefixes.prefixOf({ ...row(), swipe_id: 0 }, "*Mara sighs.*")).toBeUndefined();
    expect(prefixes.prefixOf({ ...row(), send_date: "t9" }, "*Mara smirks.* *Again.*")).toBeUndefined();
  });

  it("the longest remembered text wins after a second continue", () => {
    const prefixes = new ContinuedPrefixes();
    prefixes.remember(row(), "*Mara smirks.*");
    prefixes.remember(row(), "*Mara smirks.* *She waits.*");
    expect(prefixes.prefixOf(row(), "*Mara smirks.* *She waits.* *Then goes.*")).toBe("*Mara smirks.* *She waits.*");
  });
});
