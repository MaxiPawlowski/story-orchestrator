import type { PrepItem } from "./demand";

export interface CriticVerdict { ok: boolean; problems: string[]; rated: boolean }

const CHECKS: Record<PrepItem["flow"], string[]> = {
  place: ["it is a background with no people or characters", "nothing is broken, garbled or melted", "no text, letters or watermark", "it matches the description"],
  variant: ["image 2 shows the same place as image 1 (same layout, landmarks and camera angle)",
    "no new buildings, people, creatures or large objects were added (small new lights such as candles, lanterns or lit windows are fine)",
    "the change asked for is clearly visible", "weather does not fall indoors", "no text or watermark"],
  focus: ["it shows the described object or detail as the clear subject", "no people", "no text, letters or watermark unless the description asks for writing", "nothing garbled or melted"],
};

export const criticPrompt = (item: PrepItem): string => [
  `You check a picture made for a visual novel before it is used. ${item.flow === "variant" ? "Image 1 is the original place, image 2 the changed version." : "One image is attached."}`,
  `What was asked: ${item.prompt}`,
  "Pass it only if all of these hold:",
  ...CHECKS[item.flow].map((check, index) => `${index + 1}. ${check}`),
  "Do not judge taste or style. Answer with JSON only: {\"ok\": true, \"problems\": []} or {\"ok\": false, \"problems\": [\"short reason\"]}.",
].join("\n");

export interface CriticEntry { item: PrepItem; candidateUrl: string; baseUrl: string | null }

export function criticBatchPrompt(entries: ReadonlyArray<Pick<CriticEntry, "item" | "baseUrl">>): string {
  let image = 0;
  const parts = entries.map(({ item, baseUrl }, index) => {
    const images = baseUrl ? `images ${image + 1} (original place) and ${image + 2} (changed version)` : `image ${image + 1}`;
    image += baseUrl ? 2 : 1;
    return [`Picture ${index + 1}: ${images}. What was asked: ${item.prompt}`, ...CHECKS[item.flow].map((check, at) => `  ${at + 1}. ${check}`)].join("\n");
  });
  return [
    `You check ${entries.length} pictures made for a visual novel before they are used. Judge each picture only against its own checks.`,
    ...parts,
    "Do not judge taste or style. Answer with a JSON array only, one entry per picture in order: [{\"ok\": true, \"problems\": []}, {\"ok\": false, \"problems\": [\"short reason\"]}].",
  ].join("\n\n");
}

const verdictOf = (raw: { ok?: unknown; problems?: unknown }): CriticVerdict | null => {
  if (typeof raw.ok !== "boolean") return null;
  const problems = Array.isArray(raw.problems) ? raw.problems.filter((entry): entry is string => typeof entry === "string").map((entry) => entry.slice(0, 160)).slice(0, 5) : [];
  return { ok: raw.ok && problems.length === 0, problems, rated: true };
};

export const readVerdicts = (text: string, count: number): CriticVerdict[] | null => {
  const match = /\[[\s\S]*\]/.exec(text);
  if (!match) return null;
  try {
    const raw: unknown = JSON.parse(match[0]);
    if (!Array.isArray(raw) || raw.length !== count) return null;
    const verdicts = raw.map((entry) => (entry && typeof entry === "object" ? verdictOf(entry as { ok?: unknown; problems?: unknown }) : null));
    return verdicts.every((entry): entry is CriticVerdict => entry !== null) ? verdicts : null;
  } catch { return null; }
};

export const readVerdict = (text: string): CriticVerdict | null => {
  const match = /\{[\s\S]*\}/.exec(text);
  if (!match) return null;
  try {
    return verdictOf(JSON.parse(match[0]) as { ok?: unknown; problems?: unknown });
  } catch { return null; }
};

export const UNRATED: CriticVerdict = { ok: true, problems: [], rated: false };
