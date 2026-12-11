import { loadCast, SourceVerifyCache } from "./castLoad";
import { visualFixture } from "./visualFixtures";
import { log } from "@utils/log";

const member = { name: "Synthetic", avatar: "Synthetic.png", folder: "Synthetic", muted: false, profile: { labels: { neutral: { what: "calm" } } } };

describe("v3.0 86 H3: a stale prepared source is verified and warned once per revision", () => {
  const load = (cache: SourceVerifyCache, source = visualFixture()) => loadCast([member], {
    builders: {}, sources: { Synthetic: source }, keysFor: () => ["synthetic"],
    list: async (folder) => folder === "Synthetic" ? [{ label: "neutral", path: "/characters/Synthetic/neutral.png" }] : [],
    verifySource: cache.verify,
  });

  it("repeated stage reloads, concurrent or not, check the bytes once and warn once, and still report the review", async () => {
    const warn = jest.spyOn(log, "warn").mockImplementation(() => undefined);
    const check = jest.fn(async () => { throw new Error("Prepared artwork changed."); });
    const cache = new SourceVerifyCache(check);
    const runs = await Promise.all([load(cache), load(cache), load(cache)]);
    runs.push(await load(cache), await load(cache));
    expect(check).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.filter(([message]) => String(message).startsWith("prepared cast source is stale"))).toHaveLength(1);
    runs.forEach((run) => expect(run.gaps.map((gap) => gap.reason)).toEqual(["stale-source"]));
    warn.mockRestore();
  });

  it("changed files clear it, and a new revision of the source is checked again", async () => {
    const check = jest.fn(async () => { throw new Error("Prepared artwork changed."); });
    const cache = new SourceVerifyCache(check);
    await load(cache);
    const next = visualFixture();
    next.base = { ...next.base, sha256: "d".repeat(64) };
    await load(cache, next);
    expect(check).toHaveBeenCalledTimes(2);
    cache.clear();
    await load(cache);
    expect(check).toHaveBeenCalledTimes(3);
  });

  it("planted control: a fresh source is checked on every reload and never cached as stale", async () => {
    const check = jest.fn(async () => undefined);
    const cache = new SourceVerifyCache(check);
    await load(cache); await load(cache);
    expect(check).toHaveBeenCalledTimes(2);
  });
});
