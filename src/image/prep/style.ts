export const PREP_STYLE_REV = 1;

export const PLACE_STYLE = "light novel illustration background art, refined modern anime background painting, soft cinematic lighting, clean detailed environment, "
  + "rich harmonious colors, wide establishing shot, no people, no characters";

export const FOCUS_STYLE = "light novel illustration, refined modern anime art, close-up detail shot of a single object, soft cinematic lighting, shallow depth of field, "
  + "rich harmonious colors, polished soft shading, no people, no text";

export const PREP_VARIANTS = ["night", "dusk", "rain", "snow", "fog"] as const;
export type PrepVariant = (typeof PREP_VARIANTS)[number];

export const OUTDOOR_ONLY: ReadonlySet<PrepVariant> = new Set(["rain", "snow", "fog"]);

const CHANGES: Record<PrepVariant, string> = {
  night: "the time of day to night: dark blue night sky, deep shadows, warm light from lamps, candles and windows",
  dusk: "the time of day to golden hour: low warm sunlight, long soft shadows, orange and pink sky",
  rain: "the weather to heavy rain: falling rain streaks, wet glossy surfaces, puddles, grey overcast light",
  snow: "the season to winter: snow covering the ground and every surface, falling snowflakes, cold pale light",
  fog: "the weather to thick fog: soft grey mist filling the distance, muted colors, diffuse light",
};

export const placePrompt = (prompt: string): string => `${PLACE_STYLE}. ${prompt.trim()}.`;

export const focusPrompt = (prompt: string): string => `${FOCUS_STYLE}. ${prompt.trim()}.`;

export const variantInstruction = (variant: PrepVariant): string =>
  "Same image, same place, same camera angle, framing, composition, architecture and objects. "
  + `Change only ${CHANGES[variant]}. Do not add any new object, building, light post or person. Keep the same art style.`;
