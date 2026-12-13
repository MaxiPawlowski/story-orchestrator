import { couldNot, wrote } from "@utils/writeResult";
import type { PrepLedgerRow } from "@services/stHost/prepFiles";
import type { Story } from "@engine/schema";
import { buildDemand } from "./demand";
import { readVerdict, UNRATED } from "./critic";
import { runPrep, PREP_MAX_ATTEMPTS, type PrepRunnerDeps } from "./runner";

const MODELS = { diffusion: "d", encoder: "e", vae: "v" };
const STORY = {
  id: "demo", qualities: [], transitions: [], roster: [],
  checkpoints: [{ id: "a", name: "A", objective: "o", effects: { background: { name: "forest.jpg", prompt: "a forest" }, backdrop: { weather: "rain" } } }],
  codex: { places: [{ id: "mill", name: "Mill", facts: [{ id: "letter", text: "x", known_when: "start", image: "a letter" }] }] },
} as unknown as Story;

const harness = (overrides: Partial<PrepRunnerDeps> = {}) => {
  const rows: Record<string, PrepLedgerRow[]> = {};
  const renders: string[] = [];
  const promoted: string[] = [];
  const deps: PrepRunnerDeps = {
    items: buildDemand(STORY, MODELS), models: MODELS, ledger: {}, present: new Set(),
    writeRow: async (id, row) => { (rows[id] ??= []).push(row); return true; },
    render: async (key, graph, dest) => { renders.push(`${key}:${JSON.stringify(graph).includes("LoadImage") ? "edit" : "t2i"}`); return wrote({ url: `/c/${dest.file}`, file: dest.file, sha256: "s" }); },
    promote: async (_from, dest) => { promoted.push(dest.file); return wrote({ url: `/f/${dest.file}`, file: dest.file, sha256: "s" }); },
    reference: async (url) => ({ name: `ref:${url}`, width: 1920, height: 1080 }),
    critic: async () => UNRATED,
    stillOwned: () => true,
    ...overrides,
  };
  return { deps, rows, renders, promoted, last: (id: string) => rows[id]?.at(-1) };
};

describe("prep runner", () => {
  it("renders bases before variants, edits the variant from its base, and records every item done", async () => {
    const run = harness();
    const result = await runPrep(run.deps, new AbortController().signal);
    expect(result).toMatchObject({ total: 3, done: 3, rendered: 3, rejected: 0, failed: 0 });
    expect(run.renders.map((entry) => entry.split(":")[1])).toEqual(["t2i", "edit", "t2i"]);
    expect(run.promoted).toEqual(["forest.png", "forest__rain.png", expect.stringMatching(/^so-focus-demo-places-mill-letter\.png$/)]);
    expect(run.last("place:forest")).toMatchObject({ status: "done", attempts: 1, reason: "Not checked by the picture critic." });
  });

  it("skips what the ledger already holds with the same key and file, and redoes a stale key", async () => {
    const items = buildDemand(STORY, MODELS);
    const ledger = Object.fromEntries(items.map((item) => [item.id, { key: item.key, status: "done" as const, attempts: 1 }]));
    ledger["place:forest"] = { key: "0000000000000000", status: "done", attempts: 1 };
    const run = harness({ ledger, present: new Set(items.map((item) => item.file.toLowerCase())) });
    const result = await runPrep(run.deps, new AbortController().signal);
    expect(result).toMatchObject({ skipped: 2, rendered: 1 });
    expect(run.promoted).toEqual(["forest.png"]);
  });

  it("re-rolls a refused picture with a new seed, then leaves it rejected and never puts it in place", async () => {
    const seeds: number[] = [];
    const run = harness({
      items: buildDemand(STORY, MODELS).slice(0, 1),
      render: async (_key, graph, dest) => { seeds.push((graph as Record<string, { inputs: { seed?: number } }>)["7"].inputs.seed!); return wrote({ url: `/c/${dest.file}`, file: dest.file, sha256: "s" }); },
      critic: async () => ({ ok: false, problems: ["a person in the picture"], rated: true }),
    });
    const result = await runPrep(run.deps, new AbortController().signal);
    expect(result).toMatchObject({ rejected: 1, rendered: 0 });
    expect(new Set(seeds).size).toBe(PREP_MAX_ATTEMPTS);
    expect(run.promoted).toEqual([]);
    expect(run.last("place:forest")).toMatchObject({ status: "rejected", reason: "a person in the picture" });
  });

  it("fails a variant whose base is not ready instead of drawing it from nothing", async () => {
    const run = harness({ render: async (key, _graph, dest) => (key === buildDemand(STORY, MODELS)[0].key ? couldNot("ComfyUI is down") : wrote({ url: `/c/${dest.file}`, file: dest.file, sha256: "s" })) });
    const result = await runPrep(run.deps, new AbortController().signal);
    expect(result).toMatchObject({ failed: 2, rendered: 1 });
    expect(run.last("place:forest:rain")).toMatchObject({ status: "failed", reason: "Its place picture is not ready." });
  });

  it("keeps an edit at its base picture's own size", async () => {
    const sizes: string[] = [];
    const run = harness({
      render: async (_key, graph, dest) => {
        const scale = (graph as Record<string, { inputs: { width?: number; height?: number } }>)["11"];
        if (scale) sizes.push(`${scale.inputs.width}x${scale.inputs.height}`);
        return wrote({ url: `/c/${dest.file}`, file: dest.file, sha256: "s" });
      },
    });
    await runPrep(run.deps, new AbortController().signal);
    expect(sizes).toEqual(["1920x1080"]);
  });

  it("records a throwing item failed and continues", async () => {
    const run = harness({ reference: async () => { throw new Error("The reference upload refused a JPEG."); } });
    const result = await runPrep(run.deps, new AbortController().signal);
    expect(result).toMatchObject({ done: 3, failed: 1, rendered: 2 });
    expect(run.last("place:forest:rain")).toMatchObject({ status: "failed", reason: "The reference upload refused a JPEG." });
  });

  it("stops writing as soon as the run is no longer owned or is aborted", async () => {
    let owned = true;
    const run = harness({ render: async (_key, _graph, dest) => { owned = false; return wrote({ url: `/c/${dest.file}`, file: dest.file, sha256: "s" }); }, stillOwned: () => owned });
    const result = await runPrep(run.deps, new AbortController().signal);
    expect(result.done).toBe(0);
    expect(run.promoted).toEqual([]);
    expect(Object.values(run.rows).flat().map((row) => row.status)).toEqual(["running"]);
  });
});

describe("prep critic verdict", () => {
  it("reads a pass, a refusal with reasons, and nothing from prose", () => {
    expect(readVerdict("```json\n{\"ok\": true, \"problems\": []}\n```")).toEqual({ ok: true, problems: [], rated: true });
    expect(readVerdict("{\"ok\": false, \"problems\": [\"rain indoors\"]}")).toEqual({ ok: false, problems: ["rain indoors"], rated: true });
    expect(readVerdict("{\"ok\": true, \"problems\": [\"a lamp post was added\"]}")?.ok).toBe(false);
    expect(readVerdict("looks fine to me")).toBeNull();
  });
});
