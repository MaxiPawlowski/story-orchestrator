import { partyNames, type VoiceParty } from "./crossVoice";
import { trimActedSentences } from "./actedSentences";

const cast: VoiceParty[] = [
  { id: "bram", names: partyNames("Bram Holt") },
  { id: "mara", names: partyNames("Mara") },
  { id: "max", names: partyNames("Max"), player: true },
];
const self = partyNames("Dock Narrator");
const world = "*Rain drums on the harbour roofs and the lamps along the pier gutter in the wind off the water.*";
const later = "*Far out past the breakwater a single bell clangs as a fishing boat turns for home.*";
const trim = (text: string, others: readonly VoiceParty[] = cast) => trimActedSentences(text, self, others);

describe("acted-sentence trim (plan 74 C-narrator)", () => {
  it("drops a member's action and the pronoun sentence that continues it, keeping the world sentences of the same line", () => {
    const line = "*Bram nods once and steps onto the road. He checks the straps of his pack. The gulls wheel low over the fish market.*";
    const result = trim(`${world}\n${line}\n${later}`);
    expect(result?.text).toBe(`${world}\n*The gulls wheel low over the fish market.*\n${later}`);
    expect(result).toEqual(expect.objectContaining({ parties: ["bram"], sentences: 2 }));
  });

  it("drops a whole line made only of a member's gestures and closes the gap between paragraphs", () => {
    const line = "*Mara stirs on her bedroll, pushing herself up with a groan. She rubs her eyes.*";
    expect(trim(`${world}\n\n${line}\n\n${later}`)?.text).toBe(`${world}\n\n${later}`);
  });

  it("reads a possessive body part or a setting phrase before the name as the member acting", () => {
    expect(trim(`${world}\n*Bram's head tilts at the sound, and his shoulders tighten.*\n${later}`)?.text).toBe(`${world}\n${later}`);
    expect(trim(`${world}\n*Behind the counter, Bram draws a fresh ledger.*\n${later}`)?.text).toBe(`${world}\n${later}`);
  });

  it("keeps sentences that only mention a member as an object, a possession or inside a clause", () => {
    const kept = [
      "*A stray dog trots up to Bram and sniffs at his boots.*",
      "*The guard glances from Mara to the gate.*",
      "*Rain soaks Bram's cloak while the tide turns.*",
      "*Bram's map shows a ford two miles upstream.*",
      "*When Mara laughs, the gulls scatter from the roof.*",
    ];
    for (const line of kept) expect(trim(`${world}\n${line}\n${later}`)).toBeNull();
  });

  it("keeps a member placed in the scene without an act, as the narrator's direction allows", () => {
    for (const line of ["*Bram stands by the door.*", "*Bram and Mara walk a few paces behind.*", "Mara is nowhere in sight."]) {
      expect(trim(`${world}\n${line}\n${later}`)).toBeNull();
    }
    expect(trim(`${world}\n*Bram stands by the door, arms folded and jaw set.*\n${later}`)?.text).toBe(`${world}\n${later}`);
  });

  it("keeps a pronoun sentence that follows a kept sentence, and acts of the player, strangers and the speaker", () => {
    expect(trim(`${world}\n*A stranger in a grey coat shoulders through the door. She shakes the rain from her hood.*\n${later}`)).toBeNull();
    expect(trim(`${world}\n*Max draws his sword and steps forward.*\n${later}`)).toBeNull();
    expect(trim(`${world}\n*Dock Narrator watches the tide.*\n${later}`)).toBeNull();
  });

  it("leaves lines with quotes to the said-line trim and never cuts the lead-in of words a member still holds", () => {
    expect(trim(`${world}\n"Hold the line," Bram says, and he grips the rail.\n${later}`)).toBeNull();
    expect(trim(`*Bram lays the notice flat on the counter.*\n"The fee is double," *he says.*\n${later}`)).toBeNull();
  });

  it("trims only members passed in, and keeps a reply that would be left nearly empty", () => {
    const line = "*Bram nods and shoulders his pack.*";
    expect(trim(`${world}\n${line}`, cast.filter((party) => party.id !== "bram"))).toBeNull();
    expect(trim(`${line}\n*The gulls cry.*`)).toBeNull();
    expect(trim(`${world}\r\n${line}\r\n${later}`)?.text).toBe(`${world}\n${later}`);
  });
});
