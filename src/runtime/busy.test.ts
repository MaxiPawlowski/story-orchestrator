import { BusyWork, NOTICE_MS } from "./busy";
import { busyText } from "./pipeline";

describe("busy work lifecycle", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  it("keeps concurrent jobs independent, scopes them to their chat, and stops ticking after the last settles", () => {
    const work = new BusyWork();
    const notify = jest.fn();
    work.subscribe(notify);
    const first = work.begin("setup", "a", 120);
    const second = work.begin("model", "b");
    first.progress(120);
    expect(busyText(work.view("a"))).toBe("Setting up the story… 120 of 120 cast");
    expect(busyText(work.view("b"))).toBeNull();
    jest.advanceTimersByTime(11000);
    expect(busyText(work.view("b"))).toBe("Updating the story · 11s");
    first.end();
    expect(work.view("a")).toEqual([]);
    expect(work.view("b")).toHaveLength(1);
    second.end();
    const settled = notify.mock.calls.length;
    jest.advanceTimersByTime(2000);
    expect(notify).toHaveBeenCalledTimes(settled);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("says when a picture waits on the image server, and leaves one notice that expires", () => {
    const work = new BusyWork();
    const image = work.begin("image", "a");
    expect(busyText(work.view("a"))).toBe("Drawing the scene…");
    image.waiting(true);
    expect(busyText(work.view("a"))).toBe("Waiting for the image server…");
    image.waiting(false);
    expect(busyText(work.view("a"))).toBe("Drawing the scene…");
    image.end("Pictures are unavailable: the image server is not running.");
    expect(work.view("a").map((job) => job.kind)).toEqual(["notice"]);
    expect(busyText(work.view("a"))).toBe("Pictures are unavailable: the image server is not running.");
    const model = work.begin("model", "a");
    jest.advanceTimersByTime(11000);
    expect(busyText(work.view("a"))).toBe("Pictures are unavailable: the image server is not running.");
    model.end();
    jest.advanceTimersByTime(NOTICE_MS);
    expect(work.view("a")).toEqual([]);
    expect(busyText(work.view("a"))).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("drops the old notice when the next picture starts", () => {
    const work = new BusyWork();
    work.begin("image", "a").end("Pictures are unavailable: the image server is not running.");
    const next = work.begin("image", "a");
    expect(work.view("a").map((job) => job.kind)).toEqual(["image"]);
    next.end();
    expect(work.view("a")).toEqual([]);
  });
});
