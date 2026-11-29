import { crowdFocusWidth, stageBand } from "./stageBand";

const panel = (left: number, right: number) => ({ left, right, width: right - left, height: 900 });

describe("stage band between the side panels", () => {
  it("keeps the whole width when no panel is open", () => {
    expect(stageBand(3840, [])).toEqual({ left: 0, right: 0 });
    expect(stageBand(3840, [{ left: 0, right: 0, width: 0, height: 0 }])).toEqual({ left: 0, right: 0 });
  });

  it("stops at an open right panel and an open left panel", () => {
    expect(stageBand(3840, [panel(2900, 3840)])).toEqual({ left: 0, right: 940 });
    expect(stageBand(3840, [panel(0, 900), panel(2900, 3840)])).toEqual({ left: 900, right: 940 });
  });

  it("ignores a panel off screen and falls back to the whole width when the panels leave too little", () => {
    expect(stageBand(1920, [panel(1920, 2400)])).toEqual({ left: 0, right: 0 });
    expect(stageBand(800, [panel(0, 380), panel(420, 800)])).toEqual({ left: 0, right: 0 });
  });

  it("widens the one in focus only on a crowded stage", () => {
    expect(crowdFocusWidth(30, 3)).toBe(30);
    expect(crowdFocusWidth(18.4, 5)).toBeCloseTo(24.84);
    expect(crowdFocusWidth(30, 4)).toBe(34);
  });
});
