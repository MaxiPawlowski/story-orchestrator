import { getGlobalSettings, setGlobalSettings } from "@runtime/settingsStore";
import type { RunGuard, RunOwnership } from "@runtime/runToken";
import { spriteFileFingerprint, saveGeneratedSprite } from "@services/stHost/media";
import { spriteVisualCardPresent } from "@services/stHost/sprites";
import { contentHash } from "./builder/recipes";
import { decodeImage, encodeImage, pixelFingerprint } from "./builder/images";
import { validateBox, type HeadBox } from "./builder/pixels";
import { VisualPreparation } from "./visualPreparation";
import { visualRoot, publishVisualLook, lookSignature, type VisualAsset, type VisualManifest } from "./visualManifest";
import { visualSourceAccepted } from "./visualChanges";
import { bustBox } from "./builder/headBox";
import { VisualFreshness } from "./visualFreshness";
import { forgetStaleArtwork } from "@runtime/artworkHealth";

export async function cardFingerprint(path: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const image = await decodeImage(path);
  signal.throwIfAborted();
  return pixelFingerprint(image);
}

export async function visualSourceFresh(source: VisualManifest, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted();
  if (!spriteVisualCardPresent(source.character, source.card.path)) return false;
  const [card, base, bust] = await Promise.all([cardFingerprint(source.card.path, signal),
    spriteFileFingerprint(source.base.path, signal), spriteFileFingerprint(source.bust.path, signal)]);
  signal.throwIfAborted();
  return card === source.card.sha256 && base === source.base.sha256 && bust === source.bust.sha256;
}

export async function verifyVisualSource(source: VisualManifest, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (!spriteVisualCardPresent(source.character, source.card.path)) throw new Error("The prepared character card is missing or was replaced.");
  if (!(await visualSourceFresh(source, signal))) throw new Error("Prepared artwork changed. Review presentation again.");
}

export const artworkFreshness = new VisualFreshness(visualSourceFresh);

export async function cropBust(path: string, box: HeadBox, signal: AbortSignal): Promise<{ data: string; sha256: string }> {
  signal.throwIfAborted();
  const image = await decodeImage(path); validateBox(image, box);
  box = bustBox(image, box);
  signal.throwIfAborted();
  const pixels = new Uint8ClampedArray(box.width * box.height * 4);
  for (let y = 0; y < box.height; y += 1) pixels.set(image.data.subarray(((box.y + y) * image.width + box.x) * 4, ((box.y + y) * image.width + box.x + box.width) * 4), y * box.width * 4);
  const data = encodeImage({ width: box.width, height: box.height, data: pixels });
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  return { data, sha256: await contentHash(bytes) };
}

export function createVisualPreparation(ownership: RunOwnership): VisualPreparation {
  return new VisualPreparation({
    ownership, read: (character) => getGlobalSettings().sprites.visualSources[character], present: spriteVisualCardPresent,
    fingerprint: spriteFileFingerprint, cardFingerprint,
    hash: (value) => contentHash(new TextEncoder().encode(value)),
    crop: cropBust,
    save: async (review, signal) => {
      signal.throwIfAborted();
      const recipe = { id: "visual-bust-crop", version: 1 };
      const saved = await saveGeneratedSprite({ character: review.input.character, set: `visual_${review.key.slice(0, 16)}`, label: "bust",
        data: review.data, key: review.key, recipe, qa: { ok: true, authorReviewed: true },
        inputs: { base: review.input.base.sha256, box: review.input.box }, signal });
      if (!saved.ok) throw new Error(saved.reason);
      return { path: saved.path, sha256: saved.sha256, key: review.key, recipe };
    },
    commit: (source, run) => {
      if (!run.stillOwns()) throw new Error("The draft changed before this source could be accepted.");
      const settings = getGlobalSettings().sprites;
      setGlobalSettings({ sprites: { visualSources: { ...settings.visualSources, [source.character]: source } } });
      forgetStaleArtwork(source.character);
      visualSourceAccepted();
    },
  });
}

export function publishDerivedVisual(run: Pick<RunGuard, "stillOwns">, character: string, root: string, set: string, fields: Record<string, string>, base: VisualAsset): void {
  if (!run.stillOwns()) throw new Error("The story changed before this look could be published.");
  const settings = getGlobalSettings().sprites, source = settings.visualSources[character];
  if (!source) return;
  if (!spriteVisualCardPresent(character, source.card.path)) throw new Error("The prepared card is no longer installed.");
  const next = publishVisualLook(source, root, set, lookSignature(fields), base);
  setGlobalSettings({ sprites: { visualSources: { ...settings.visualSources, [character]: next } } });
}

export const sourceStillCurrent = (source: VisualManifest): boolean => {
  const current = getGlobalSettings().sprites.visualSources[source.character];
  return !!current && visualRoot(current) === visualRoot(source) && spriteVisualCardPresent(source.character, source.card.path);
};
