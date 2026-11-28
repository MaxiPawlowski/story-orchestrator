# Ult_generation — 2026-11-15 harvest

meta: https://github.com/wetlabac/Ult_Generation · HEAD `b964907`, new repo (5 files) · **MIT** (credits DeepGHS + Image-gen-kazuma) ·
SECURITY.md verdict CLEAR · read: README, manifest, `index.js` (499 lines, whole) · no prior review.

## What it is

A camera button with three actions on a user-set ComfyUI: (1) upload a reference image, run `ImgUtilsDeepGelbooru`
(comfyui-imgutils) and paste the Danbooru tags into the chat input; (2) the same, then generate a "variation" from those tags;
(3) plain text-to-image. The checkpoint is picked in settings; the LoRA is found by matching the open character's name against
ComfyUI's LoRA list. Results are saved through `saveBase64AsFile` and posted as a system row with `extra.media`. A small,
single-character, NSFW-oriented tool; the one idea of interest for SO is **tagging from a reference image**.

## How it works

- Tag workflow (`index.js:12-24`): `LoadImage` → `ImgUtilsDeepGelbooru {general_threshold 0.5, character_threshold 0.5,
  drop_overlap false}` → `PreviewAny`; reference uploaded via ComfyUI `/upload/image` (`:115-128`), polled through `/history/<id>`
  (`:146-161`). Tags read back by collecting every string in the outputs and keeping the one with the most commas (`extractTags`,
  `:163-180`): a heuristic, because `PreviewAny` output shape is not fixed.
- Node and model discovery from `/object_info/<node>` combo inputs (`getNodeInfo`/`getComboOptions`, `:54-83`).
- LoRA by name (`findLoraForCharacter`, `:95-108`): NFKC, lower case, letters/digits only; exact match, then prefix; refuses on 0 or
  2+ matches. The LoRA filename is reused as the trigger word (`:110-113`).
- Variation graph (`:196-212`): SD1/SDXL txt2img, LoRA 0.8/0.8, `Math.random` seed, denoise 1; hard-coded explicit positive prefix
  (`:198`). Not an img2img variation: only the tags carry over.
- In-chat insert (`:225-288`): `saveBase64AsFile` then push `{is_system: true, extra: {media, media_display: "gallery", inline_image:
  false}}`, `saveChat()`, `addOneMessage`. No chat-id check across the awaits.

## Patterns for SO

### P1. Tag a reference image to draft an identity pack's `tagsByFamily` / `traits` — feature · image (20 visual bridge) · absent · value 3 · effort M
What: a booru tagger turns a picture into identity tags. Their evidence: `index.js:12-24,163-180`. Our state: identity tags come only
from the authored pack (`src/sprites/packs/pack.ts:27,163` `tagsByFamily`, `traits`; consumed by `src/sprites/packs/scene.ts:47,63` and
pinned in `src/image/visualPlan.ts:14-32`). Nothing in `src/` tags an image (grep `tagger|wd14|deepgelbooru|interrogat|imgutils`: none).
Fit: author-only Studio action on a pack look's base image (or a sprite builder's accepted base); output is a **proposal** the author
edits and confirms, never written silently; family `default` only (Qwen route ignores tags, SDXL route uses them). Run through the
existing ComfyUI path (`src/services/stHost/media.ts` + media plugin) behind node discovery (`comfyDiscover` already lists nodes; the
tagger node absent = control hidden with a reason). Keep only identity-stable categories (hair colour/length/style, eye colour,
marks, species features) and drop pose/expression/framing/clothing/background tags by a fixed allow-list: the same split our prompt
already draws between identity and current look. Downloads (the tagger model) need the owner's OK (AGENTS.md). Sketch:
`image/tagReference.ts` (pure filter + ranker over `{tag, score, category}`), host call in `image/runtime.ts` style, Studio button on
the pack/look card.

### P2. Same tagger as a judge-free identity check on rendered pictures — test-idea · image QA · absent · value 2 · effort S (after P1)
What: tag the output, compare hair/eye/mark tags with the subject's pinned identity tags; a contradiction (e.g. `blue_eyes` vs
pinned `green_eyes`) is a finding on the picture's record and a reason to offer Redo. Our state: pack QA is authored metadata
(`pack.ts:13-19` `qa.status`), no post-render check. Only for single-subject pictures (a tagger cannot attribute tags to one of two
people). Measure agreement on the campaign's existing accepted pictures before using it for anything but an author note.

### P3. LoRA by character name — feature · image · deliberately deferred · value 1
`index.js:95-108`. 20-visual-bridge §7 stage 6 keeps LoRAs "only after a demonstrated remaining gap"; per-chat LoRAs already exist
(`src/image/routing.ts:46-53`). Their exact-then-prefix, refuse-on-ambiguity rule is the right shape if it is ever wanted; filename as
trigger word is not (SO keeps `triggerWords` per LoRA entry, `routing.ts:65`).

## Host facts

- `PreviewAny` output in `/history` has no fixed key; read the tagger's own output node rather than "longest comma string"
  (`index.js:170-180` is a guess that can pick a prompt string from another node).
- ComfyUI default from the page host (`http://<location.hostname>:8188`, `:6-7`) makes phone use work but sends the browser straight
  to ComfyUI; SO goes through the media plugin (loopback), which is the safer shape.

## Not worth taking

- Tags pasted into the chat input: SO never routes image tags through the player's message.
- Tag-only "variation" (txt2img from tags, random seed): SO's Qwen reference route keeps identity from the picture itself.
- System-row insert without chat-id checks or save verification: SO's `imagePlace` (`src/services/stHost/image.ts:118-160`) already
  checks the chat across awaits, marks own rows (`OWN_ROW_KEY`) and verifies the save.
- Hard-coded explicit positive prefix (`:198`): content, not technique.

## Suspected SO defects

None found from this repo.

## Security notes

- Talks only to the user-set ComfyUI URL (`/object_info`, `/upload/image`, `/prompt`, `/history`, `/view`); no ST headers sent out;
  `saveBase64AsFile` is same-origin. Nothing off-LAN. P1/P2 use SO's existing local ComfyUI path; no network beyond that, no secrets.
- Tagger model download (comfyui-imgutils / DeepGHS weights) would be a download: owner's OK and the space check first.
- MIT: code reuse allowed with notice; nothing here is worth copying verbatim.
- No agent-addressed text.
