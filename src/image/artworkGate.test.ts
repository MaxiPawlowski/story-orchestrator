import { pictureSources, pictureTurn, staleArtworkFor } from "./artworkGate";
import { VisualFreshness } from "../sprites/visualFreshness";
import { visualFixture } from "../sprites/visualFixtures";
import { forgetStaleArtwork, publishStaleArtwork, staleArtwork } from "@runtime/artworkHealth";
import type { RosterMember } from "@engine/index";

const arin = { ...visualFixture(), character: "arin" };
const belle = { ...visualFixture(), character: "belle", card: { path: "/characters/Belle.png", sha256: "e".repeat(64) } };
const sources = { arin, belle };
const roster = [{ id: "arin", name: "Arin" }, { id: "belle", name: "Belle" }, { id: "narrator", name: "Narrator", role: "narrator" }] as unknown as RosterMember[];
const cast = [{ name: "Arin", folder: "arin" }, { name: "Belle", folder: "belle" }, { name: "Narrator", folder: "narrator" }];
const live = new AbortController().signal;

beforeEach(() => { publishStaleArtwork([arin, belle], []); });

describe("v3.0 71 C45: prepared artwork is checked before a picture is planned", () => {
  it("picks the accepted sources of the story's installed, non-narrator cast", () => {
    expect(pictureSources(roster, cast, sources).map((source) => source.character)).toEqual(["arin", "belle"]);
    expect(pictureSources(roster, cast.slice(1), sources).map((source) => source.character)).toEqual(["belle"]);
    expect(pictureTurn("c1", [{ is_user: true }, {}, { is_user: true }, {}])).toBe("c1:2");
  });

  it("fetches each source revision at most once per turn, remembers stale, and checks again next turn", async () => {
    const fresh = jest.fn(async (source: typeof arin) => source.character !== "belle");
    const freshness = new VisualFreshness(fresh);
    const input = { roster, route: "auto" as const, turn: "c1:1", signal: live, cast, sources, freshness };
    expect(await staleArtworkFor(input)).toEqual({ stale: ["belle"], changed: true });
    expect(await staleArtworkFor(input)).toEqual({ stale: ["belle"], changed: false });
    expect(fresh).toHaveBeenCalledTimes(2);
    expect(staleArtwork()).toEqual(["belle"]);
    await staleArtworkFor({ ...input, turn: "c1:2" });
    expect(fresh).toHaveBeenCalledTimes(4);
  });

  it("an accepted review clears the row, a new revision is fetched again, and a fetch error counts as stale", async () => {
    const freshness = new VisualFreshness(async (source) => { if (source.character === "arin") throw new Error("404"); return true; });
    expect((await staleArtworkFor({ roster, route: "qwen", turn: "t", signal: live, cast, sources, freshness })).stale).toEqual(["arin"]);
    expect(staleArtwork()).toEqual(["arin"]);
    forgetStaleArtwork("arin");
    expect(staleArtwork()).toEqual([]);
    const fresh = jest.fn(async () => true);
    const again = new VisualFreshness(fresh);
    await staleArtworkFor({ roster, route: "auto", turn: "t", signal: live, cast, sources: { arin }, freshness: again });
    await staleArtworkFor({ roster, route: "auto", turn: "t", signal: live, cast, sources: { arin: { ...arin, revision: 2 } }, freshness: again });
    expect(fresh).toHaveBeenCalledTimes(2);
  });

  it("an aborted check is forgotten so the next caller fetches again, and never reports stale", async () => {
    const controller = new AbortController();
    let calls = 0;
    const freshness = new VisualFreshness(async (_source, signal) => { calls += 1; if (calls === 1) { controller.abort(); signal.throwIfAborted(); } return true; });
    expect((await staleArtworkFor({ roster, route: "auto", turn: "t", signal: controller.signal, cast, sources: { arin }, freshness })).stale).toEqual([]);
    expect((await staleArtworkFor({ roster, route: "auto", turn: "t", signal: live, cast, sources: { arin }, freshness })).stale).toEqual([]);
    expect(calls).toBe(2);
  });

  it("control: the SDXL-only route and a story without sources never fetch", async () => {
    const fresh = jest.fn(async () => false);
    const freshness = new VisualFreshness(fresh);
    expect((await staleArtworkFor({ roster, route: "sdxl", turn: "t", signal: live, cast, sources, freshness })).stale).toEqual([]);
    expect((await staleArtworkFor({ roster: null, route: "auto", turn: "t", signal: live, cast, sources, freshness })).stale).toEqual([]);
    expect((await staleArtworkFor({ roster, route: "auto", turn: "t", signal: live, cast, sources: {}, freshness })).stale).toEqual([]);
    expect(fresh).not.toHaveBeenCalled();
  });
});
