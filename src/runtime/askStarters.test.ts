import { askStarters } from "./askStarters";
import type { PlayedProjection } from "./playerProjection";

const projection = (patch: Partial<PlayedProjection> = {}): PlayedProjection => ({
  title: "Harbour", intro: null, player: "Ash", visited: [], current: null, sections: [], cast: [], transcript: [], ...patch,
});

describe("64 F6: Ask starter chips", () => {
  it("offers nothing without a played story", () => {
    expect(askStarters(null)).toEqual([]);
    expect(askStarters(projection())).toEqual([]);
  });

  it("offers each chip only when the projection has something for it", () => {
    expect(askStarters(projection({ current: { name: "The Quay", text: null } })).map((chip) => chip.id)).toEqual(["where"]);
    expect(askStarters(projection({ transcript: [{ speaker: "Ash", text: "Hello." }] })).map((chip) => chip.id)).toEqual(["happened"]);
    expect(askStarters(projection({ sections: [{ id: "threads", label: "Open threads", lines: ["the missing boat"] }] })).map((chip) => chip.id)).toEqual(["open"]);
    expect(askStarters(projection({ sections: [{ id: "quests", label: "Quests", lines: ["Find the boat"] }] })).map((chip) => chip.id)).toEqual(["open"]);
    expect(askStarters(projection({ sections: [{ id: "recently", label: "Recently", lines: ["You met the keeper"] }] })).map((chip) => chip.id)).toEqual(["happened"]);
  });

  it("fills a fixed question that names nothing from the story, so a chip can never leak", () => {
    const chips = askStarters(projection({
      current: { name: "The Quay", text: "Find the keeper." }, transcript: [{ speaker: "Ash", text: "Hi" }],
      sections: [{ id: "threads", label: "Open threads", lines: ["the missing boat"] }],
    }));
    expect(chips.map((chip) => chip.id)).toEqual(["where", "happened", "open"]);
    expect(chips.map((chip) => chip.question).join(" ")).not.toMatch(/Quay|keeper|boat|Ash/);
    expect(chips.every((chip) => chip.label.length > 0 && chip.question.endsWith("?"))).toBe(true);
  });
});
