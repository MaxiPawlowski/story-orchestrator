import fs from "node:fs/promises";
import path from "node:path";
import { editGraph } from "../../src/sprites/builder/recipes.ts";
import { buildLoopGraph, LOOP_SHAPES } from "../../src/backdrop/loops/workflow.ts";
import { loopPrompt } from "../../src/backdrop/loops/prompt.ts";

const usage = "usage: node <bundle> <comfy url> <out dir>   (bundle: esbuild scripts/remote/comfySmoke.mts --bundle --platform=node --format=esm --outfile=<bundle>)";
const [comfy, outDir] = process.argv.slice(2);
if (!comfy || !outDir) throw new Error(usage);

type Graph = Record<string, unknown>;
type Output = { filename: string; subfolder: string; type: string };

const QWEN_2512 = { unet: "qwen_image_2512_fp8_e4m3fn.safetensors", clip: "qwen_2.5_vl_7b_fp8_scaled.safetensors", vae: "qwen_image_vae.safetensors" };
const QWEN_21 = { diffusion: "qwen_image_2.1_int8_convrot.safetensors", encoder: "qwen3vl_8b_int8_convrot.safetensors", vae: "qwen_image_2.1_vae_bf16.safetensors" };
const SCENE = "a quiet lakeside village at dusk, wooden houses, lanterns, calm water, forest behind, anime background art";

const fingerprint = (name: string) => ({ name, bytes: 0, sha256: "" }) as never;

function baseStill(seed: number): Graph {
  const node = (class_type: string, inputs: Record<string, unknown>) => ({ class_type, inputs });
  return {
    "1": node("UNETLoader", { unet_name: QWEN_2512.unet, weight_dtype: "default" }),
    "2": node("CLIPLoader", { clip_name: QWEN_2512.clip, type: "qwen_image", device: "default" }),
    "3": node("VAELoader", { vae_name: QWEN_2512.vae }),
    "4": node("ModelSamplingAuraFlow", { model: ["1", 0], shift: 3.1 }),
    "5": node("CLIPTextEncode", { clip: ["2", 0], text: SCENE }),
    "6": node("CLIPTextEncode", { clip: ["2", 0], text: "text, watermark, people, blurry, lowres" }),
    "7": node("EmptySD3LatentImage", { width: 1344, height: 768, batch_size: 1 }),
    "8": node("KSampler", { model: ["4", 0], positive: ["5", 0], negative: ["6", 0], latent_image: ["7", 0], seed, steps: 30, cfg: 4, sampler_name: "euler", scheduler: "simple", denoise: 1 }),
    "9": node("VAEDecode", { samples: ["8", 0], vae: ["3", 0] }),
    "10": node("SaveImage", { images: ["9", 0], filename_prefix: "so-vast-smoke/base2512" }),
  };
}

async function call(route: string, init?: RequestInit): Promise<any> {
  const response = await fetch(new URL(route, comfy), init);
  const text = await response.text();
  if (!response.ok) throw new Error(`${route} ${response.status}: ${text.slice(0, 600)}`);
  return text ? JSON.parse(text) : null;
}

async function run(label: string, graph: Graph): Promise<{ label: string; seconds: number; outputs: Output[] }> {
  const started = Date.now();
  const { prompt_id: id } = await call("/prompt", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: graph, client_id: "so-vast-smoke" }) });
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const entry = (await call(`/history/${id}`))?.[id];
    if (!entry) continue;
    if (entry.status?.status_str === "error") throw new Error(`${label}: ${JSON.stringify(entry.status.messages).slice(0, 800)}`);
    if (!entry.status?.completed) continue;
    const outputs = Object.values(entry.outputs ?? {}).flatMap((out: any) => [...(out.images ?? []), ...(out.videos ?? []), ...(out.gifs ?? [])]).filter((o: any) => typeof o?.filename === "string") as Output[];
    const seconds = (Date.now() - started) / 1000;
    console.log(`${label}: ${seconds.toFixed(1)} s, ${outputs.map((o) => o.filename).join(", ")}`);
    return { label, seconds, outputs };
  }
}

async function download(output: Output): Promise<Buffer> {
  const url = new URL("/view", comfy);
  url.search = new URLSearchParams(output).toString();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`view ${output.filename} ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(path.join(outDir, output.filename), bytes);
  return bytes;
}

async function upload(name: string, bytes: Buffer): Promise<string> {
  const form = new FormData();
  form.append("image", new Blob([bytes], { type: "image/png" }), name);
  form.append("overwrite", "true");
  return (await call("/upload/image", { method: "POST", body: form })).name;
}

await fs.mkdir(outDir, { recursive: true });
const stats = await call("/system_stats");
console.log(`comfyui ${stats.system?.comfyui_version}; ${stats.devices?.map((d: any) => `${d.name} ${Math.round(d.vram_total / 1048576)} MiB`).join(", ")}`);
const seed = 1234;
const base = await run("qwen 2512 base still (t2i, 1344x768, 30 steps)", baseStill(seed));
const baseBytes = await download(base.outputs[0]);
const reference = await upload("so-vast-smoke-base.png", baseBytes);
const edit = await run("qwen 2.1 still (product editGraph, 1024, 20 steps)", editGraph({
  models: { diffusion: fingerprint(QWEN_21.diffusion), encoder: fingerprint(QWEN_21.encoder), vae: fingerprint(QWEN_21.vae) },
  steps: 20, seed, reference, instruction: "Keep the same place and style; make it night with the lanterns lit and stars in the sky.",
}));
for (const output of edit.outputs) await download(output);
const shape = LOOP_SHAPES.lite;
const fit = await run(`fit the still to ${shape.width}x${shape.height} (host.ts crops in the browser)`, {
  "1": { class_type: "LoadImage", inputs: { image: reference } },
  "2": { class_type: "ImageScale", inputs: { image: ["1", 0], upscale_method: "lanczos", width: shape.width, height: shape.height, crop: "center" } },
  "3": { class_type: "SaveImage", inputs: { images: ["2", 0], filename_prefix: "so-vast-smoke/loop-still" } },
});
const still = await upload("so-vast-smoke-loop-still.png", await download(fit.outputs[0]));
const loop = await run("wan 2.2 loop (product buildLoopGraph, lite 672x384, 29 frames)", buildLoopGraph({ image: still, prompt: loopPrompt(SCENE), key: "vastsmoke", seed, shape }));
for (const output of loop.outputs) await download(output);
await fs.writeFile(path.join(outDir, "timings.json"), JSON.stringify({ comfy, at: new Date().toISOString(), runs: [base, edit, fit, loop] }, null, 2));
