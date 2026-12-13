import { buildLoopGraph, centerCrop, fitShape, LOOP_ANCHOR_FRAMES, LOOP_NODES, LOOP_SHAPE, LOOP_SHAPES, loopFrames, loopPrefix, loopSeconds } from "./workflow";
import { backgroundWords, loopPrompt } from "./prompt";
import { autoLoopWanted, currentTarget, LOOP_MOTION_MIN_SHARE, loopModeOf, motionShare, nextTarget, preTargets, type LoopStory } from "./plan";
import { loopKey, loopKeyText, loopSeed } from "./key";
import { cinemagraphAuto, cinemagraphLayer } from "./cinemagraph";
import { BASE_FS, FLOW_GLSL } from "../stage/shaders";
import { CINEMAGRAPH_FLOW, CINEMAGRAPH_PERIOD_S } from "./cinemagraphFlow";
import { webcrypto } from "node:crypto";

type Graph = Record<string, { class_type: string; inputs: Record<string, unknown> }>;

describe("loop workflow", () => {
  const graph = buildLoopGraph({ image: "story-orchestrator/so_x.png", prompt: "lake scene", key: "abc123", seed: 7 }) as Graph;
  const latentFrames = (LOOP_SHAPE.frames - 1) / 4 + 1;

  it("uses only the allowlisted core nodes and saves one owned, colour-tagged MP4", () => {
    const classes = new Set(Object.values(graph).map((node) => node.class_type));
    expect([...classes].every((name) => LOOP_NODES.includes(name))).toBe(true);
    const saves = Object.values(graph).filter((node) => node.class_type === "SaveVideo");
    expect(saves).toHaveLength(1);
    expect(saves[0].inputs).toMatchObject({ filename_prefix: loopPrefix("abc123"), format: "mp4", "format.codec": "h264", "format.codec.encoding": "re-encode" });
    expect(graph.video.inputs).toMatchObject({ color_space: "sRGB", bit_depth: 8, fps: LOOP_SHAPE.fps });
    expect(graph.latent).toBeUndefined();
  });

  it("starts from the still held for every frame, pins its first and last latent frame and only partly re-noises the rest", () => {
    expect(graph.held.inputs).toMatchObject({ image: ["still", 0], amount: LOOP_SHAPE.frames });
    expect(graph.held_latent.inputs).toEqual({ pixels: ["held", 0], vae: ["vae", 0] });
    expect(graph.sample.inputs.denoise).toBe(LOOP_SHAPE.denoise);
    expect(LOOP_SHAPE.denoise).toBeGreaterThan(0);
    expect(LOOP_SHAPE.denoise).toBeLessThan(1);
    expect([graph.keep_first.inputs.batch_size, graph.free.inputs.batch_size, graph.keep_last.inputs.batch_size]).toEqual([1, latentFrames - 2, 1]);
    expect([graph.keep_first.inputs.color, graph.free.inputs.color, graph.keep_last.inputs.color]).toEqual([0, 0xffffff, 0]);
    expect(graph.sample.inputs.latent_image).toEqual(["masked", 0]);
    expect(graph.masked.inputs).toEqual({ samples: ["held_latent", 0], mask: ["mask", 0] });
  });

  it("drops the held tail chunk and settles the last frames onto the still, so the loop wraps back onto frame 0", () => {
    const { settle } = LOOP_SHAPE;
    const kept = LOOP_SHAPE.frames - LOOP_ANCHOR_FRAMES;
    expect(graph.loop.inputs).toEqual({ image: ["frames", 0], batch_index: 0, length: kept - settle });
    expect(graph.first.inputs).toEqual({ image: ["frames", 0], batch_index: 0, length: 1 });
    const factors = Array.from({ length: settle }, (_, index) => graph[`toward${index}`].inputs.blend_factor as number);
    expect([...factors].sort((a, b) => a - b)).toEqual(factors);
    expect(factors[0]).toBeLessThan(1 / (settle + 1));
    expect(factors[settle - 1]).toBeLessThan(1);
    expect(graph[`tail${settle - 1}`].inputs.batch_index).toBe(kept - 1);
    expect(graph[`toward${settle - 1}`].inputs.image2).toEqual(["first", 0]);
    expect(graph.graded.inputs).toMatchObject({ image_target: [`settled${settle - 1}`, 0], image_ref: ["still", 0], source_stats: "uniform" });
    expect(graph.video.inputs.images).toEqual(["graded", 0]);
    expect(loopSeconds()).toBeGreaterThanOrEqual(4);
    expect(loopSeconds()).toBeLessThanOrEqual(5);
  });

  it("the lite tier is a short low-cost loop that also saves an animated WebP", () => {
    const lite = buildLoopGraph({ image: "x", prompt: "p", key: "k1", seed: 1, shape: LOOP_SHAPES.lite }) as Graph;
    expect(lite.still_loop).toMatchObject({ class_type: "SaveAnimatedWEBP", inputs: { images: ["graded", 0], filename_prefix: loopPrefix("k1"), fps: LOOP_SHAPES.lite.fps } });
    expect(lite.still_loop.inputs.quality).toBeGreaterThanOrEqual(85);
    expect(lite.save.class_type).toBe("SaveVideo");
    expect(loopFrames(LOOP_SHAPES.lite)).toBe(LOOP_SHAPES.lite.frames - LOOP_ANCHOR_FRAMES);
    expect(loopSeconds(LOOP_SHAPES.lite)).toBeGreaterThanOrEqual(1.5);
    expect(loopSeconds(LOOP_SHAPES.lite)).toBeLessThanOrEqual(2.5);
    expect(LOOP_SHAPES.lite.fps).toBeGreaterThanOrEqual(8);
    expect(LOOP_SHAPES.lite.fps).toBeLessThanOrEqual(12);
    expect(graph.still_loop).toBeUndefined();
  });

  it("fits the loop to the still's exact aspect when a 32-pixel grid allows it", () => {
    for (const [width, height] of [[1344, 768], [1920, 1080], [1536, 1024], [1024, 768]]) {
      for (const tier of [LOOP_SHAPES.full, LOOP_SHAPES.lite]) {
        const fit = fitShape(tier, width, height);
        expect(fit.width % 32).toBe(0);
        expect(fit.height % 32).toBe(0);
        expect(Math.abs(fit.width / fit.height - width / height) / (width / height)).toBeLessThan(0.006);
        expect((fit.width * fit.height) / (tier.width * tier.height)).toBeGreaterThanOrEqual(0.7);
      }
    }
    expect(fitShape(LOOP_SHAPE, 1344, 768)).toMatchObject({ width: 896, height: 512 });
    const tall = fitShape(LOOP_SHAPE, 1000, 1500);
    expect(tall.height).toBeGreaterThan(tall.width);
    expect(fitShape(LOOP_SHAPE, 0, 0)).toEqual(LOOP_SHAPE);
  });

  it("crops the still the way the stage covers it, centred", () => {
    expect(centerCrop(1344, 768, 896, 512)).toEqual({ x: 0, y: 0, width: 1344, height: 768 });
    const wide = centerCrop(2000, 768, 896, 512);
    expect(wide.height).toBe(768);
    expect(wide.x).toBeCloseTo((2000 - 1344) / 2, 6);
  });

  it("refuses frame counts Wan cannot use", () => {
    expect(() => buildLoopGraph({ image: "x", prompt: "p", key: "k", seed: 1, shape: { ...LOOP_SHAPE, frames: 100 } })).toThrow(/4n\+1/);
    expect(() => buildLoopGraph({ image: "x", prompt: "p", key: "k", seed: 1, shape: { ...LOOP_SHAPE, frames: 13 } })).toThrow(/17/);
    expect(() => buildLoopGraph({ image: "x", prompt: "p", key: "k", seed: 1, shape: { ...LOOP_SHAPE, settle: 0 } })).toThrow(/settle/);
    expect(() => buildLoopGraph({ image: "x", prompt: "p", key: "k", seed: 1, shape: { ...LOOP_SHAPE, denoise: 0 } })).toThrow(/denoise/);
  });
});

