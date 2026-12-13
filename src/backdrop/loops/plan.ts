import { PREP_VARIANTS } from "../../image/prep/style";
import { variantFileName } from "../../image/prep/variant";

export type LoopMode = "pre" | "auto" | false;

export interface LoopCheckpoint {
  id: string;
  effects?: { background?: { name?: string } | null; backdrop?: { loop?: LoopMode } | null } | null;
}

export interface LoopStory { checkpoints?: LoopCheckpoint[]; backdrop_defaults?: { loop?: LoopMode } | null }

export interface LoopTarget { checkpoint: string; background: string; still: string; mode: "pre" | "auto" }

export const backgroundStill = (name: string): string => `/backgrounds/${encodeURIComponent(name)}`;

export const backgroundNameOf = (url: string): string => {
  const path = url.split(/[?#]/)[0] ?? "";
  const last = path.slice(path.lastIndexOf("/") + 1);
  try { return decodeURIComponent(last); } catch { return last; }
};

export const loopModeOf = (story: LoopStory | null | undefined, checkpoint: LoopCheckpoint | null | undefined): LoopMode => {
  const own = checkpoint?.effects?.backdrop?.loop;
  if (own !== undefined) return own;
  return story?.backdrop_defaults?.loop ?? "auto";
};

export function preTargets(story: LoopStory | null | undefined, available: ReadonlySet<string> = new Set()): LoopTarget[] {
  const seen = new Set<string>();
  const targets: LoopTarget[] = [];
  const add = (checkpoint: string, background: string) => {
    if (seen.has(background.toLowerCase())) return;
    seen.add(background.toLowerCase());
    targets.push({ checkpoint, background, still: backgroundStill(background), mode: "pre" });
  };
  for (const checkpoint of story?.checkpoints ?? []) {
    const background = checkpoint.effects?.background?.name?.trim();
    if (!background || loopModeOf(story, checkpoint) !== "pre") continue;
    add(checkpoint.id, background);
    for (const variant of PREP_VARIANTS) {
      const file = variantFileName(background, variant);
      if (available.has(file.toLowerCase())) add(checkpoint.id, file);
    }
  }
  return targets;
}

export const LOOP_MOTION_MIN_SHARE = 0.08;

export function motionShare(rgba: ArrayLike<number>): number {
  let moving = 0, count = 0;
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    count += 1;
    if (rgba[index] > 127 || rgba[index + 1] > 127) moving += 1;
  }
  return count ? moving / count : 0;
}

export const autoLoopWanted = (motion: number | null | undefined): boolean => typeof motion === "number" && motion >= LOOP_MOTION_MIN_SHARE;

export function currentTarget(story: LoopStory | null | undefined, checkpointId: string | null | undefined, still: string | null | undefined, motion: number | null = null,
  available: ReadonlySet<string> = new Set()): LoopTarget | null {
  const url = still?.trim();
  if (!url) return null;
  const checkpoint = story?.checkpoints?.find((entry) => entry.id === checkpointId) ?? null;
  const mode = loopModeOf(story, checkpoint);
  if (mode === false || (mode === "auto" && !autoLoopWanted(motion))) return null;
  if (mode === "pre" && !preTargets(story, available).some((target) => target.background.toLowerCase() === backgroundNameOf(url).toLowerCase())) return null;
  return { checkpoint: checkpoint?.id ?? "", background: backgroundNameOf(url), still: url, mode: mode === "pre" ? "pre" : "auto" };
}

export const loopTargetId = (target: LoopTarget): string => target.still;

export function nextTarget(current: LoopTarget | null, pre: readonly LoopTarget[], settled: ReadonlySet<string>): LoopTarget | null {
  if (current && !settled.has(loopTargetId(current))) return current;
  return pre.find((target) => !settled.has(loopTargetId(target))) ?? null;
}
