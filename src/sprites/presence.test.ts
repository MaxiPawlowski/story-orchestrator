import { recentSpeakers } from "./presence";

const chat = [
  { name: "Narrator", isUser: false, isSystem: false, reads: ["@", "Ellie"] },
  { name: "Player", isUser: true, isSystem: false, reads: [] },
  { name: "Note", isUser: false, isSystem: true, reads: [] },
  { name: "Belle", isUser: false, isSystem: false, reads: ["@"] },
];
const message = (id: number) => chat[id] as never;
const reads = (entry: { reads: string[] }) => entry.reads.map((who) => ({ who }));

test("recent speakers: names and read subjects of the last replies, narration read as the speaker, user and system rows skipped", () => {
  const cast = ["Belle", "Ellie", "Vallie"].map((name) => ({ name }));
  expect([...recentSpeakers(chat.length, message, reads as never, "@", cast)].sort()).toEqual(["Belle", "Ellie", "Narrator"]);
  expect([...recentSpeakers(chat.length, message, reads as never, "@", cast, new Set(), 1)]).toEqual(["Belle"]);
  expect(recentSpeakers(0, message, reads as never, "@", cast).size).toBe(0);
  expect(recentSpeakers(chat.length, message, reads as never, "@", [{ name: "Vallie" }]).size).toBe(0);
});
