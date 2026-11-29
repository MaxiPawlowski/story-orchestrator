import { IMAGE_TIMED_OUT, IMAGE_UNAVAILABLE, ImageUnavailable, imageServerWait } from "./serverWait";

const never = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));

describe("image server wait", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("gives up at the deadline with the honest line", async () => {
    const waiting = imageServerWait(new AbortController().signal, 1000, never);
    jest.advanceTimersByTime(1000);
    await expect(waiting).rejects.toEqual(expect.objectContaining({ name: "ImageUnavailable", message: IMAGE_TIMED_OUT }));
  });

  it("names an unreachable server as not running, and keeps the detail", async () => {
    const error = await imageServerWait(new AbortController().signal, 1000, async () => { throw new Error("fetch failed"); }, true).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ImageUnavailable);
    expect((error as ImageUnavailable).message).toBe(IMAGE_UNAVAILABLE);
    expect((error as ImageUnavailable).detail).toBe("fetch failed");
    expect(jest.getTimerCount()).toBe(0);
  });

  it("passes other failures and a caller cancel through unchanged", async () => {
    await expect(imageServerWait(new AbortController().signal, 1000, async () => { throw new Error("Image admission refused"); })).rejects.toThrow("Image admission refused");
    const cancel = new AbortController();
    const waiting = imageServerWait(cancel.signal, 1000, never, true);
    cancel.abort();
    await expect(waiting).rejects.toThrow("aborted");
  });

  it("returns the answer when the server answers in time", async () => {
    await expect(imageServerWait(new AbortController().signal, 1000, async () => "ready")).resolves.toBe("ready");
  });
});
