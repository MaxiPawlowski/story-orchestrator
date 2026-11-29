import type { HostLoreBindings } from "@services/STAPI";
import { readRequirements, type RequirementsView } from "./requirementsRead";
import { castHistory, expectedCastMutes } from "./castEffect";

const lore = (overrides: Partial<HostLoreBindings> = {}): HostLoreBindings => ({ global: [], chat: null, persona: null, characters: [], ...overrides });
const view = (overrides: Partial<HostLoreBindings> = {}, persona = "Mira", members: string[] = []): RequirementsView => ({ persona, members, lore: lore(overrides) });
const scan = { scan: true, mirrorBook: null };
const file = (mirrorBook: string | null = null) => ({ scan: false, mirrorBook });
const needs = { lorebooks: ["Sun Ruins"] };

describe("L2: a story's lore requirement reads the books ST will scan", () => {
  it("a globally selected book is present, as before", () => {
    const state = readRequirements(needs, view({ global: ["sun ruins"] }), scan);
    expect(state).toMatchObject({ ready: true, missingLorebooks: [], satisfiedBy: { "Sun Ruins": "global" } });
  });

  it("a book bound to the chat slot is present in scan mode", () => {
    const state = readRequirements(needs, view({ chat: "Sun Ruins" }), scan);
    expect(state).toMatchObject({ ready: true, satisfiedBy: { "Sun Ruins": "chat" }, slotConflict: null });
  });

  it("the persona's book is present", () => {
    expect(readRequirements(needs, view({ persona: "Sun Ruins" }), scan)).toMatchObject({ ready: true, satisfiedBy: { "Sun Ruins": "persona" } });
  });

  it("global wins over the chat slot, the order ST skips duplicates in", () => {
    expect(readRequirements(needs, view({ global: ["Sun Ruins"], chat: "Sun Ruins" }), scan).satisfiedBy).toEqual({ "Sun Ruins": "global" });
  });

  it("D2: a book bound to every enabled member is present", () => {
    const state = readRequirements(needs, view({ characters: [{ name: "Arin", books: ["Sun Ruins"] }, { name: "Luke", books: ["Other", "sun ruins"] }] }), scan);
    expect(state).toMatchObject({ ready: true, satisfiedBy: { "Sun Ruins": "character" }, characterGaps: {} });
  });

  it("D2: a book bound to one of two members reads missing and names the member without it", () => {
    const state = readRequirements(needs, view({ characters: [{ name: "Arin", books: ["Sun Ruins"] }, { name: "Luke", books: [] }] }), scan);
    expect(state).toMatchObject({ ready: false, missingLorebooks: ["Sun Ruins"], satisfiedBy: {}, characterGaps: { "Sun Ruins": ["Luke"] } });
  });

  it("D2: a chat with no draftable character satisfies nothing through character lore", () => {
    expect(readRequirements(needs, view(), scan)).toMatchObject({ ready: false, missingLorebooks: ["Sun Ruins"], characterGaps: {} });
  });

  it("file mode: the chat slot counts when it is not this chat's mirror, and the conflict is named", () => {
    const state = readRequirements(needs, view({ chat: "Sun Ruins" }), file("SO - Mirror - c1"));
    expect(state).toMatchObject({ ready: true, satisfiedBy: { "Sun Ruins": "chat" }, slotConflict: { book: "Sun Ruins", kind: "story-book" } });
  });

  it("file mode: a slot holding this chat's mirror is no conflict and satisfies nothing else", () => {
    const state = readRequirements(needs, view({ chat: "SO - Mirror - c1" }), file("so - mirror - C1"));
    expect(state).toMatchObject({ ready: false, missingLorebooks: ["Sun Ruins"], slotConflict: null });
  });

  it("file mode: a user book in the slot is named as a conflict even with no requirement", () => {
    expect(readRequirements(undefined, view({ chat: "My Notes" }), file()).slotConflict).toEqual({ book: "My Notes", kind: "user-book" });
  });

  it("scan mode: a user book in the slot is no conflict (the mirror no longer needs the slot)", () => {
    expect(readRequirements(undefined, view({ chat: "My Notes" }), scan).slotConflict).toBeNull();
  });

  it("personas and members are read as before", () => {
    const state = readRequirements({ personas: ["Mira"], members: ["Arin", "Luke"] }, view({}, "mira", ["Arin"]), scan);
    expect(state).toMatchObject({ ready: false, missingPersonas: [], missingMembers: ["Luke"] });
  });
});

