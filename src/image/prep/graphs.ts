import type { PrepModels } from "./demand";

export const PREP_STEPS = 25;
export const PLACE_SIZE = { width: 1216, height: 832 } as const;
export const FOCUS_SIZE = { width: 1024, height: 1024 } as const;
const NEGATIVE = "text, watermark, people, characters, different place, different layout";

type Node = { class_type: string; inputs: Record<string, unknown> };
const node = (class_type: string, inputs: Record<string, unknown>): Node => ({ class_type, inputs });

const loaders = (models: PrepModels): Record<string, Node> => ({
  2: node("UNETLoader", { unet_name: models.diffusion, weight_dtype: "default" }),
  3: node("QwenImage21Cache", { model: ["2", 0], device: "auto", dtype: "default" }),
  4: node("CLIPLoader", { clip_name: models.encoder, type: "qwen_image", device: "default" }),
  5: node("VAELoader", { vae_name: models.vae }),
});

const sampler = (seed: number, latent: [string, number]): Node => node("KSampler", { model: ["3", 0], seed, steps: PREP_STEPS, cfg: 1, sampler_name: "euler", scheduler: "simple",
  positive: ["6", 0], negative: ["6", 1], latent_image: latent, denoise: 1 });

export const prepSeed = (key: string): number => Number.parseInt(key.slice(0, 8), 16) % 2147483647;

export function textToImageGraph(models: PrepModels, prompt: string, key: string, size: { width: number; height: number }, attempt = 0): Record<string, Node> {
  return {
    ...loaders(models),
    6: node("TextEncodeQwenImage21", { clip: ["4", 0], prompt, negative_prompt: NEGATIVE, vae: ["5", 0], resolution: 1024 }),
    10: node("EmptySD3LatentImage", { width: size.width, height: size.height, batch_size: 1 }),
    7: sampler(prepSeed(key) + attempt, ["10", 0]),
    8: node("VAEDecode", { samples: ["7", 0], vae: ["5", 0] }),
    9: node("SaveImage", { filename_prefix: `so_prep_${key}`, images: ["8", 0] }),
  };
}

export function editImageGraph(models: PrepModels, reference: string, instruction: string, key: string, size: { width: number; height: number }, attempt = 0): Record<string, Node> {
  return {
    ...loaders(models),
    1: node("LoadImage", { image: reference }),
    6: node("TextEncodeQwenImage21", { clip: ["4", 0], prompt: instruction, negative_prompt: NEGATIVE, vae: ["5", 0], resolution: 1024, "images.image_1": ["1", 0] }),
    7: sampler(prepSeed(key) + attempt, ["6", 2]),
    8: node("VAEDecode", { samples: ["7", 0], vae: ["5", 0] }),
    11: node("ImageScale", { image: ["8", 0], upscale_method: "lanczos", width: size.width, height: size.height, crop: "center" }),
    9: node("SaveImage", { filename_prefix: `so_prep_${key}`, images: ["11", 0] }),
  };
}

const GRADES = {
  night: { color: 0x6e7daa, mode: "multiply", blend: 0.85, brightness: 0.95, contrast: 1.12 },
  dusk: { color: 0xff9a50, mode: "soft_light", blend: 0.55, brightness: 0.93, contrast: 1.03 },
} as const;

export type GradeVariant = keyof typeof GRADES;

export const gradeable = (variant: string | undefined): variant is GradeVariant => variant === "night" || variant === "dusk";

export function gradeImageGraph(reference: { name: string; width: number; height: number }, variant: GradeVariant, key: string): Record<string, Node> {
  const grade = GRADES[variant];
  return {
    1: node("LoadImage", { image: reference.name }),
    2: node("EmptyImage", { width: reference.width, height: reference.height, batch_size: 1, color: grade.color }),
    3: node("ImageBlend", { image1: ["1", 0], image2: ["2", 0], blend_factor: grade.blend, blend_mode: grade.mode }),
    4: node("AdjustBrightness", { images: ["3", 0], factor: grade.brightness }),
    5: node("AdjustContrast", { images: ["4", 0], factor: grade.contrast }),
    9: node("SaveImage", { filename_prefix: `so_prep_${key}`, images: ["5", 0] }),
  };
}
