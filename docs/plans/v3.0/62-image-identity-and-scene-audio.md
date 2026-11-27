# v3.0 62 — Image identity tags, art direction, blink swaps, scene audio

Status 2026-11-15: PLANNED, docs only, not scheduled. Images on hold except backgrounds (owner 2026-10-15/11-08), so F1-F3 wait
for the owner to reopen the image track. H1 is independent.

Source: `56-harvest-2026-11-15.md` §F1-F3, §H1. Reports: `ult-generation.md` P1-P2, `notsosillynotsoimages.md` P1,
`autoexpress.md` (Emotica) P1.

## Rows

### F1 Booru tagger drafts identity tags from a reference picture (3/M)

- On local ComfyUI (a WD-style tagger node, model download needs the owner's OK and the space check):
  1. Tag a pack look's reference picture.
  2. Propose `tagsByFamily` / `traits` for the author to confirm, as a create-only card. Never applied automatically.
- Later (F1b), the same tagger checks hair and eye tags on finished single-character pictures, as a judge-free identity check
  in image QA.
- Goes through the GPU broker. Never from lanes (no ComfyUI from lanes rule).

### F2 Per-chat art direction in prose (2/S)

- A per-chat text field (Images & stage, `#so-image-chat`) the image director reads as direction ("muted watercolour, overcast").
  The field exists: `#so-image-chat-direction` (`image/ImageChatPrefs.tsx:56-58`, split into tags at `image/routing.ts:64`).
  The row is the director reading it as prose (65 S8).
- Today `extraPositive` only appends tags, and the Qwen route ignores it.
- The director prompt gets one line. Rate on the image pilot before switching on.

### F3 Live head swaps expressions under a blink (2/S)

- `sprites/liveHead/drawn.ts:240` cross-fades expression art.
- Instead, swap while the eyes are shut in the next blink, forcing one within 300 ms if none is due.
- Pure timing change.
- Storybook story; reduced motion keeps the instant swap.

### H1 Scene audio from our own `<audio>` element (2/M)

- An authored `effects.audio` (loop or one-shot, story asset URL, same-origin only) plays from one `<audio>` element we own in
  `#so-panels-root`.
- It applies at a boundary like `effects.background` and stops on leave and on rollback to before it.
- A device switch with volume (Display, This device chip). Off under the browser's autoplay block until the first player
  gesture.
- The past verdict was "no host seam"; that no longer holds because we own the element.
- No ST audio extension is touched.

## Gates

- `npm run gates:quick` per row; `npm run gates` to close.
- F1/F2: the image pilot journey (GPU window, owner-gated).
- F3: Storybook play.
- H1: a no-model lane scenario (boundary applies, rollback stops), with media off in lanes except a local asset.

## Order, size

- H1 any time.
- F2 → F3 → F1 when the image track reopens.

## Unresolved questions

- Reopen the image track for F1-F3, or keep them parked with the other held image work?
- H1: wanted, given the "less chrome" lens?

## Harvest 2026-11-27 input (64 §G, §F; held with F1-F3)

- F4 (64 G1) count-noun names in text-encoded image prompts ("girl1 … [/name]") instead of names or one flat tag list (3/S).
  Ours: `image/visualPlan.ts:28-33`, `image/prompt.ts:77-78`.
- F1 refinements (64 G2): prefer `wd-eva02-large-tagger-v3` and keep only tags both taggers agree on; the model may answer
  `[EMPTY]`; a text-only variant from the card plus a `Public appearance:` lore line.
- F5 (64 G3) the image director sees the chat's last 2-3 pictures (caption, shot, aspect) (2/S). Rate with F2.
- F6 (64 G4) the ledger's `outfit_disguise` (resting filter) overrides card clothing in SDXL tags (`image/prompt.ts:71,73`) (2/S).
- F7 (64 F7) relative stature per cast member on the stage, `roster[].stage.stature` (2/S). Re-read `sprites/direction.ts`
  before building: the cited lines are `frameSlice`.
- Parked by the owner 2026-11-27: the player's persona on the sprite stage (64 G5).
- H1: stop a stale play on a track change, "tap to play" when autoplay is blocked, stop on `pagehide` (echocore P2). It is a
  host effect: through `EffectsApplier.withLedger` (65 I12).

## Decisions 2026-11-27 (decided by Claude for the owner; 65 §3)

- H1 scene audio: the owner said no for now. Parked.
