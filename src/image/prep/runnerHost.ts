import type { RunOwnership } from "@runtime/runToken";
import { comfyDiscover, comfyReference } from "@services/stHost/media";
import { closeImageBurst, controlGpu, openImageBurst, releaseGpu, reserveGpu } from "@services/stHost/gpuBroker";
import { preparedPresence, promotePrepared, readPrepLedger, renderPrepared, writePrepLedger } from "@services/stHost/prepFiles";
import { harnessListed, listBackgrounds, profileExists } from "@services/STAPI";
import { sendHarnessRequest } from "@services/stHost/harness";
import { compactHarnessImages } from "@utils/harnessImages";
import { resolveRoute } from "@runtime/passProfiles";
import { getGlobalSettings } from "@runtime/settingsStore";
import { busyWork } from "@runtime/busy";
import { log } from "@utils/log";
import { discoveredSceneRecipe } from "../castScene";
import { hostGenerating, leaseOutsideTurns } from "../../sprites/builder/textPriority";
import { buildDemand, installedIndex, type DemandStory, type PrepItem, type PrepModels } from "./demand";
import { criticBatchPrompt, criticPrompt, readVerdict, readVerdicts, UNRATED, type CriticEntry, type CriticVerdict } from "./critic";
import { destinationFor, runPrep, type PrepProgress } from "./runner";

export interface PrepPlan { models: PrepModels; items: PrepItem[]; done: Set<string> }

export async function planPrep(story: DemandStory, signal?: AbortSignal): Promise<PrepPlan> {
  const recipe = discoveredSceneRecipe(await comfyDiscover(signal));
  if (!recipe) throw new Error("ComfyUI has no single Qwen 2.1 model trio installed, so the story cannot be prepared.");
  const models = { diffusion: recipe.models.diffusion, encoder: recipe.models.encoder, vae: recipe.models.vae };
  const items = buildDemand(story, models, installedIndex(listBackgrounds()));
  const [ledger, presence] = await Promise.all([readPrepLedger(story.id ?? "story", signal), preparedPresence(items.map(destinationFor), signal)]);
  const present = new Set(presence.filter((row) => row.exists && row.owned).map((row) => row.file.toLowerCase()));
  const done = new Set(items.filter((item) => ledger[item.id]?.key === item.key && ledger[item.id]?.status === "done" && present.has(item.file.toLowerCase())).map((item) => item.id));
  return { models, items, done };
}

const asPng = async (url: string, signal: AbortSignal): Promise<{ data: string; width: number; height: number }> => {
  const blob = await (await fetch(url, { signal })).blob();
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot read the background picture.");
    context.drawImage(bitmap, 0, 0);
    return { data: canvas.toDataURL("image/png").split(",")[1] ?? "", width: bitmap.width, height: bitmap.height };
  } finally { bitmap.close(); }
};

const pictures = async (entries: CriticEntry[], signal: AbortSignal) => compactHarnessImages(await Promise.all(entries
  .flatMap(({ candidateUrl, baseUrl }) => [...(baseUrl ? [baseUrl] : []), candidateUrl])
  .map(async (url) => ({ data: (await asPng(url, signal)).data, mime: "image/png" }))));

const critic = async (entries: CriticEntry[], signal: AbortSignal): Promise<CriticVerdict[]> => {
  const resolved = resolveRoute(getGlobalSettings().extraction, "authoring", profileExists, harnessListed);
  const route = resolved.ok ? resolved.route : null;
  if (!route || route.kind !== "harness") return entries.map(() => UNRATED);
  const ask = async (batch: CriticEntry[], prompt: string) => sendHarnessRequest({ harness: route.harness, model: route.model, role: "authoring", prompt,
    images: await pictures(batch, signal), maxOutputChars: 4000, timeoutMs: 300_000, signal });
  if (entries.length > 1) {
    const reply = await ask(entries, criticBatchPrompt(entries));
    const verdicts = reply.ok ? readVerdicts(reply.text, entries.length) : null;
    if (verdicts) return verdicts;
    log.warn("Prepare story: the batch check was unreadable, checking one by one", reply.ok ? reply.text.slice(0, 200) : reply.message);
  }
  const single: CriticVerdict[] = [];
  for (const entry of entries) {
    const reply = await ask([entry], criticPrompt(entry.item));
    if (!reply.ok) log.warn("Prepare story: the picture critic did not answer", reply.message);
    single.push(reply.ok ? readVerdict(reply.text) ?? UNRATED : UNRATED);
  }
  return single;
};

export async function startPrep(story: DemandStory, plan: PrepPlan, ownership: RunOwnership, signal: AbortSignal, onProgress: (progress: PrepProgress) => void): Promise<PrepProgress> {
  if (await hostGenerating()) throw new Error("A reply is being written. Prepare the story when the chat is quiet.");
  const token = ownership.mint();
  const storyId = story.id ?? "story";
  const todo = plan.items.filter((item) => !plan.done.has(item.id)).length;
  const unload = await controlGpu("unload");
  if (!unload.ok) log.warn("Prepare story: the text model stays loaded", unload.reason);
  const burst = await openImageBurst({ count: Math.max(1, todo), kind: "prep" });
  const busy = busyWork.begin("image", token.chatId);
  try {
    const ledger = await readPrepLedger(storyId, signal);
    const present = new Set(plan.items.filter((item) => plan.done.has(item.id)).map((item) => item.file.toLowerCase()));
    return await runPrep({
      items: plan.items, models: plan.models, ledger, present,
      writeRow: async (id, row) => {
        if (!ownership.check(token).ok) return false;
        const result = await writePrepLedger(storyId, { [id]: row });
        if (!result.ok) log.warn("Prepare story: ledger write failed", result.reason);
        return result.ok;
      },
      render: async (key, graph, dest, renderSignal) => {
        const lease = await leaseOutsideTurns({ acquire: () => reserveGpu({ signal: renderSignal, foreground: true, workflowKey: `so-prep:${dest.kind}`, width: 1216, height: 1024,
          modelFiles: [{ kind: "diffusionModels", name: plan.models.diffusion }, { kind: "textEncoders", name: plan.models.encoder }, { kind: "vaes", name: plan.models.vae }] }),
          release: async (held) => { if (held.lease) await releaseGpu(held.lease); }, loud: hostGenerating, sleep: () => new Promise((resolve) => setTimeout(resolve, 500)), signal: renderSignal });
        try { return await renderPrepared(key, graph, dest, renderSignal); }
        finally { if (lease.lease) await releaseGpu(lease.lease); }
      },
      promote: promotePrepared,
      reference: async (url, refSignal) => {
        const png = await asPng(url, refSignal);
        return { name: await comfyReference(png.data, refSignal), width: png.width, height: png.height };
      },
      critic, stillOwned: () => ownership.check(token).ok, onProgress,
    }, signal);
  } finally {
    busy.end();
    const closed = await closeImageBurst(burst.ok ? burst.burst : null);
    if (!closed.ok) log.warn(closed.reason);
    const restored = await controlGpu("automatic");
    if (!restored.ok) log.warn("Prepare story: the text model was not handed back to automatic", restored.reason);
  }
}
