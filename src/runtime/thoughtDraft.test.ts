import { draftFromThought } from "./thoughtDraft";

const plan = [
  "*   The traveller asks the ferryman about the far bank, so the ferryman should answer and push the boat off.",
  "    *   Location: the river crossing at dusk.",
  "    *   Format: \"speech\", *narrative*.",
  "    *   Keep it short.",
];

describe("draftFromThought (playtest 2026-11-29 C29)", () => {
  it("takes the prose drafted after a Draft header at the end of the thought", () => {
    const thought = [
      ...plan,
      "    *Draft:*",
      "    The ferryman leans on his pole and studies the traveller for a long moment before he answers. \"The far bank is quiet tonight,\" he says.",
      "    He pushes off, and the boat slides into the dark water. \"Sit low and keep your hands inside.\"",
    ].join("\n");

    expect(draftFromThought(thought)).toBe(
      "The ferryman leans on his pole and studies the traveller for a long moment before he answers. \"The far bank is quiet tonight,\" he says.\n\nHe pushes off, and the boat slides into the dark water. \"Sit low and keep your hands inside.\"",
    );
  });

  it("takes a bulleted draft and removes the list markers", () => {
    const thought = [
      ...plan,
      "    *   *The ferryman leans on his pole, eyes narrowed against the last of the light on the water.*",
      "    *   \"Far bank?\" *He spits over the side.* \"Nobody goes there after dark, not for any coin.\"",
      "    *   \"Sit low,\" *he says, pushing off.* \"And keep your hands inside the boat.\"",
    ].join("\n");

    const draft = draftFromThought(thought);

    expect(draft?.split("\n\n")).toEqual([
      "*The ferryman leans on his pole, eyes narrowed against the last of the light on the water.*",
      "\"Far bank?\" *He spits over the side.* \"Nobody goes there after dark, not for any coin.\"",
      "\"Sit low,\" *he says, pushing off.* \"And keep your hands inside the boat.\"",
    ]);
  });

  it("keeps a narration line whose colon sits mid-sentence", () => {
    const thought = [...plan, "    *   The ferryman looks the traveller over and finally says: \"Two coins, and you row the last stretch yourself, because my arms are done for the day and the current is strong.\""].join("\n");
    expect(draftFromThought(thought)).toContain("finally says:");
  });

  it("finds nothing in a plan with no drafted reply", () => {
    expect(draftFromThought(plan.join("\n"))).toBeNull();
    expect(draftFromThought("")).toBeNull();
  });

  it("finds nothing when the thought ends in short check notes after the draft", () => {
    const thought = [
      ...plan,
      "    *   \"Far bank?\" *He spits over the side.* \"Nobody goes there after dark, not for any coin.\"",
      "    *Final check:*",
      "    *Tone fits.*",
      "    *Speech format kept.*",
    ].join("\n");
    expect(draftFromThought(thought)).toBeNull();
  });

  it("stops at scripted speaker labels and refuses a draft too short to be a reply", () => {
    const thought = [...plan, "    *   *Ferryman:* \"Far bank?\"", "    *   *Traveller:* \"Yes, tonight.\""].join("\n");
    expect(draftFromThought(thought)).toBeNull();
    expect(draftFromThought([...plan, "    *   \"Far bank?\" he asks."].join("\n"))).toBeNull();
  });

  it("needs speech or narration, not only long plan sentences", () => {
    const thought = [
      "*   The scene should move toward the crossing while the ferryman stays suspicious of the traveller's purse.",
      "    *   The traveller has not yet said why the far bank matters, which leaves room for the ferryman to ask.",
      "    *   Nobody else is present on the jetty, so only the ferryman can react in this reply.",
    ].join("\n");
    expect(draftFromThought(thought)).toBeNull();
  });
});
