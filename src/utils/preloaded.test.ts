import { preloaded } from "./preloaded";

describe("playtest 75 E13: a preloaded part renders without a suspense round once loaded", () => {
  it("reads null until loaded, then the loaded value, and tells subscribers once", async () => {
    const loader = jest.fn(async () => "part");
    const part = preloaded(loader);
    const heard = jest.fn();
    const stop = part.subscribe(heard);
    expect(part.read()).toBeNull();
    const [first, second] = await Promise.all([part.load(), part.load()]);
    expect([first, second]).toEqual(["part", "part"]);
    expect(part.read()).toBe("part");
    expect(loader).toHaveBeenCalledTimes(1);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    await part.load();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("answers null on a failed load and tries again on the next load", async () => {
    const loader = jest.fn().mockRejectedValueOnce(new Error("chunk")).mockResolvedValueOnce("part");
    const part = preloaded(loader as () => Promise<string>);
    await expect(part.load()).resolves.toBeNull();
    expect(part.read()).toBeNull();
    await expect(part.load()).resolves.toBe("part");
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
