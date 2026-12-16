import { BASE_MISS_MS, BackdropController, effectFor, type BackdropHost, type BackdropSources } from "./controller";
import type { BackdropRenderer } from "./renderer";
import { videoRate } from "./stats";
import { registerBuiltInLayers } from "./layers";
import { registerAssetProvider } from "../assets";
import { registerLayer } from "./registry";
import { defaultBackdropSettings } from "../settings";
import type { BackdropBase, BackdropLayerSpec, BackdropSettings } from "../types";
import type { NormalizedStory } from "@engine/index";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const fakeRenderer = (layerFps: number | null = 30) => {
  const calls = { bases: [] as BackdropBase[], layers: [] as string[][], draws: 0, disposed: 0, playing: [] as boolean[] };
  let shown: BackdropBase | null = null, kinds: string[] = [];
  const renderer = {
    width: 0, height: 0,
    get shownBase() { return shown; },
    setBase: (base: BackdropBase) => { shown = base; calls.bases.push(base); },
    setLayers: (specs: readonly BackdropLayerSpec[]) => { kinds = specs.map((spec) => spec.kind); calls.layers.push(kinds); },
    layerKinds: () => kinds,
    resize: (width: number, height: number) => { renderer.width = width; renderer.height = height; },
    fading: () => false,
    videoFps: () => videoRate([shown]),
    layerFps: () => (kinds.length ? layerFps : null),
    videoFrameDue: () => true,
    setPlaying: (playing: boolean) => { calls.playing.push(playing); },
    markLost: () => undefined,
    settle: () => undefined,
    hasVideo: () => shown?.kind === "video",
    draw: () => { calls.draws += 1; },
    dispose: () => { calls.disposed += 1; },
  };
  return { renderer: renderer as unknown as BackdropRenderer, calls };
};

const setup = (options: { still?: string | null; reduced?: boolean; settings?: Partial<BackdropSettings>; values?: Record<string, unknown>; story?: NormalizedStory | null; noGl?: boolean; sample?: number; missingImage?: boolean; layerFps?: number | null } = {}) => {
  const clock = { now: 1000, imageLoads: 0 };
  let listener: () => void = () => undefined;
  const frames: Array<(now: number) => void> = [];
  const pending = new Map<number, (now: number) => void>();
  let pointer: (x: number, y: number) => void = () => undefined;
  let focusChanged: () => void = () => undefined;
  let focused = true;
  const flags: Array<{ active: boolean; dim: boolean }> = [];
  const shown: boolean[] = [];
  let settings: BackdropSettings = { ...defaultBackdropSettings(), ...options.settings };
  let values = options.values ?? {};
  let reduced = options.reduced ?? false;
  const still = options.still === undefined ? "backgrounds/forest.jpg" : options.still;
  const host: BackdropHost = {
    readStill: () => (still ? { url: still, key: still.split("/").pop() as string } : null),
    watchStill: () => () => undefined,
    reducedMotion: () => reduced,
    hidden: () => false,
    onVisibility: () => () => undefined,
    focused: () => focused,
    onFocus: (next) => { focusChanged = next; return () => undefined; },
    chatColumn: () => ({ left: 500, right: 1400 }),
    sampleColumn: () => options.sample ?? 0.6,
    textLuminance: () => 0.9,
    setFlags: (next) => { flags.push(next); },
    viewport: () => ({ width: 1920, height: 1080, dpr: 1 }),
    onResize: () => () => undefined,
    onPointer: (next) => { pointer = next; return () => undefined; },
    loadImage: async () => {
      clock.imageLoads += 1;
      if (options.missingImage) throw new Error("404");
      return {} as HTMLImageElement;
    },
    loadVideo: async () => ({ pause: () => undefined }) as unknown as HTMLVideoElement,
    requestFrame: (callback) => { frames.push(callback); pending.set(frames.length, callback); return frames.length; },
    cancelFrame: (handle) => { pending.delete(handle); },
    now: () => clock.now,
  };
  const sources: BackdropSources = {
    settings: () => settings, story: () => options.story ?? null, checkpointId: () => "start", values: () => values,
    subscribe: (next) => { listener = next; return () => undefined; },
  };
  const fake = fakeRenderer(options.layerFps === undefined ? 30 : options.layerFps);
  const controller = new BackdropController(host, sources, () => { if (options.noGl) throw new Error("no webgl"); return fake.renderer; }, (on) => shown.push(on));
  return {
    controller, calls: fake.calls, flags, shown, frames, clock,
    pending: () => pending.size,
    pump: (ms: number) => {
      const start = fake.calls.draws;
      for (let elapsed = 0; elapsed < ms; elapsed += 1000 / 60) {
        clock.now += 1000 / 60;
        const due = [...pending.values()];
        pending.clear();
        due.forEach((callback) => callback(clock.now));
      }
      return fake.calls.draws - start;
    },
    point: (x: number, y: number) => pointer(x, y),
    focus: (next: boolean) => { focused = next; focusChanged(); },
    set: (patch: { settings?: Partial<BackdropSettings>; values?: Record<string, unknown>; reduced?: boolean }) => {
      if (patch.settings) settings = { ...settings, ...patch.settings };
      if (patch.values) values = patch.values;
      if (patch.reduced !== undefined) reduced = patch.reduced;
      listener();
    },
  };
};