describe("CR-U: a muted required member is named, not counted present", () => {
  const cast = { members: ["Arin", "Belle"] };
  it("a member muted in the group is listed as muted, and ready stays true so a story cast effect can still unmute them", () => {
    const state = readRequirements(cast, { ...view({}, "Mira", ["arin", "belle"]), muted: ["belle"] }, scan);
    expect(state).toMatchObject({ ready: true, missingMembers: [], mutedMembers: ["Belle"] });
  });
  it("a member this story's own cast effect muted is not a repair", () => {
    const state = readRequirements(cast, { ...view({}, "Mira", ["arin", "belle"]), muted: ["belle"], storyMuted: ["belle"] }, scan);
    expect(state.mutedMembers).toEqual([]);
  });
  it("a missing member is missing, never muted", () => {
    const state = readRequirements(cast, { ...view({}, "Mira", ["arin"]), muted: ["belle"] }, scan);
    expect(state).toMatchObject({ missingMembers: ["Belle"], mutedMembers: [] });
  });
  it("an authored scene mute is intentional even when the group was already muted and no cast write was recorded", () => {
    const roster = [{ id: "guest", name: "Belle" }];
    const storyMuted = expectedCastMutes(roster, { disable: ["guest"] }, []);
    const state = readRequirements(cast, { ...view({}, "Mira", ["arin", "belle"]), muted: ["belle"], storyMuted }, scan);
    expect(state).toMatchObject({ ready: true, mutedMembers: [] });
  });
  it("a current scene enable overrides a tracked mute, so a genuinely unavailable speaker still needs repair", () => {
    const storyMuted = expectedCastMutes([{ id: "guest", name: "Belle" }], { enable: ["guest"] }, ["belle"]);
    expect(readRequirements(cast, { ...view({}, "Mira", ["arin", "belle"]), muted: ["belle"], storyMuted }, scan).mutedMembers).toEqual(["Belle"]);
  });
  it("enable wins over disable like the cast writer, and unrelated tracked mutes remain intentional", () => {
    expect(expectedCastMutes([{ id: "guest", name: "Belle" }], { disable: ["guest"], enable: ["BELLE"] }, ["belle", "Arin"])).toEqual(["Arin"]);
  });
});

describe("playtest 2026-11-29 C30: a mute an earlier checkpoint of this run authored stays intentional", () => {
  const roster = [{ id: "guest", name: "Belle" }, { id: "host", name: "Arin" }];
  const cast = { members: ["Arin", "Belle"] };
  const story = {
    checkpointById: {
      hall: { effects: { cast_changes: { enable: ["host"], disable: ["guest"] } } },
      road: { effects: {} },
      camp: { effects: { cast_changes: { enable: ["guest"] } } },
    },
  } as unknown as Parameters<typeof castHistory>[0];

  it("reads the cast changes of every checkpoint entered before the active one, in order", () => {
    expect(castHistory(story, ["hall", "road"])).toEqual([{ enable: ["host"], disable: ["guest"] }]);
    expect(castHistory(story, ["hall", "road", "camp"])).toEqual([{ enable: ["host"], disable: ["guest"] }]);
    expect(castHistory(story, ["road"])).toEqual([]);
    expect(castHistory(story, [])).toEqual([]);
  });

  it("a member the group already had muted when the first checkpoint muted them is not a repair after the story moves on", () => {
    const storyMuted = expectedCastMutes(roster, undefined, [], castHistory(story, ["hall", "road"]));
    expect(readRequirements(cast, { ...view({}, "Mira", ["arin", "belle"]), muted: ["belle"], storyMuted }, scan).mutedMembers).toEqual([]);
  });

  it("control: without the history the same mute reads as someone else's (the playtest banner)", () => {
    const storyMuted = expectedCastMutes(roster, undefined, []);
    expect(readRequirements(cast, { ...view({}, "Mira", ["arin", "belle"]), muted: ["belle"], storyMuted }, scan).mutedMembers).toEqual(["Belle"]);
  });

  it("a later checkpoint or the active one that brings the member back makes a lingering mute a repair again", () => {
    const later = expectedCastMutes(roster, undefined, [], castHistory(story, ["hall", "camp", "road"]));
    expect(readRequirements(cast, { ...view({}, "Mira", ["arin", "belle"]), muted: ["belle"], storyMuted: later }, scan).mutedMembers).toEqual(["Belle"]);
    const active = expectedCastMutes(roster, { enable: ["guest"] }, [], castHistory(story, ["hall", "road"]));
    expect(active).toEqual([]);
  });

  it("a mute this chat wrote itself still counts after a history enable", () => {
    expect(expectedCastMutes(roster, undefined, ["Belle"], [{ enable: ["guest"] }])).toEqual(["Belle"]);
  });
});
