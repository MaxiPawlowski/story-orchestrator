import { partyNames, type VoiceParty } from "./crossVoice";
import { trimWorldSentences } from "./worldSentences";

const self = partyNames("Bram Holt");
const others: VoiceParty[] = [
  { id: "mara", names: partyNames("Mara") },
  { id: "narrator", names: partyNames("Dock Narrator") },
  { id: "player", names: partyNames("Max"), player: true },
];
const OWN = "*Bram plants his feet on the wet planks and draws the bowstring back to his cheek.*";

const trim = (text: string) => trimWorldSentences(text, self, others);

describe("member world-authoring trim (plan 74 K)", () => {
  it("drops an outcome sentence led by a thing, with an It sentence that goes on with it", () => {
    const out = trim(`${OWN}\n*The arrow strikes the eel's eye with a wet crack. It thrashes once and goes still.*`);
    expect(out?.text).toBe(OWN);
    expect(out?.sentences).toBe(2);
  });

  it("drops an arrival and a transformation told by a member", () => {
    const out = trim(`${OWN}\n*Two more shapes emerge from the fog behind the crates.*\n*Where the eel fell, a bed of blue moss blooms over the boards.*`);
    expect(out?.text).toBe(OWN);
  });

  it("drops an outcome led by the member's own weapon, but keeps a swing", () => {
    const swing = "*Bram's hook whistles through the air toward the eel's neck.*";
    const out = trim(`${OWN}\n${swing}\n*Bram's hook bites deep into the scales.*`);
    expect(out?.text).toBe(`${OWN}\n${swing}`);
  });

  it("cuts only a leading arrival clause before the member's own action", () => {
    const out = trim(`${OWN}\n*The moment a grey fin rounds the pier, Bram lets the arrow go. He reaches for the next one.*`);
    expect(out?.text).toBe(`${OWN}\n*Bram lets the arrow go. He reaches for the next one.*`);
    expect(out?.clauses).toBe(1);
  });

  it("cuts only a trailing world clause after the member's own action", () => {
    const out = trim(`${OWN}\n*He holds the bow steady even as the eel begins to dissolve into foam.*`);
    expect(out?.text).toBe(`${OWN}\n*He holds the bow steady.*`);
  });

  it("keeps a trailing clause with a comma, the member's own action and perception", () => {
    const kept = [
      OWN,
      "*He turns as the tide surges over the steps, bow swinging in a wide arc.*",
      "*The hum makes his teeth ache.*",
      "*Mara's knife flashes in the lamplight.*",
      "*The arrow strikes the post, and Bram is already moving.*",
      "*Bram's grip tightens on the rail.*",
    ].join("\n");
    expect(trim(kept)).toBeNull();
  });

  it("never touches a line with quoted words", () => {
    expect(trim(`${OWN}\n"Down!" *The arrow strikes the eel's eye.*`)).toBeNull();
  });

  it("keeps a reply the cut would leave nearly empty", () => {
    expect(trim("*The arrow strikes the eel's eye and it collapses onto the planks.*")).toBeNull();
  });

  it("keeps CRLF input working and balances asterisks", () => {
    const out = trim(`${OWN}\r\n*The eel staggers back toward the water.*`);
    expect(out?.text).toBe(OWN);
  });
});
