import type { PrepItem } from "./demand";

export interface CriticVerdict { ok: boolean; problems: string[]; rated: boolean }

const CHECKS: Record<PrepItem["flow"], string[]> = {
  place: ["it is a background with no people or characters", "nothing is broken, garbled or melted", "no text, letters or watermark", "it matches the description"],
  variant: ["image 2 shows the same place as image 1 (same layout, landmarks and camera angle)", "nothing new was added (no new buildings, lamps, objects or people)",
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

export const readVerdict = (text: string): CriticVerdict | null => {
  const match = /\{[\s\S]*\}/.exec(text);
  if (!match) return null;
  try {
    const raw = JSON.parse(match[0]) as { ok?: unknown; problems?: unknown };
    if (typeof raw.ok !== "boolean") return null;
    const problems = Array.isArray(raw.problems) ? raw.problems.filter((entry): entry is string => typeof entry === "string").map((entry) => entry.slice(0, 160)).slice(0, 5) : [];
    return { ok: raw.ok && problems.length === 0, problems, rated: true };
  } catch { return null; }
};

export const UNRATED: CriticVerdict = { ok: true, problems: [], rated: false };
