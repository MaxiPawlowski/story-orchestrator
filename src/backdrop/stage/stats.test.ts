import { FrameStats, LAYER_FPS, layerRate, SMOOTH_FPS, targetFps, VIDEO_FPS, videoRate } from "./stats";
import { renderScale } from "./cover";

describe("backdrop perf: frame pacing", () => {
  it("a video base runs at the loop's own rate, or 24 when unknown", () => {
    expect(videoRate([{ kind: "video", url: "a.webm", key: "a", fps: 12 }])).toBe(12);
    expect(videoRate([{ kind: "video", url: "a.webm", key: "a" }])).toBe(VIDEO_FPS);
    expect(videoRate([{ kind: "image", url: "a.png", key: "a" }, null])).toBeNull();
    expect(videoRate([{ kind: "video", url: "a.webm", key: "a", fps: 240 }])).toBe(SMOOTH_FPS);
  });

  it("effect layers default to 30 unless they declare a rate", () => {
    expect(layerRate([])).toBeNull();
    expect(layerRate([{}])).toBe(LAYER_FPS);
    expect(layerRate([{}, { fps: 60 }])).toBe(60);
    expect(layerRate([{ fps: 24 }])).toBe(24);
  });

  it("combines video, layers, pointer and transitions", () => {
    expect(targetFps({ video: 12, layers: null, pointerMoved: false, transition: false })).toBe(12);
    expect(targetFps({ video: 12, layers: null, pointerMoved: true, transition: false })).toBe(12);
    expect(targetFps({ video: 12, layers: 30, pointerMoved: false, transition: false })).toBe(30);
    expect(targetFps({ video: null, layers: 30, pointerMoved: true, transition: false })).toBe(60);
    expect(targetFps({ video: 12, layers: null, pointerMoved: false, transition: true })).toBe(60);
  });

  it("counts frames drawn per second over the last few seconds", () => {
    const stats = new FrameStats();
    expect(stats.drawnPerSecond(0)).toBe(0);
    for (let at = 1000; at < 6000; at += 1000 / 12) stats.record(at, 1);
    expect(stats.drawnPerSecond(6000)).toBeCloseTo(12, 0);
    expect(stats.view(6000).drawnPerSecond).toBeCloseTo(12, 0);
    expect(stats.drawnPerSecond(20_000)).toBe(0);
  });

  it("renders at no more than 1x the device pixel ratio", () => {
    expect(renderScale(2)).toBe(1);
    expect(renderScale(1.5)).toBe(1);
    expect(renderScale(0.75)).toBe(1);
  });
});
