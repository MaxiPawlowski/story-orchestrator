import { loreKey, pickLore, type LoreEntry, type LorePick, type LoreScene } from "./lore";

export interface LoreExclusiveCase {
  id: string;
  scene: LoreScene;
  needed: string[];
  candidates: LoreEntry[];
}

export interface LoreExclusiveFloors {
  exclusiveRecall: number;
  recallGapMax: number;
  noiseRatioMax: number;
}

export interface LoreExclusiveArms {
  exclusive: Set<string>;
  keywordForce: Set<string>;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const titleKey = (entry: LoreEntry): string => {
  const at = entry.comment.indexOf(" - ");
  return (at < 0 ? entry.comment : entry.comment.slice(at + 3)).trim();
};

export const mentions = (text: string, entry: LoreEntry): boolean => {
  const key = titleKey(entry);
  return Boolean(key) && new RegExp(`(^|[^\\p{L}\\p{N}])${escape(key)}($|[^\\p{L}\\p{N}])`, "iu").test(text);
};

export function loreArms(entry: LoreExclusiveCase, scored: readonly LorePick[]): LoreExclusiveArms {
  const windowText = entry.scene.window.map((line) => line.text).join("\n");
  const keyword = entry.candidates.filter((candidate) => mentions(windowText, candidate));
  const keywordKeys = new Set(keyword.map(loreKey));
  const picks = pickLore(scored.filter((pick) => !keywordKeys.has(loreKey(pick.entry))), {}).map((pick) => pick.entry);
  const exclusive = new Set([...keyword, ...picks].map(loreKey));
  const active = new Map([...keyword, ...picks].map((candidate) => [loreKey(candidate), candidate]));
  for (let grew = true; grew;) {
    grew = false;
    const text = [...active.values()].map((candidate) => candidate.content).join("\n");
    for (const candidate of entry.candidates) {
      if (active.has(loreKey(candidate)) || !mentions(text, candidate)) continue;
      active.set(loreKey(candidate), candidate);
      grew = true;
    }
  }
  return { exclusive, keywordForce: new Set(active.keys()) };
}

export function scoreLoreExclusive(cases: readonly LoreExclusiveCase[], arms: ReadonlyMap<string, LoreExclusiveArms | null>) {
  let needed = 0, exclusiveHit = 0, forceHit = 0, exclusiveNoise = 0, forceNoise = 0, turns = 0;
  for (const entry of cases) {
    const arm = arms.get(entry.id);
    if (!arm) continue;
    turns += 1;
    const want = new Set(entry.needed);
    needed += want.size;
    exclusiveHit += [...want].filter((key) => arm.exclusive.has(key)).length;
    forceHit += [...want].filter((key) => arm.keywordForce.has(key)).length;
    exclusiveNoise += [...arm.exclusive].filter((key) => !want.has(key)).length;
    forceNoise += [...arm.keywordForce].filter((key) => !want.has(key)).length;
  }
  const exclusiveRecall = needed ? exclusiveHit / needed : 0;
  const keywordForceRecall = needed ? forceHit / needed : 0;
  const exclusiveNoisePerTurn = turns ? exclusiveNoise / turns : 0;
  const keywordForceNoisePerTurn = turns ? forceNoise / turns : 0;
  return {
    turns, needed, exclusiveHit, forceHit, exclusiveRecall, keywordForceRecall, exclusiveNoisePerTurn, keywordForceNoisePerTurn,
    noiseRatio: keywordForceNoisePerTurn ? exclusiveNoisePerTurn / keywordForceNoisePerTurn : exclusiveNoisePerTurn ? Infinity : 0,
    unanswered: cases.length - turns,
  };
}

export const loreExclusivePasses = (score: ReturnType<typeof scoreLoreExclusive>, floors: LoreExclusiveFloors): boolean =>
  score.exclusiveRecall >= floors.exclusiveRecall && score.exclusiveRecall >= score.keywordForceRecall - floors.recallGapMax && score.noiseRatio <= floors.noiseRatioMax;
