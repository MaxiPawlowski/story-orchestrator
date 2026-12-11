import { DraftedBeat, type DraftedId } from "./draftedBeat";

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const setup = () => {
  const gates = new Map<string, ReturnType<typeof deferred>>();
  const prepared = (gate: ReturnType<typeof deferred>) => gate.promise.then(() => true);
  const applied: DraftedId[] = [];
  const asked: DraftedId[] = [];
  const beat = new DraftedBeat({
    prepare: (id) => { asked.push(id); const gate = deferred(); gates.set(JSON.stringify(id), gate); return prepared(gate); },
    apply: (id) => { applied.push(id); },
  });
  return { beat, gates, applied, asked };
};

describe("DraftedBeat", () => {
  it("a draft applies what is ready and asks for no beat before speaker direction decides", () => {
    const { beat, applied, asked } = setup();
    beat.drafted(3, true);
    expect(applied).toEqual([3]);
    expect(asked).toEqual([]);
    expect(beat.hasPending()).toBe(false);
  });

  it("a member speaker direction lets through gets the beat: the wait holds until it is built, then applies again", async () => {
    const { beat, gates, applied, asked } = setup();
    beat.drafted(3, true);
    let settled = false;
    const settle = beat.decided(true).then(() => { settled = true; });
    expect(asked).toEqual([3]);
    await flush();
    expect(settled).toBe(false);
    gates.get("3")!.resolve();
    await settle;
    expect(applied).toEqual([3, 3]);
    expect(beat.hasPending()).toBe(false);
  });

  it("a member speaker direction stops gets no beat call and no wait", async () => {
    const { beat, applied, asked } = setup();
    beat.drafted(3, true);
    await beat.decided(false);
    expect(asked).toEqual([]);
    expect(applied).toEqual([3]);
    beat.drafted(5, true);
    const speaking = beat.decided(true);
    expect(asked).toEqual([5]);
    void speaking;
  });

  it("a quiet draft asks for nothing even when it speaks", async () => {
    const { beat, asked } = setup();
    beat.drafted(4, false);
    await beat.decided(true);
    expect(asked).toEqual([]);
  });

  it("decides once per draft: a second decision asks for nothing", async () => {
    const { beat, gates, asked } = setup();
    beat.drafted(3, true);
    const first = beat.decided(true);
    gates.get("3")!.resolve();
    await first;
    await beat.decided(true);
    expect(asked).toEqual([3]);
  });

  it("does not apply a beat for a member who is no longer drafted", async () => {
    const { beat, gates, applied } = setup();
    beat.drafted(3, true);
    const first = beat.decided(true);
    beat.drafted(5, false);
    gates.get("3")!.resolve();
    await first;
    expect(applied).toEqual([3, 5]);
  });

  it("applies once when no beat was prepared", async () => {
    const applied: DraftedId[] = [];
    const beat = new DraftedBeat({ prepare: () => Promise.resolve(false), apply: (id) => { applied.push(id); } });
    beat.drafted(4, true);
    await beat.decided(true);
    expect(applied).toEqual([4]);
  });

  it("a failed beat still settles", async () => {
    const applied: DraftedId[] = [];
    const beat = new DraftedBeat({ prepare: () => Promise.reject(new Error("model down")), apply: (id) => { applied.push(id); } });
    beat.drafted([2], true);
    await beat.decided(true);
    expect(applied).toEqual([[2]]);
  });
});
