import type { BackdropBase } from "../types";

export const FRAME_WINDOW = 240;
export const DRAWN_WINDOW_MS = 5000;
export const LAYER_FPS = 30;
export const VIDEO_FPS = 24;
export const SMOOTH_FPS = 60;
export const POINTER_BOOST_MS = 300;

export class FrameStats {
  private readonly intervals: number[] = [];
  private readonly costs: number[] = [];
  private readonly drawn: number[] = [];
  private last = 0;
  private first = -1;
  frames = 0;

  record(now: number, cost: number): void {
    if (this.last) this.push(this.intervals, now - this.last);
    this.push(this.costs, cost);
    this.last = now;
    if (this.first < 0) this.first = now;
    this.drawn.push(now);
    this.prune(now);
    this.frames += 1;
  }

  pause(): void { this.last = 0; }

  private push(list: number[], value: number): void {
    list.push(value);
    if (list.length > FRAME_WINDOW) list.shift();
  }

  private prune(now: number): void {
    while (this.drawn.length && this.drawn[0] <= now - DRAWN_WINDOW_MS) this.drawn.shift();
  }

  drawnPerSecond(now: number): number {
    this.prune(now);
    if (this.first < 0) return 0;
    const span = Math.max(1000, Math.min(DRAWN_WINDOW_MS, now - this.first));
    return Math.round((this.drawn.length / (span / 1000)) * 10) / 10;
  }

  static median(values: readonly number[]): number {
    if (!values.length) return 0;
    const sorted = [...values].sort((left, right) => left - right);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  view(now: number): { frames: number; fpsMedian: number; frameMsMedian: number; drawMsMedian: number; samples: number; drawnPerSecond: number } {
    const interval = FrameStats.median(this.intervals);
    return {
      frames: this.frames, samples: this.intervals.length, fpsMedian: interval ? Math.round((1000 / interval) * 10) / 10 : 0,
      frameMsMedian: Math.round(interval * 100) / 100, drawMsMedian: Math.round(FrameStats.median(this.costs) * 100) / 100, drawnPerSecond: this.drawnPerSecond(now),
    };
  }
}

export const MIN_FRAME_MS = 1000 / 60 - 4;

export const shouldDraw = (now: number, last: number, fps = 60): boolean => now - last >= Math.max(MIN_FRAME_MS, 1000 / Math.max(1, fps) - 4);

export const videoRate = (bases: ReadonlyArray<BackdropBase | null | undefined>): number | null => {
  const rates = bases.filter((base): base is BackdropBase => base?.kind === "video")
    .map((base) => (typeof base.fps === "number" && Number.isFinite(base.fps) && base.fps > 0 ? Math.min(SMOOTH_FPS, base.fps) : VIDEO_FPS));
  return rates.length ? Math.max(...rates) : null;
};

export const layerRate = (layers: ReadonlyArray<{ readonly fps?: number }>): number | null =>
  layers.length ? Math.max(...layers.map((layer) => Math.min(SMOOTH_FPS, layer.fps ?? LAYER_FPS))) : null;

export interface RateInput { video: number | null; layers: number | null; pointerMoved: boolean; transition: boolean }

export const targetFps = ({ video, layers, pointerMoved, transition }: RateInput): number => {
  const rates = [video, layers === null ? null : pointerMoved ? SMOOTH_FPS : layers, transition ? SMOOTH_FPS : null].filter((rate): rate is number => rate !== null);
  return rates.length ? Math.max(...rates) : LAYER_FPS;
};
