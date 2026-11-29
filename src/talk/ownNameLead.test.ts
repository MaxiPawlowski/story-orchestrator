import { moveOwnNameIntoAction } from "./ownNameLead";

describe("own name before the action", () => {
  it("moves the speaker's own name inside the opening action", () => {
    expect(moveOwnNameIntoAction("Mara *closes the ledger slowly.* \"We leave at dawn.\"", "Mara"))
      .toBe("*Mara closes the ledger slowly.* \"We leave at dawn.\"");
    expect(moveOwnNameIntoAction("Bram Holt  *nods.*", "Bram Holt")).toBe("*Bram Holt nods.*");
    expect(moveOwnNameIntoAction("Mara\t*nods.*", " Mara ")).toBe("*Mara nods.*");
  });

  it("leaves every other shape alone", () => {
    for (const text of [
      "*Mara closes the ledger.*",
      " Mara *nods.*",
      "mara *nods.*",
      "Marabel *nods.*",
      "Mara: *nods.*",
      "Mara nods. *She waits.*",
      "Mara **nods.**",
      "Mara * nods.*",
      "Mara",
      "\"Mara *is* here,\" she says.",
      "Bram *nods.*",
    ]) expect(moveOwnNameIntoAction(text, "Mara")).toBeNull();
  });

  it("matches the name literally, never as a pattern", () => {
    expect(moveOwnNameIntoAction("Dr. K *waves.*", "Dr. K")).toBe("*Dr. K waves.*");
    expect(moveOwnNameIntoAction("DrX K *waves.*", "Dr. K")).toBeNull();
    expect(moveOwnNameIntoAction("Mara *nods.*", "")).toBeNull();
  });

  it("touches only the very start of the reply", () => {
    const text = "Mara *nods.* Later, Mara *waves.*";
    expect(moveOwnNameIntoAction(text, "Mara")).toBe("*Mara nods.* Later, Mara *waves.*");
  });
});
