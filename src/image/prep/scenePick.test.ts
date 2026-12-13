import { preparedSceneName } from "./scenePick";

const available = new Set(["forest__rain.png", "forest__night.png", "tavern__night.png"]);
const at = (backdrop: Record<string, unknown> | undefined, values: Record<string, string | number | boolean> = {}) =>
  ({ story: {}, checkpoint: { effects: backdrop ? { backdrop } : {} }, values }) as Parameters<typeof preparedSceneName>[0];

describe("prepared scene pick", () => {
  it("shows the prepared variant the beat's weather or time asks for, else the authored background", () => {
    expect(preparedSceneName(at({ weather: "rain" }), "forest.jpg", available)).toBe("forest__rain.png");
    expect(preparedSceneName(at({ time: "night", indoor: true, weather: "rain" }), "tavern.jpg", available)).toBe("tavern__night.png");
    expect(preparedSceneName(at({ weather: "snow" }), "forest.jpg", available)).toBe("forest.jpg");
    expect(preparedSceneName(at(undefined), "forest.jpg", available)).toBe("forest.jpg");
  });

  it("reads story time from the blackboard when the beat says nothing", () => {
    expect(preparedSceneName(at(undefined, { time_of_day: "night", is_night: true }), "forest.jpg", available)).toBe("forest__night.png");
  });

  it("leaves the name alone when the install lists no backgrounds", () => {
    expect(preparedSceneName(at({ weather: "rain" }), "forest.jpg", new Set())).toBe("forest.jpg");
  });
});
