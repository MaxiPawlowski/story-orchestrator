import { cardPlace, cardRoom } from "./hudCardPlace";

const HUD = { top: 760, left: 0, width: 390 };

describe("hud card place", () => {
  it("stays in the chat column outside VN mode", () => {
    expect(cardPlace(HUD, 50, 50, false)).toEqual({ stage: false, room: 702, left: 0, top: 756, width: 390 });
  });

  it("measures from the top bar when VN mode leaves the chat in the lower 40 vh (75 E12)", () => {
    const place = cardPlace(HUD, 506, 50, true);
    expect(place.stage).toBe(true);
    expect(place.room).toBe(702);
    expect(place.top).toBe(756);
  });

  it("keeps the column when no top bar is measured", () => {
    expect(cardPlace(HUD, 506, null, true)).toMatchObject({ stage: false, room: 246 });
  });

  it("keeps the column when the bar is not above the chat", () => {
    expect(cardPlace(HUD, 50, 60, true).stage).toBe(false);
  });

  it("never offers less than the floor", () => {
    expect(cardRoom(100, 90)).toBe(120);
    expect(cardPlace({ top: 2, left: -3.4, width: 300.6 }, 0, null, false)).toMatchObject({ left: 0, top: 0, width: 301 });
  });
});
