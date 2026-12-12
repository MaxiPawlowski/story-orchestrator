import { applyEpistemicSignals } from "./epistemic";
import { heldSecrets, keptFrom } from "./heldSecrets";
import { settleHidingTargets } from "./hidingTargets";
import type { ParsedEpistemicSignal } from "./types";

const knows = (subject: string, content: string): ParsedEpistemicSignal => ({ tag: "knows", subject, content });
const hiding = (subject: string, hiddenFrom: string, content: string): ParsedEpistemicSignal => ({ tag: "hiding", subject, hiddenFrom, content });

const CAST = ["Wren", "Pell", "Oren Vale"];
const DEBT = "He owes money to smugglers and boatmen.";
const read = [
  knows("Oren Vale", "Wren owes money to smugglers and boatmen."),
  knows("Oren", "Wren owes money to smugglers and boatmen."),
  hiding("Wren", "everyone", DEBT),
  hiding("Wren", "Oren", "He did not want the debt hanging over them in the ruins."),
];

describe("plan 85 A1: a hiding row of a secret the same read marks as told", () => {
  it("names the cast left out instead of 'everyone', minus the subject and the read's knowers", () => {
    const settled = settleHidingTargets(read, read, CAST, false);
    expect(settled.find((signal) => signal.content === DEBT)?.hiddenFrom).toBe("Pell");
    expect(settled).toHaveLength(4);
  });

  it("keeps 'everyone' with the trial off when every cast member knows; drops it with the trial on", () => {
    const all = [...read, knows("Pell", "Wren owes money to the smugglers and boatmen.")];
    expect(settleHidingTargets(all, all, CAST, false).find((signal) => signal.content === DEBT)?.hiddenFrom).toBe("everyone");
    expect(settleHidingTargets(all, all, CAST, true).some((signal) => signal.content === DEBT)).toBe(false);
  });

  it("drops a fresh hiding row whose named target the same read says knows it (trial on only)", () => {
    const told = [knows("Oren", "Wren owes money to smugglers and boatmen."), hiding("Wren", "Oren Vale", DEBT)];
    expect(settleHidingTargets(told, told, CAST, true).filter((signal) => signal.tag === "hiding")).toEqual([]);
    expect(settleHidingTargets(told, told, CAST, false).filter((signal) => signal.tag === "hiding")).toHaveLength(1);
    const other = [knows("Pell", "Wren owes money to smugglers and boatmen."), hiding("Wren", "Oren Vale", DEBT)];
    expect(settleHidingTargets(other, other, CAST, true).filter((signal) => signal.tag === "hiding")).toHaveLength(1);
  });

  it("leaves a hiding row with no named audience or no restating knows line alone", () => {
    const rows = [hiding("Wren", "", DEBT), hiding("Wren", "everyone", "The map is forged.")];
    expect(settleHidingTargets(rows, rows, CAST, true)).toEqual([rows[0], { ...rows[1], hiddenFrom: "Pell, Oren Vale" }]);
  });

  it("privacy: the member left out is still kept from the secret, the knowers are not", () => {
    const settled = settleHidingTargets(read, read, CAST, true);
    const stored = applyEpistemicSignals([], settled, { boundary: 4, messageId: 15 }).entries;
    const secrets = heldSecrets(stored, CAST);
    const line = "Wren owes money to smugglers and boatmen at the harbour.";
    expect(keptFrom(line, secrets, ["Pell"])).toBe(true);
    expect(keptFrom(line, secrets, null)).toBe(true);
    expect(keptFrom(line, secrets, ["Oren Vale"])).toBe(false);
  });
});