let unregister: Array<() => void> = [];
beforeAll(() => { unregister = registerBuiltInLayers(); });
afterAll(() => unregister.forEach((off) => off()));

describe("v3.0 45 A: backdrop controller", () => {
  it("shows the still with layers chosen from state, and switches them when state changes", async () => {
    const run = setup({ values: { weather: "rain" } });
    const stop = run.controller.start();
    await flush();
    expect(run.calls.bases.map((base) => base.kind)).toEqual(["image"]);
    expect(run.controller.view().layers).toEqual(["drift", "rain"]);
    expect(run.flags.at(-1)).toEqual({ active: true, dim: true });
    expect(run.shown.at(-1)).toBe(true);
    expect(run.frames.length).toBeGreaterThan(0);
    run.set({ values: { weather: "snow" } });
    expect(run.controller.view().layers).toEqual(["drift", "snow"]);
    stop();
    expect(run.flags.at(-1)).toEqual({ active: false, dim: false });
  });

  it("reduced motion shows the still once and runs no frame loop", async () => {
    const run = setup({ values: { weather: "rain" }, reduced: true });
    run.controller.start();
    await flush();
    expect(run.controller.view()).toMatchObject({ active: true, reducedMotion: true, layers: [], running: false });
    expect(run.calls.draws).toBeGreaterThan(0);
    expect(run.frames).toEqual([]);
  });

  it("falls back to SillyTavern's background without a still, with the switch off, or without WebGL", async () => {
    for (const options of [{ still: null }, { settings: { enabled: false } }, { noGl: true }]) {
      const run = setup(options);
      run.controller.start();
      await flush();
      expect(run.controller.view().active).toBe(false);
      expect(run.flags.every((flag) => !flag.active)).toBe(true);
    }
  });

  it("v3.0 86 H2: a background that failed to load is not asked again until the miss window passes", async () => {
    const run = setup({ missingImage: true });
    run.controller.start();
    await flush();
    expect(run.clock.imageLoads).toBe(1);
    for (let index = 0; index < 5; index += 1) { run.set({ values: { weather: index % 2 ? "rain" : "snow" } }); await flush(); }
    expect(run.clock.imageLoads).toBe(1);
    expect(run.controller.view().active).toBe(false);
    run.clock.now += BASE_MISS_MS;
    run.set({ values: {} });
    await flush();
    expect(run.clock.imageLoads).toBe(2);
  });

  it("v3.0 86 H2 control: a background that loads is asked once and stays shown", async () => {
    const run = setup();
    run.controller.start();
    await flush();
    for (let index = 0; index < 3; index += 1) { run.set({ values: { weather: index % 2 ? "rain" : "snow" } }); await flush(); }
    expect(run.clock.imageLoads).toBe(1);
    expect(run.controller.view().active).toBe(true);
  });

  it("turning the switch off tears the canvas down", async () => {
    const run = setup();
    run.controller.start();
    await flush();
    run.set({ settings: { enabled: false } });
    expect(run.calls.disposed).toBe(1);
    expect(run.shown.at(-1)).toBe(false);
  });

  it("swaps the base to a video loop when an asset provider has one and loops are on", async () => {
    const off = registerAssetProvider({ id: "test-loop", lookup: (base) => ({ loopUrl: `loops/${base.key}.webm` }) });
    const run = setup({ settings: { loops: "full" } });
    run.controller.start();
    await flush(); await flush();
    expect(run.calls.bases.map((base) => base.kind)).toEqual(["image", "video"]);
    run.set({ settings: { loops: "off" } });
    await flush();
    expect(run.calls.bases.at(-1)?.kind).toBe("image");
    off();
  });

  it("dims behind the chat until light text reaches 4.5:1 on the sRGB blend, within the cap", async () => {
    const bright = setup({ sample: 0.8 });
    bright.controller.start();
    await flush();
    const dark = setup({ sample: 0.02 });
    dark.controller.start();
    await flush();
    expect(bright.controller.view().dim).toBeCloseTo(0.513, 3);
    expect(dark.controller.view().dim).toBe(0.18);
  });

  it("a beat's loop: false also keeps loop-tier layers (the cinemagraph) off", async () => {
    const off = registerLayer("test-cinemagraph", () => ({ kind: "test-cinemagraph", order: 5, draw: () => undefined, dispose: () => undefined }),
      { gate: "loops", auto: () => ({ id: "test-cinemagraph", kind: "test-cinemagraph", params: {} }) });
    const story = (loop: boolean | undefined) => ({ checkpointById: { start: { effects: { backdrop: loop === undefined ? {} : { loop } } } } }) as unknown as NormalizedStory;
    const on = setup({ story: story(undefined), settings: { loops: "full" } });
    on.controller.start();
    await flush();
    expect(on.calls.layers.at(-1)).toContain("test-cinemagraph");
    const still = setup({ story: story(false), settings: { loops: "full" } });
    still.controller.start();
    await flush();
    expect(still.calls.layers.at(-1) ?? []).not.toContain("test-cinemagraph");
    off();
  });

  it("perf: a 12 fps video loop draws about 12 frames a second, not 60", async () => {
    const off = registerAssetProvider({ id: "test-loop-fps", lookup: (base) => ({ loopUrl: `loops/${base.key}.webm`, loopFps: 12 }) });
    const run = setup({ settings: { loops: "full" }, layerFps: null });
    run.controller.start();
    await flush(); await flush();
    expect(run.calls.bases.at(-1)).toMatchObject({ kind: "video", fps: 12 });
    run.pump(500);
    const drawn = run.pump(2000);
    expect(drawn).toBeGreaterThanOrEqual(22);
    expect(drawn).toBeLessThanOrEqual(26);
    expect(run.controller.frameStats()).toMatchObject({ targetFps: 12 });
    expect(run.controller.frameStats().drawnPerSecond).toBeGreaterThan(10);
    expect(run.controller.frameStats().drawnPerSecond).toBeLessThan(14);
    off();
  });

  it("perf: effect layers draw at 30, and at 60 for a short window after the pointer moves", async () => {
    const run = setup({ values: { weather: "rain" } });
    run.controller.start();
    await flush();
    run.pump(500);
    const calm = run.pump(1000);
    expect(calm).toBeGreaterThanOrEqual(28);
    expect(calm).toBeLessThanOrEqual(31);
    run.point(0.5, 0.2);
    expect(run.pump(250)).toBeGreaterThanOrEqual(14);
    run.pump(200);
    const after = run.pump(1000);
    expect(after).toBeLessThanOrEqual(31);
  });

  it("perf: a window without focus keeps its last frame and draws nothing until focus returns", async () => {
    const off = registerAssetProvider({ id: "test-loop-focus", lookup: (base) => ({ loopUrl: `loops/${base.key}.webm`, loopFps: 12 }) });
    const run = setup({ values: { weather: "rain" }, settings: { loops: "full" } });
    run.controller.start();
    await flush(); await flush();
    run.pump(500);
    run.focus(false);
    expect(run.calls.playing.at(-1)).toBe(false);
    expect(run.pending()).toBe(0);
    expect(run.pump(1000)).toBe(0);
    expect(run.controller.view()).toMatchObject({ active: true, running: false });
    expect(run.shown.at(-1)).toBe(true);
    run.focus(true);
    expect(run.calls.playing.at(-1)).toBe(true);
    expect(run.pump(1000)).toBeGreaterThan(20);
    off();
  });

  it("reads the active checkpoint's backdrop over the story default", () => {
    const story = { backdrop_defaults: { weather: "snow", layers: [] }, checkpointById: { start: { effects: { backdrop: { weather: "fog" } } } } } as unknown as NormalizedStory;
    expect(effectFor(story, "start")).toEqual({ weather: "fog", layers: [] });
    expect(effectFor(story, "other")).toEqual({ weather: "snow", layers: [] });
    expect(effectFor(null, "start")).toBeNull();
  });
});
