import { createJudgeGate } from "./gate";
import { judgeLaneOf, JUDGE_PATH_USES, laneReserve } from "./lanes";

const flush = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe("judge gate lanes (v3.0 73 W-A)", () => {
  it("names the path uses and reserves one slot only when there are two or more", () => {
    expect([...JUDGE_PATH_USES].sort()).toEqual(["director", "lore", "pictureCue", "warden", "wardenLore"]);
    expect(judgeLaneOf("director")).toBe("path");
    expect(judgeLaneOf("memoryPairs")).toBe("background");
    expect(judgeLaneOf(undefined)).toBe("background");
    expect([laneReserve(1), laneReserve(2), laneReserve(4)]).toEqual([0, 1, 1]);
  });

  it("a background call never takes the last free slot; a path call does", async () => {
    const gate = createJudgeGate({ capacity: 2 });
    const background = await gate.acquire(undefined, "background");
    let second = false;
    void gate.acquire(undefined, "background").then(() => { second = true; });
    await flush();
    expect(second).toBe(false);
    const path = await gate.acquire(undefined, "path");
    expect(gate.inFlight()).toBe(2);
    path();
    await flush();
    expect(second).toBe(false);
    background();
    await flush();
    expect(second).toBe(true);
  });

  it("a waiting path call goes before background calls that queued earlier", async () => {
    const gate = createJudgeGate({ capacity: 2 });
    const held = [await gate.acquire(), await gate.acquire()];
    const order: string[] = [];
    const queued = [
      gate.acquire(undefined, "background").then((release) => { order.push("background"); return release; }),
      gate.acquire(undefined, "path").then((release) => { order.push("path"); return release; }),
    ];
    held[0]();
    await flush();
    expect(order).toEqual(["path"]);
    held[1]();
    await flush();
    expect(order).toEqual(["path"]);
    (await queued[1])();
    await flush();
    expect(order).toEqual(["path", "background"]);
    (await queued[0])();
    expect(gate.inFlight()).toBe(0);
  });

  it("control: with one slot nothing is reserved, so background still runs", async () => {
    const gate = createJudgeGate({ capacity: 1 });
    const background = await gate.acquire(undefined, "background");
    expect(gate.inFlight()).toBe(1);
    background();
    expect(gate.inFlight()).toBe(0);
  });
});
