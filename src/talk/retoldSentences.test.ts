import { trimRetoldSentences } from "./retoldSentences";

const ROUND = ["\"Down!\" *Bram looses the arrow. The arrow strikes the eel's glowing eye and black blood erupts from the wound across the pier boards.*"];
const NEW = "*The tide turns and pulls the dead weed back under the pier.*";

describe("narrator retold-sentence trim (plan 74 K)", () => {
  it("drops a narrator sentence that retells a member's told outcome", () => {
    const out = trimRetoldSentences(`*Black blood erupts from the wound in the eel's glowing eye and spatters the pier boards.*\n${NEW}`, ROUND);
    expect(out?.text).toBe(NEW);
    expect(out?.sentences).toBe(1);
  });

  it("keeps a new event that only shares a few words with the round", () => {
    expect(trimRetoldSentences(`*Three more eels surface beside the pier, glowing eyes fixed on the lamp.*\n${NEW}`, ROUND)).toBeNull();
  });

  it("keeps a sentence sharing words but no outcome verb", () => {
    expect(trimRetoldSentences(`*The pier boards glow where the black blood of the eel lies in the wound of the wood.*\n${NEW}`, ROUND)).toBeNull();
  });

  it("does nothing without member replies, on quote lines, or when the cut would empty the reply", () => {
    expect(trimRetoldSentences(NEW, [])).toBeNull();
    expect(trimRetoldSentences(`"Black blood erupts from the wound in the eel's glowing eye," she says.\n${NEW}`, ROUND)).toBeNull();
    expect(trimRetoldSentences("*Black blood erupts from the wound in the eel's glowing eye across the boards.*", ROUND)).toBeNull();
  });
});