describe("cinemagraph", () => {
  const settings = { enabled: true, effects: true, parallax: true, loops: "full" as const, intensity: 0.5, dimBehindChat: true };
  const input = (assets: { maskUrl?: string; loopUrl?: string }) => ({ state: {} as never, base: { kind: "image" as const, url: "/bg.jpg", key: "k" }, assets, settings });

  it("warps inside the one base shader, on the parallax-displaced uv, periodic with the loop and bounded by its own region", () => {
    const main = BASE_FS.slice(BASE_FS.indexOf("void main()"));
    expect(main.indexOf("uv = parallax(uv, depth)")).toBeLessThan(main.indexOf("a = flowed(uv, a)"));
    expect(FLOW_GLSL).toContain(`6.28318530718 * ${CINEMAGRAPH_FLOW.rippleCycles}.0 * uFlowTime / uFlowPeriod`);
    expect(FLOW_GLSL).toMatch(/vec3 flowTake\(vec2 from, vec3 own, float sky\)/);
    expect(Number.isInteger(CINEMAGRAPH_FLOW.rippleCycles)).toBe(true);
  });

  it("hands the stage a flow modifier on the stage clock in seconds, and nothing under reduced motion", () => {
    let loaded: (texture: WebGLTexture | null) => void = () => undefined;
    const context = { assets: { maskUrl: "/m.png" }, texture: () => new Promise<WebGLTexture | null>((resolve) => { loaded = resolve; }) } as never;
    const layer = cinemagraphLayer(context);
    const frame = { time: 3.5, intensity: 0.5, reducedMotion: false } as never;
    expect(layer.modifyBase?.(frame)).toBeNull();
    expect(layer.usesAssets).toBe(true);
    const texture = {} as WebGLTexture;
    loaded(texture);
    return Promise.resolve().then(() => {
      expect(layer.modifyBase?.(frame)).toEqual({ flow: { texture, strength: 0.8, time: 3.5, period: CINEMAGRAPH_PERIOD_S } });
      expect(layer.modifyBase?.({ ...(frame as object), reducedMotion: true } as never)).toBeNull();
    });
  });

  it("runs only on a still with a mask and no video loop", () => {
    expect(cinemagraphAuto(input({ maskUrl: "/a.png" }))).toMatchObject({ kind: "cinemagraph" });
    expect(cinemagraphAuto(input({}))).toBeNull();
    expect(cinemagraphAuto(input({ maskUrl: "/a.png", loopUrl: "/l.mp4" }))).toBeNull();
  });
});

