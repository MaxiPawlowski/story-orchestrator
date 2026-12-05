import { detectConflicts } from "./conflicts";
import { provenance } from "./provenance";
import type { LedgerEntry, MemoryEntry } from "./types";

const fact = (text: string, entities: string[], id = "f1"): MemoryEntry => ({
  id, tier: "facts", text, type: "fact", importance: 2, expiration: "permanent", entities, confidence: 1, activationTriggers: [],
  evidence: text, createdAt: 4, messageId: 4, recallCount: 0,
  provenance: provenance({ source: "extractor", messageId: 4, boundary: 4, pass: "shared-read" }),
});

const row = (entity: string, field: string, value: string): LedgerEntry =>
  ({ id: `l-${entity}`, entity, entityType: "character", field, value, createdAt: 6, messageId: 6 }) as LedgerEntry;

const QUOTE = fact("Hollis says Pell's condition is grave and the fever is deep.", ["Hollis", "Pell"]);

describe("playtest 75 A: a fact is about a ledger row's entity, not about whatever entities the fact itself names", () => {
  it("a fact naming two people is not queued against a third person's row on the same field", () => {
    expect(detectConflicts([QUOTE], [row("Wren", "condition", "bruised")], {})).toEqual([]);
  });

  it("control: the same fact is still queued against the row of a person it names", () => {
    expect(detectConflicts([QUOTE], [row("Pell", "condition", "healthy")], {}).map((pair) => pair.key)).toEqual(["fact:f1:pell|condition"]);
  });
});