describe("loop prompt", () => {
  it("reads only the background's name, asks for a still camera and invents nothing the name does not mention", () => {
    expect(backgroundWords("forest treehouse fireworks air baloons (by kallmeflocc).jpg")).toBe("forest treehouse fireworks air baloons");
    const prompt = loopPrompt("landscape mountain lake.jpg");
    expect(prompt).toMatch(/^landscape mountain lake scene/);
    expect(prompt).toMatch(/ripples/);
    expect(prompt).not.toMatch(/rain|snow|stars|smoke|banners|candle/);
    expect(prompt).toMatch(/static locked-off/);
    expect(loopPrompt("castle hall night.jpg")).not.toMatch(/flame|stars|moon/);
    expect(loopPrompt("_black.jpg")).toMatch(/almost still/);
  });
});

describe("loop plan", () => {
  const story: LoopStory = {
    checkpoints: [
      { id: "a", effects: { background: { name: "tavern day.jpg" }, backdrop: { loop: "pre" } } },
      { id: "b", effects: { background: { name: "tavern day.jpg" }, backdrop: { loop: "pre" } } },
      { id: "c", effects: { background: { name: "landscape beach day.png" }, backdrop: { loop: "pre" } } },
      { id: "d", effects: { background: { name: "royal.jpg" }, backdrop: { loop: false } } },
      { id: "e", effects: { background: { name: "japan classroom.jpg" } } },
      { id: "f", effects: { backdrop: { loop: "pre" } } },
    ],
  };

  it("pre-renders each marked background once and skips marks without their own background", () => {
    expect(preTargets(story).map((target) => [target.checkpoint, target.background, target.still])).toEqual([
      ["a", "tavern day.jpg", "/backgrounds/tavern%20day.jpg"], ["c", "landscape beach day.png", "/backgrounds/landscape%20beach%20day.png"]]);
    expect(preTargets(null)).toEqual([]);
  });

  it("plan 89: pre targets add the prepared variants of a marked background, and pre loops only planned stills", () => {
    const available = new Set(["tavern day__night.png", "tavern day__rain.png", "landscape beach day__dusk.png", "royal__night.png"]);
    expect(preTargets(story, available).map((target) => target.background)).toEqual([
      "tavern day.jpg", "tavern day__night.png", "tavern day__rain.png", "landscape beach day.png", "landscape beach day__dusk.png"]);
    expect(currentTarget(story, "a", "/backgrounds/tavern%20day__night.png", null, available)).toMatchObject({ mode: "pre", background: "tavern day__night.png" });
    expect(currentTarget(story, "a", "/backgrounds/tavern%20day__night.png", null, new Set())).toBeNull();
    expect(currentTarget(story, "a", "/backgrounds/market%20square.png", 0.9, available)).toBeNull();
  });

  it("animates an unmarked background only when its still has a clear motion region; pre always, false never", () => {
    expect(currentTarget(story, "d", "/backgrounds/royal.jpg", 0.5)).toBeNull();
    expect(currentTarget(story, "e", "/backgrounds/japan%20classroom.jpg?t=1")).toBeNull();
    expect(currentTarget(story, "e", "/backgrounds/japan%20classroom.jpg?t=1", LOOP_MOTION_MIN_SHARE / 2)).toBeNull();
    expect(currentTarget(story, "e", "/backgrounds/japan%20classroom.jpg?t=1", 0.2)).toMatchObject({ mode: "auto", checkpoint: "e", background: "japan classroom.jpg" });
    expect(currentTarget(story, null, "/backgrounds/bedroom%20red.jpg", 0.2)).toMatchObject({ mode: "auto", checkpoint: "" });
    expect(currentTarget(story, "a", "/backgrounds/tavern%20day.jpg")).toMatchObject({ mode: "pre", checkpoint: "a" });
    expect(currentTarget(story, "e", "", 0.2)).toBeNull();
    expect(loopModeOf({ backdrop_defaults: { loop: false } }, { id: "x" })).toBe(false);
    expect(loopModeOf({ backdrop_defaults: { loop: false } }, { id: "x", effects: { backdrop: { loop: "auto" } } })).toBe("auto");
  });

  it("measures the motion region as the share of sky or water pixels in the scene mask", () => {
    const pixel = (r: number, g: number) => [r, g, 0, 255];
    expect(motionShare([...pixel(255, 0), ...pixel(0, 0), ...pixel(0, 200), ...pixel(100, 100)])).toBe(0.5);
    expect(motionShare([])).toBe(0);
    expect(autoLoopWanted(null)).toBe(false);
    expect(autoLoopWanted(LOOP_MOTION_MIN_SHARE)).toBe(true);
  });

  it("serves the current location before the pre-render queue and skips settled ones", () => {
    const pre = preTargets(story);
    const current = currentTarget(story, "e", "/backgrounds/japan%20classroom.jpg", 0.2);
    expect(nextTarget(current, pre, new Set())?.background).toBe("japan classroom.jpg");
    expect(nextTarget(current, pre, new Set(["/backgrounds/japan%20classroom.jpg"]))?.background).toBe("tavern day.jpg");
    expect(nextTarget(null, pre, new Set(pre.map((target) => target.still)))).toBeNull();
  });
});

describe("loop key", () => {
  beforeAll(() => { if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true }); });

  it("changes with the still's content, the prompt and the shape, and is stable otherwise", async () => {
    const key = await loopKey("h1", "p");
    expect(key).toMatch(/^[a-f0-9]{32}$/);
    expect(await loopKey("h1", "p")).toBe(key);
    expect(await loopKey("h2", "p")).not.toBe(key);
    expect(await loopKey("h1", "q")).not.toBe(key);
    expect(await loopKey("h1", "p", { ...LOOP_SHAPE, steps: 10 })).not.toBe(key);
    expect(loopKeyText("h1", "p")).toContain("wan2.2-ti2v-5b");
    expect(loopSeed(key)).toBeGreaterThanOrEqual(0);
  });
});
