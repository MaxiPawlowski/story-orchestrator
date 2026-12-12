# 20 — Visual bridge: prepared assets as the visual authority (2026-10-26)

Owner decision 2026-10-26: go ahead as recommended. Prepared assets (an identity pack per character, a place pack per
location, a style recipe) become the visual authority that every gameplay image route reads, through one resolver.

Sources: `research/image-astra-prep-bridge-2026-10-26.md` (Astra round 2: pack contract, storage split, fallbacks,
floors, first deliverable), `research/image-astra-2026-10-26.md` (round 1: resolved visual-scene snapshot, ranking),
`research/image-audit-2026-10-26.md` (code audit), `18-image-e2e-review.md` (measured e2e and blind ratings, on master
`29e84c89`). Precedents reused: `src/sprites/visualManifest.ts` (hashed assets, look signatures, guarded publication),
`src/image/castScene*.ts` (Qwen references, identity checks, stale-result discard), `src/image/runtime.ts` / `prompt.ts`
/ `cast.ts` (automatic pictures), `src/sprites/**` (stage).

Campaign facts, counts only (the campaign is private and unspoiled for the owner):

- 146 identity specs, 201 expression sets (2,889 required expression paths, LFS pointers in the checkout), 83 background
  specs for 77 locations; the owner's install has 25 backgrounds, 8 accepted visual sources and empty `sprites.builders`.
- The campaign card build drops appearance data; its installer provisions neither `visualSources` nor `builders`, and
  skips a background whose filename exists (stale art stays).

Evidence that sets the order (18, blind, Opus / Sol overall 1–5): Qwen prepared cast 4.4 / 5.0 with 8 of 8 same person as
the sprite; SDXL with authored appearance 2.4 / 2.4 (0 of 5); SDXL with card text 1.4 / 2.0 (0 of 5).

## 1. Contract

### Pack envelope (every kind)

- `formatVersion` (1): the pack file format only. Stories carry no version, there are no migrations and no backward
  compatibility; a format change rewrites the exporter and the reader together.
- `id` (stable, `[a-z0-9][a-z0-9_.-]{0,127}`), `kind` (`identity` | `place` | `style`), `revision` (int ≥ 1).
- `digest`: sha256 of the canonical JSON of the pack without `digest` (keys sorted, no whitespace; `stableStringify`).
  The reader recomputes it and refuses a mismatch.
- `styleRef` (optional `{id, digest}`), `assets[]`, `coverage` (counts), `qa` (`status` accepted | review | unknown,
  `rubric`, `findings`), `provenance` (`source`, `recipe`, `notes`).
- Every asset: served `path` (installed form: under `/characters/` or `/backgrounds/`; no `..`, no query), `sha256` of the
  hydrated bytes (never of an LFS pointer), `bytes`, `media` (png | jpeg | webp), `role` (unique in the pack), optional
  `width`, `height`, `deps` (sha256 list), `recipe`.
- Unknown keys are refused, so the canonical form the exporter hashes is the form the reader validates.

### Identity pack

- `subjectId`, `traits` (immutable visible traits), `tagsByFamily` (renderer-specific identity tags keyed by route family id,
  `sdxl-illustrious` | `sdxl-noobai` (`src/image/catalog.ts` `FAMILIES`), plus `default` as fallback; any other key, short
  aliases such as `illustrious` included, refuses the pack by name), `defaultLook`, `looks`.
- Each look: `fields` (the card-field values that select it; the default look has none), `base` (role), optional `bust`,
  `face`, `expressions` (label → role). Two looks may not share the same fields.
- Later (stage 6+): optional conditioning entries (type, source hashes, preprocessing, encoder/adapter hashes, tensor
  shape), reference views, posed bodies and rigs per look. Embeddings are derived caches, never identity authority.

### Place pack

- `placeId`, `name`, `description` (visible description only), `tags`, `plate` (role), optional `variants`
  (`{ when: { <quality>: <value> }, plate }`, e.g. `time_of_day: night`). Later: viewpoint, horizon, ground/contact
  anchors, depth, masks.

### Style pack

- `target` (visual target text), `recipes` (per route family id, same keys as `tagsByFamily` without `default`: `positive`, `negative`, `checkpoint`, `sampler`,
  `steps`, `cfg`). Later: model/encoder/VAE hashes, adapters, workflow revision, seed policy, cutout/upscale settings.

### Story bindings (story JSON: bindings only)

`illustrations.packs`:

- `identities: { <roster id>: { id, digest } }`
- `places: { <checkpoint id>: { id, digest } }`: the last checkpoint on the chat's path that binds a place or authors
  `effects.background` decides; a later background without a pack is an unbound place (never the earlier pack).
- `style: { id, digest }`

No image bytes, embeddings or campaign-wide appearance dumps go in the story. An unknown roster id or checkpoint id is a
validation error. A binding change is a compatible story update (`visual-packs-changed`).

## 2. Storage split

- **Campaign directory (authoritative, private):** `campaign/visuals/{index.json, styles/, identities/, places/,
  objects/<sha256>.<ext>}`; portable relative paths. Proposed; built in stage 3.
- **Story JSON:** the bindings above.
- **ST user data (installed catalog):** `<data>/<user>/story-orchestrator/visual-packs/**.json`, one file per pack revision,
  listed by the media plugin (`GET /packs`, read-only, ≤ 512 files of ≤ 512 KB, depth ≤ 3). Images are materialised where
  current consumers read them: sprites under `/characters/<folder>/…`, plates under `/backgrounds/…`, named by content
  hash so a new revision never overwrites a file an older chat pins. The installer verifies every referenced byte before
  writing the pack file.
- **Install settings:** model availability and routes (`sprites.sceneRecipe`, builders, image purposes).
- **Chat:** the chat pins its story copy (`pinnedStory`), so it pins each binding's digest; the resolver resolves an exact
  `id@digest`, never "latest of id". A newer installed revision is reported on the snapshot (`newer`) and taken only through
  the chat's own "Update to the latest". Run-generated derivatives stay scoped to their run until promoted. Selected
  runtime looks come from card-field qualities on the blackboard (already chat state); no separate slice in stage 1.

## 3. Resolved visual-scene snapshot

One resolver, `resolveVisualScene` (`src/sprites/packs/scene.ts`, pure), wrapped by `createVisualBridge`
(`src/sprites/packs/bridge.ts`, async, injected host: plugin listing, served-file sha256, text hash). Output:

- `subjects[]`: member, name, `source` (pack | none), `fallback`, pack ref, QA status, newer revision, `intended`
  (look id or null, fields, signature), `displayed` (look id, base and bust files with sha256), `substituted`, identity
  `tags` for the route's family.
- `place`: deciding checkpoint, source, fallback, pack ref, variant, plate file, name, description, tags.
- `style`: source, fallback, pack ref, target, family recipe.
- `packs` (sorted `id@digest`), `dependencies` (sorted files with sha256), `key` (stable string over packs, dependencies,
  looks and place; two scenes with the same key are the same visual input).

Verification: every asset the resolver considers is hashed (fetched bytes, `cache: no-store`) before it counts; the
bridge iterates until no new asset is asked (fallbacks get hashed too). Hashes are cached per catalog read; a fresh read
(every picture, every cast scene) re-hashes. `stillCurrent(scene)` re-reads the catalog and re-hashes every dependency.

## 4. Per-route consumption

- **Stage (built):** a bound member with no sprite folder and no builder stands from the pack's default look; every
  verified non-default look is a stage set `pk_<look>` keyed by its look signature, so a look change shows the pack's look
  without an on-demand build. Installed sprites keep their default; the pack adds looks. Posed bodies use the pack look as
  their stand-in.
- **Prepared cast scene (built):** a bound member's displayed pack look is the Qwen reference (root `pack:<id>@<digest>`);
  no accepted visual source is needed. A pack that lacks the current look uses the default look with the missing fields
  named in the instruction ("the reference predates …"), unless an accepted source has the exact look. Generation config is
  separate from assets: builder entry, else `sprites.sceneRecipe`, else the one discovered Qwen 2.1 edit route; the picture
  records `recipe_source` and `visual`.
- **Automatic pictures (built):** identity tags from the pack are pinned in code (count tags lead), the director sees
  `identity tags (copy verbatim)` plus the current look, and the place pack's name and description replace the
  background-name guess. Stage 2 (built): when every visible character (1–2) has a current look with a usable reference,
  the scene renders through the prepared-cast Qwen graph instead (`image.automaticRoute`, section 7 stage 2).
- **On-demand looks, posed bodies, reference views (built):** with no builder entry, the install-wide default Qwen route is
  used with the crop box and base set of the character's accepted visual source (section 9).
- Later routes: liveHead loads the rig of the exact displayed bust hash; backgrounds display the plate; composites place
  accepted sprites on the plate; IP-Adapter loads cached conditioning (stages 5–6).

## 5. Fallbacks (never a silent change; recorded on the picture as `image_director.visual`)

- Unbound member or place: text route as before (`unbound`).
- Pack not installed, or installed under another digest: text route, `pack-missing`, newer revision named.
- Pack of the wrong kind: `pack-kind`.
- Look the pack lacks: default look shown, `substituted: true`, `look-missing`; the cast scene names the fields.
- File changed under the same name, corrupt, unreadable: that asset refused (`asset-mismatch`); default look if it verifies,
  else no pack image. Plate mismatch: authored background name, `asset-mismatch`.
- Variant plate fails: canonical plate, variant fallback recorded.
- Catalog unreadable: text route, `visual_issue` on the picture.
- Pack or file changes during a render: the result is discarded before save (cast scene) or before placement (automatic).
- Newer pack installed: the pinned one is used; never auto-upgraded.
- QA status below accepted: used, recorded (`qa`); QA misses are informational and never switch a feature off.

## 6. Spoiler path

The image-prompt model gets only the currently permitted projection (`directorView`): the current look's fields, the
pack's immutable traits and tags, the place on the current path and its selected variant, and the style target. Never
another look, variant or place in the pack, never a pack bound to an unreached checkpoint. Traits and tags reach every
picture of that character, so a secret form must never be in them (author guide topic `visual-packs`).

## 7. Stages

1. **This plan (built, branch `v3.0-visual-bridge`):** pack types and validation, catalog through the media plugin, story
   bindings (schema, validate, storyDiff, Studio list, guide), one resolver, consumption by the stage, the manual cast scene
   and automatic pictures (tags + place), install-wide default Qwen recipe, review-18 prompt fixes (section 8), fixtures and
   tests. Live gate owed (section 11).
2. **Automatic scenes through the Qwen reference route** (built, branch `v3.0-visual-bridge-s2`, CPU/dev only; evidence: 18).
   Adoption is owed: the 48-image route pilot plus 18's blind result, then the full gameplay comparison, before it is the
   settled default (owner decision 4). Until then the setting defaults to `auto` (every built feature on) and the owner can
   choose `sdxl` to keep the earlier pictures. Built:
   - **Route choice** (`src/image/autoScene.ts` pure, `autoSceneHost.ts` host, wired in `runtime.ts` `plan`/`direct`):
     `image.automaticRoute` `auto` | `sdxl` | `qwen` (settings copy, Connections → Images select, settings reference). Only
     automatic scene requests are routed (story cues, every-N replies; `ImageRequest.automatic`); manual pictures, portraits
     and backgrounds record `not-automatic` / `background`. `auto` renders through Qwen when the director's visible list (or
     the scene's subjects without a director) names 1–2 present, non-narrator story members, each with a resolved current look
     from a pack or an accepted visual source (`castSceneIdentities`, no look wait: a look still being prepared is
     `look-pending` and the picture goes to SDXL instead of the cast scene's 240 s wait), and the builder / `sprites.sceneRecipe`
     / discovered Qwen route resolves with its nodes and models (two characters also need `images.image_2`). Otherwise SDXL
     with the reason. `qwen` (references only) refuses with the reason before the director call; a request can force an arm
     (`ImageArgs.route`, used by the pilot). Every picture records `image_director.route {name, reason, setting}` beside
     `visual` and `prompt_source`; Qwen pictures also record `qwen {checkpoint, recipe, recipe_source, identities, plate,
     aspect}`, positive = the Qwen instruction, negative = the Qwen negative. Reasons: `references-ready`, `setting-sdxl`,
     `not-automatic`, `background`, `no-story`, `no-one-visible`, `too-many-visible`, `visible-not-in-cast` (e.g. the player
     persona; persona packs later), `no-reference`, `look-pending`, `media-unavailable`, `recipe-missing`, `models-missing`,
     `second-input-missing`.
   - **Scene grounding**: when the route can be Qwen, the director is asked for an extra `instruction` field (plain English:
     action, pose, expression, props, place; never hair, eyes, body or clothing; the prompt is unchanged otherwise, so the
     plan-32 invariance holds). The Qwen instruction is that text (else the caption, else the cue text plus the illustrated
     reply), then `Character N is <name>, current look: …` per subject (a substituted pack look names what the reference
     predates), "the current look wins", `Setting: <place name>, <description> (<tags>)` from the resolver's current place
     (pack, scene fact, authored or displayed background; never another look, variant or unreached place), the plate clause,
     and a pose clause against copying the reference's standing pose or side-by-side arrangement; the graph keeps "one
     coherent scene, never panels or a collage". The place plate is a reference only when
     `qwenImageInput(discovery, "image_<n+1>")` holds (the recorded ComfyUI v0.37.4 Autogrow node offers 16 inputs); it is
     hashed against the pack before upload and is part of the render key.
   - **Placement**: automatic pictures place on `plan.target` (the reply that cued them); a cued message that no longer exists
     refuses ("The message this picture illustrates is gone.") instead of falling back to the last message. The manual cast
     scene places on the last character reply (`illustratedReply`), not the last message, and takes an explicit `target`.
   - **Aspect**: not applied. `TextEncodeQwenImage21` has only `resolution` (an area) and outputs an empty latent on the first
     reference's size ("any other size shifts the edit", `comfy_extras/nodes_qwen.py`), and no 64-channel latent node exists to
     replace it. Qwen pictures take the first reference's shape at the recipe's area (`qwenOutputSize`, recorded as the size);
     the director's aspect is recorded as `aspect.requested`, with `drawn: "reference"`.
   - **Idle window**: the shared Qwen render (`castSceneHost.renderQwenJob`, used by the cast scene and automatic pictures)
     waits for text priority, then leases through `leaseOutsideTurns` (no reply or chained voice pending; a lease granted as
     the player sends is handed back and retried). SDXL already leased that way. Both record `idle_wait_ms` (render start →
     lease) on the picture. No 20 s quiet window and no image → next-reply TTFT metric yet (pilot and live measurement).
   - **Stale discard**: the automatic Qwen render re-checks the run, the chat, the cued reply's text, accepted sources and the
     current identities before upload, after the render and after save (a saved file is removed on refusal), and the pack
     catalog with every file hash after the render; `direct` re-checks the packs before placement.
   - **Pilot harness** (not run): `scripts/debug/so-image-pilot.mts plan | run | pack`, cases frozen in
     `test/fixtures/image-pilot/cases.json` (12 cases on the p41 cast: 8 single, 4 pairs, Ash's prepared navy-coat look twice,
     close/upper/full views, night, lightning, lantern and lens-glow lighting), seeds 101/202, two arms `sdxl-directed` and
     `qwen-refs` forced through `storyOrchestratorImage.direct` (owner decision 7: composite later, stage 5), so a full run is 48
     renders. The image director is called once per case (`storyOrchestratorImage.plan`, route `auto`, so it is asked for the
     Qwen `instruction` when the references are ready); the answer is stored in `<runDir>/director/<case>.json` and passed to
     every arm and seed as `ImageArgs.director` (parsed against the arm's route, no director call; the picture records
     `director: "frozen"`), so the comparison isolates the renderer (owner decision 8). A case with no director answer is not
     drawn; a rerun into the same `--out` reuses the stored answers. No reference padding (owner decision 9). `pack` writes
     `blind/` (shuffled `img-NN.png`, `ref-X.png`, `items.txt`, `brief.md` with a pose/composition question, about 10% hidden
     duplicates) and `key.json` outside it (with each item's director file).
   - **Pilot run needs**: a lane ≥ 30 after `so-p41-journey run <k> --keep` (the p41 cast with accepted visual sources and
     Ash's navy-coat look, the kept chat with the story running), the lane cleared for ComfyUI (`allowComfy` or
     `SO_ALLOW_COMFY=1`), the installed Qwen 2.1 edit files and the SDXL scene checkpoint, an image-prompt profile, and an
     agreed GPU window (48 renders: SDXL ~8–15 s, Qwen ~25–35 s each plus model swaps and 12 director calls); then two blind
     raters on the pack and a comparison against 18's floors.
3. **Campaign export and install (private repo, campaign side).** `build_cards.py`/a new exporter writes identity, place
   and style packs with digests from hydrated bytes (LFS pulled, pointers refused); `install_st.py` materialises images by
   content hash, verifies every byte, writes the pack files, and writes story bindings; it also provisions `visualSources`
   for prepared characters (and `builders` only where a character needs its own route). Inventory separates declared
   coverage, hydrated binaries, technical validity and visual QA. Downloads/hydration need the owner's OK.
4. **Background renders as place packs** (owner addition). The 77 specced locations vs 25 installed backgrounds: a new
   background recipe on the selected style (SDXL Illustrious wide, or Qwen), chosen by a small blind rating against the
   existing 25; rendered as place packs (canonical plate + variants), installed by content hash (fixes the
   skip-if-filename-exists stale install), demand-ordered (places the stories visit first). The campaign renderer's FLUX
   recipe is retired in the extension and is not reused. GPU batch time: about 77 plates + variants at SDXL ~8 s or Qwen
   ~28 s each plus model swaps, so roughly 15–60 min of exclusive GPU; the campaign render runs only when the owner OKs a GPU
   window. Floors: place QA (section 10).
5. **Place plates in pictures and composites.** Plate as a Qwen reference (third input, verified) or sprite/plate composite
   with protected-region integration.
6. **IP-Adapter / cached conditioning** (downloads, nodes, measurement); LoRAs only after a demonstrated remaining
   identity gap.

## 8. Review-18 fixes folded into stage 1 (each tested)

- One resolved appearance per character: the director is told the CURRENT CAST appearance is authoritative and only
  action, pose, expression and props come from the story text; pack subjects carry their resolved tags + current look.
- Tag assembly (`src/image/tagHygiene.ts`): the director's framing words are dropped and the chosen shot appended once
  (no `cowboy shot, cowboy shot`, no `upper body … cowboy shot`); `from_below`/`from_above` dropped unless that angle was
  asked; full card names and the persona name stripped from tags (ordinary words kept); count tags lead and must match
  `visible` (pack count tags win; a wrong director count becomes `solo` for one person or is dropped).
- Location: with no scene fact and no authored background, the stage's displayed background names the place; a bound
  place pack wins over both.
- Director refused while the GPU is held (409 residency after a Qwen render): wait for the GPU broker to leave
  image/waiting/held (≤ 60 s), retry once, then the template prompt, recorded as `director_issue` ("The text model could not
  load while another image held the GPU…").
- Stage 1b (not built here): persona captions (the persona is never drawn but captions name it); semantic repetition
  (story title leaking into every background); intent unification and idle-window scheduling (stage 2 item).

## 9. Empty Qwen setup (owner addition)

- `sprites.builders` is empty on the owner's install and nothing provisions it. Consumption no longer needs it (stage,
  cast scene). Generation uses an install-wide default Qwen recipe whenever a character has no builder entry:
  `sprites.sceneRecipe` if set, else the one installed Qwen Image 2.1 edit diffusion model (turbo/lightning excluded), the
  one Qwen VL encoder and the one Qwen image VAE ComfyUI offers, each fingerprinted through the media plugin.
- Per-character crop box and base set come from the accepted visual source (`box`, `baseSet`), so the 8 prepared
  characters get on-demand looks, posed bodies, reference views and cast scenes without a builder entry. The derived
  builder is never written to settings.
- What cannot be derived, surfaced instead of failing silently:
  - a character with no accepted visual source: the changed-look Repair row says "No accepted base and bust: prepare this
    character's presentation in Studio first";
  - no Qwen files, ambiguous files or unfingerprintable files: install Repair row `sprite-qwen-route-missing` naming what is
    missing and the waiting characters; an unreachable ComfyUI raises no row.
- No settings UI for `sprites.sceneRecipe` in stage 1 (discovery covers the owner's install); a picker is stage 3 work.

## 10. Tests and floors

Deterministic tests (built, all fail without the change): pack contract and digest refusal; LFS-pointer media and
unserved paths refused; bindings validated and `visual-packs-changed` compatible; resolver identity/look/place/variant/
style with dependency hashes; later background without a pack is unbound; look-missing substitution recorded; hash
mismatch refused (look, default, plate); chat pins its pack (newer reported, never used; removed pinned pack falls back);
future look and future place absent from the director input, template and pinned tags; stale file or replaced pack makes
the scene stale; stage stands a pack-bound member with no sprites or builder and switches to the pack's look; cast scene
with empty builders and no visual source renders from the pack on the discovered route, install recipe wins, no recipe is
refused before any lease; pack replaced or file changed mid-render discards the cast scene; default recipe derives builders
from accepted sources; no Qwen models raises the Repair row; tag hygiene and director retry. Fixture packs are invented and
neutral (`test/fixtures/visual-packs/`, `test/fixtures/visual-bridge.story.json`).

Proposed new floors (Astra; not measured, not replacing existing floors):

- Pack integrity census: 100% of declared dependencies accounted for; every asset advertised ready decodes and matches its
  hash; zero LFS pointers treated as images.
- Prep identity pilot: 8 identities × 12 assets = 96 samples; ≥ 90% same identity overall, ≥ 80% per identity, zero swaps.
- Cast style: ≥ 90% of 146 accepted anchors rated ≥ 4/5 against one style board; every outlier reported.
- Place continuity: 12 locations × 3 views = 36 samples; ≥ 90% keep declared visible invariants.
- Sprite/plate match: 24 pairings; ≥ 90% rated ≥ 4/5; lighting/contact defects reported separately.
- Rig/frame quality: plan-80 floors kept (base edge ≥ 1,200; bust eye width ≥ 40; seam ≤ 1.3; both eyes close; zero
  see-through over 81 gazes).
- Bridge behaviour: zero wrong-subject/place bindings, stale placements or cross-chat writes; the right fallback in every
  fixture.
- Gameplay confirmation: 72 single + 24 pair images per arm; identity ≥ 90% overall / ≥ 80% each; zero pair swaps;
  outfit/action/place each ≥ 90%; no quality-category mean regression > 0.2/5.
- Route pilot before stage-2 adoption: 12 cases × 2 seeds × 2 arms = 48 images (directed SDXL, Qwen references; the composite
  arm comes later with stage 5), frozen pack inputs, one frozen director answer per case, blind ratings with method hidden,
  10% duplicates.
- Scheduling: paired median send → reply ≤ 1.10× the no-sprites arm; ≥ 30 image → next-reply cycles per finalist; zero
  OOMs, refused text requests or stale placements.
- Place QA for stage 4 renders: background checker plus content hash; place-continuity floor above; blind rating of the
  new recipe against the 25 installed backgrounds before the batch.

## 11. Live gate

Owed. Not run here: no ST staging, no GPU and no lanes (lane 33 and the GPU belong to another agent). When run: lane ≥ 30,
p41 journey twice on one frozen build, plus an install with fixture packs: stage shows the pack look with empty builders,
cast scene from a pack, an automatic picture carrying `image_director.visual`, a file swapped mid-render discarded, and the
owner-install check that the discovered Qwen route resolves (`sprite-qwen-route-missing` absent).

## Owner decisions (2026-10-26, "as recommended")

1. Place bindings stay keyed by checkpoint.
2. Player persona identity packs: later (a visible persona keeps the picture on SDXL, `visible-not-in-cast`).
3. `install_st.py` writes the catalog folder directly (no media-plugin write route).
4. Stage-2 adoption is gated by the 48-image pilot (decision 7) plus 18's blind result, then the full gameplay comparison before it becomes
   the settled default. Built with `image.automaticRoute: "auto"` per "every built feature on"; the owner can choose `sdxl`.
5. `sprites.sceneRecipe` stays discovery-only (no picker).
6. Pack assets in QA `review` stay usable and flagged (`qa` on the picture).

Pilot harness (owner, 2026-10-26, after stage 2):

7. Two arms now (`sdxl-directed` vs `qwen-refs`); the composite arm comes later (stage 5).
8. Both arms share one frozen director answer per case: the director is called once per case, the answer is stored in the run
   dir and reused for both arms and both seeds, so the comparison isolates the renderer.
9. No reference padding yet: Qwen pictures keep the first reference's shape (`aspect.drawn: "reference"`).

## Gate record

- 2026-10-26, branch `v3.0-visual-bridge` (from `v3.0-harness-image-compact` `d12deead`), code commit `f4f7e5b4`, plan `b5cbcc5e`.
- `npm run gates:quick`: green (typecheck, typecheck:test, lint changed, jest related, defect replay cached) before the full run.
- `npm run gates` (full, Storybook included, no `--resume`): all green in 539.3 s.
  - typecheck, typecheck:test, debug:typecheck, lint, build, test:release, test:replay: ok.
  - test (jest): 900 suites passed, 1 skipped; 10,487 tests passed, 1 skipped.
  - test:plugin 128 pass / 0 fail (includes `packRoutes.test.mjs`); test:debug 1,569 + 408 pass / 0 fail.
  - test-storybook:ci: 166 suites, 1,004 tests passed (includes `VisualPacksPanel` stories).
  - main bundle `dist/index.js` 1,272,660 B (budget 1,300,000); pack, resolver, recipe and tag code ride the lazy sprites/image chunks.
- Guard updates, each with a stated reason: ownership census rows (`bridge.ts#verifying` local, `catalog.ts#packCatalog`
  local, `defaultRecipeHost.ts#startDefaultRecipe.run` partial); error-copy rows for the new catch/template sites and the
  `runtime.ts#directorReply` row renamed to `#once`; arrival golden gains the new fixture story; session baseline names
  `sprites.sceneRecipe`; the plan-32 director-prompt invariance declares the review-18 tag-skill line; code-health file
  budget kept by moving pack types to `engine/visualPackSchema.ts`, the topic to `copilot/guideTopicsVisual.ts`, stage
  helpers to `sprites/packs/stagePacks.ts`, and dropping five comment lines from `schema.ts`.
- Deviation: `lookHealth.test.ts` expectation changed on purpose (a character without an accepted source now gets the
  precise "No accepted base and bust" reason instead of "choose a reference expression pack").
- Live gate: NOT run, owed (section 11). No ST staging, no GPU, no lanes in this task.
- Live gate 2026-10-26 (lane 33, 3090, ComfyUI 8188, controller 18888, landmarks 8096; owner not playing). Verdict: NOT GREEN.
  Check 1 fails on the live ComfyUI (D1), the on-demand changed look on the default route was not verified (D3), and the
  journey misses gpu-idle.
  - Build: `npm run build` in `C:\dev\so-bridge` at `cd5208a8` (clean; bundle `3a9a753f…`, 1,272,660 B). Served to the lane only
    through the harness candidate route (`installCandidateRoute`, `dist/` of this worktree). Every probe run asserted the served
    manifest commit. Nothing was staged into the owner's ST slot. Lane 33 went through `restore-model`, then `start 33 --headed`;
    at the end it was stopped and set back with `no-model 33`.
  - Harness deviations:
    - The lane server runs the owner's installed server plugins, which lack `GET /packs`. The probe answered
      `/api/plugins/story-orchestrator-media/packs` in the page with this branch's `readInstalledPacks(<lane>/data/default-user)`
      from `packRoutes.mjs`, so the reader code is the same and only the Express mount is replaced.
    - The fixture packs were built from POC showcase art (Pim neutral, bust, worried; a mirrored copy as the second look) and two
      stock ST backgrounds as plates. Images are named by content hash under `/characters/SO-P41_packs/` and `/backgrounds/`.
      The pack files are in `<lane data>/story-orchestrator/visual-packs/`.
    - The probe story `SO-P41 Bridge` uses prepared Ash and Bram plus the pack-bound card `SO-P41 Pim`. The pack binds the start
      checkpoint to a place, an unreached checkpoint to a second place, and a style. No campaign content was used.
  - Commands:
    - `node scripts/debug/st-lanes.mts run 33 -- scripts/debug/so-p41-journey.mts run 1 --candidate --keep --label vb20`
    - the probe `vb-probe.mts <phases>`, with the lane env, run from `C:\dev\so-bridge`
    - `node scripts/debug/st-lanes.mts run 33 -- scripts/debug/so-p41-journey.mts cleanup`
    - `so-library.mts remove so-p41-bridge`
  - Evidence: `C:\dev\so-lanes\reviews\visual-bridge-2026-10-26\`
    - `p41-vb20-run1\record.json`
    - `vb20\*.json|jsonl` and `vb20\probe.log`
    - the probe and pack builder scripts, `packs-live.json` and the contact sheet `sheet.jpg`
    - The originals are under `C:\dev\so-lanes\33\debug\{p41\2026-10-26T19-51-50-412Z-vb20-real-run1,vb20}`.
  - Check 1, default Qwen recipe: FAIL as specified.
    - The live state with empty `sprites.builders` is `spriteRecipe.status: missing`, and `sprite-qwen-route-missing` fires.
      ComfyUI offers 2 Qwen VL encoders (`qwen3vl_8b…`, `qwen_2.5_vl_7b…`) and 2 Qwen VAEs (`qwen_image_2.1_vae_bf16`,
      `qwen_image_vae`). Waiting: 11 characters (`recipe.json`, `scene-recipe-clear.json`). This is the same ComfyUI the owner's
      install uses, so section 11's owner-install claim does not hold.
    - With empty builders and no recipe, a cast scene is refused (`cast.jsonl` `pim`, 1.6 s).
    - A harness fake of the `/discover` answer (one encoder and one VAE left; model folders untouched) gives `ready / discovered`
      and the row is absent (`fake-single-on.json`).
    - Prepared Ash's cast scene then rendered on the discovered route: `recipe_source: discovered`, root = Ash's accepted visual
      source, 213 s cold.
    - The on-demand changed look (Ash, `a yellow oilskin coat`, no builder entry) was not verified. It got `lookError` "Choose an
      expression reference pack…" 7 s after the reload, before the default recipe had resolved (D3). Earlier attempts were harness
      or environment (a member without authored poses while `sprites.poses` was on, and a wedged lane browser). The stop rule ended
      the retries.
    - `sprites.sceneRecipe` set (install) gives `ready / install`, the row is absent, and 2 cast scenes rendered with
      `recipe_source: install`.
    - A faked missing diffusion model makes the row fire with a precise problem. When restored, the real ambiguous state returns
      (`qwen-missing.json`, `fake-off.json`).
  - Check 2, pack-bound character: PASS (copy defect D2).
    - Pim has no sprite folder and no builder, and stands from the pack's default look: stage path = the pack's base asset
      `/characters/SO-P41_packs/so-p41-a1eed309….png` (`stage-default.json`).
    - The `cape` checkpoint card effect switches Pim to set `pk_cape`, with path = the cape asset (`stage-pim-cape.json`).
    - Cast scene, Pim alone, twice: identity root `pack:so-p41-pim@b074e703…`, `visual` recorded, 48 s and 52 s. The render matches
      the pack art (`sheet.jpg`, left).
    - Digest mismatch: Pim's installed pack edited after its digest is refused by the catalog. Pim leaves the stage and the cast
      scene is refused (`tamper.json`). The refusal copy is the generic player line (D2). The pack was restored afterwards.
  - Check 3, automatic SDXL picture: PASS (caveat D4).
    - Real turn with everyN 1, Pim on her default look (`auto-default-look.json`): `prompt_source: directed`, and
      `image_director.visual` recorded (packs pim, style, tavern; place `pack`; subject `pack/default`).
    - Positive prompt: quality block, then `1girl` first, then pinned identity tags, then one shot tag (`cowboy shot`). No names, no
      angle tags. Location `Harbor tavern common room` with its description.
    - Director request (`auto-default-look-director-requests.json`): it holds the bound place and Pim's tags. It holds none of the
      unworn look's field value or the unreached place's name, description or tags (4 spoiler strings, 0 found).
  - Check 4, director 409 path: NOT REPRODUCED (`q409.json`).
    - `image.direct(scene)` fired straight after the Pim cast scene was placed. The controller was already back in the `text` phase
      (image lease released), so the director answered directed with no `director_issue`. No 409 appears in the lane log.
  - Check 5, p41 journey on the branch build: NOT GREEN, 1 miss.
    - The miss is gpu-idle: 14–15 % > 10 %, the known lane-browser draw.
    - All other 31 steps pass. That includes the 3 steps e2e26 missed (rig Cleo, look-rebuild, background). Background is directed
      now; it was the 409 refusal in e2e26.
    - Against e2e26 (4 misses): 47 ComfyUI calls vs 45 (plan-80 floor ≤ 35, still a miss); 8 turns / 14 replies, 0 silent;
      0 stale findings; cleanup leaked 0.
  - Defects:
    - D1: `src/sprites/defaultRecipe.ts:14-18`. Encoders and VAEs are matched by `/qwen/` alone, so an install holding both Qwen
      Image generations is always ambiguous. The fix is to pair by generation (2.1 diffusion with `qwen3vl` and the 2.1 VAE), or to
      prefer the name sharing the diffusion model's version token.
    - D2: `src/image/CastSceneControls.tsx:24` shows only `CastSetupGap` messages. The no-recipe error
      (`src/image/castSceneHost.ts:125`) and the no-source/refused-pack error (`castSceneHost.ts:57`) both reach the author as
      "The last image could not be made. Try again in a moment.", even in Author view.
    - D3: `src/sprites/builder/onDemand.ts:96` still throws the pre-bridge copy when no derived builder exists, instead of
      `builderGap`. A look requested before `startDefaultRecipe` resolves (about 8 s after load) fails with that `lookError`.
      Whether the stage retries after the recipe-changed reload is unverified.
    - D4: `tagsByFamily` keys must equal the route family id (`sdxl-illustrious`, `src/image/catalog.ts:50`), but plan section 1
      and `test/fixtures/visual-packs/*` use `illustrious`. A pack written to that example pins the `default` tags (live: the
      `illustrious` set with `purple hooded coat` was skipped), and SDXL invented Pim's outfit (`sheet.jpg`, middle).
    - D5, minor:
      - `src/image/visualPlan.ts:24` joins a description that ends in `.` with `. ` (`hearth.. tavern interior`);
      - the background prompt carries `no humans` twice (journey `background` step).
  - Pre-existing, not from this branch: `src/sprites/stage.ts:347`. With `sprites.poses` on, looks go only through the body path,
    so a member without authored poses gets no on-demand look.
  - Cleanup:
    - `so-p41-journey cleanup` removed the cards, groups, sprites, settings rows and the journey story (leaked 0);
      `so-library remove` removed the bridge story.
    - Residue moved to `C:\dev\backups\story-orchestrator\vb20-lane33-residue-20261026\`: 3 empty character folders, the pack
      image folder, 2 plates, the visual-packs folder, the orphan first bridge chat and 2 image folders, plus a post-run copy of
      `settings.json`.
    - The lane's `sprites`, `display` and `image` settings were restored from ST's pre-run backup
      (`settings_default-user_20261026-165052.json`).
    - Lane stopped and set to no-model. The landmarks server was stopped.
- Live-gate defect fixes 2026-10-26, branch `v3.0-visual-bridge` (from `412f34b6`). Each fix has a test that fails without it (checked by
  stashing the source change).
  - D1 `src/sprites/defaultRecipe.ts`: discovery pairs by generation. The one known generation is Qwen Image 2.1: a 2.1 edit diffusion
    model (turbo/lightning excluded), a Qwen3-VL encoder (`qwen3vl…`) and a 2.1 VAE (`qwen_image_2.1…`). That is the known-good trio
    of `scripts/debug/so-showcase.mts`, `scripts/local/render-benchmark.mjs` and `retainBatchLi.mjs`; `qwen_2.5_vl_7b…` + `qwen_image_vae`
    are the 2512 trio (`scripts/debug/lib/poseS0Models.mts`). Exactly one complete trio resolves. Otherwise the Repair row names each gap,
    candidates for "more than one", and the other-generation Qwen files for "no". Test: the owner's exact file list resolves to
    `qwen_image_2.1_int8_convrot` + `qwen3vl_8b_int8_convrot` + `qwen_image_2.1_vae_bf16` (`defaultRecipe.test.ts`).
  - D2: `CastSetupGap` carries player copy (`PLAYER_COPY.castSetup|castArtChanged|castArtMissing|castUnprepared|castRetry`, `narrative.ts`).
    The no-recipe and recipe-problem refusals, `PACK_CHANGED`, and a member with no source whose pack was refused (`packGap`:
    `pack-missing` names the bound id and any newer revision, `asset-mismatch`, `pack-kind`, unbound) are now `CastSetupGap`.
    `CastSceneControls` shows the message in Author view and the specific player line otherwise. Other errors keep `imageError`.
    Tests: `castSceneHost.test.ts` (refused and missing pack, recipe, mid-render change), story `SetupGapPlainForThePlayer`.
  - D3 `src/sprites/builder/onDemand.ts`: on-demand off says so (`ON_DEMAND_OFF`). With no builder of its own, a look waits for the
    install-wide route (`recipeChecked`, at most 60 s, abortable), then runs on the derived builder or fails with `builderGap`'s
    precise reason. The old "Choose an expression reference pack…" copy is gone. Test: `onDemandRecipe.test.ts` (a look asked
    while the route is unchecked does not fail, then reaches ComfyUI discovery once the route resolves; missing route gives the
    discovery problem).
  - D4: renderer family keys are route family ids. `tagsByFamily` takes `sdxl-illustrious`, `sdxl-noobai` and `default`;
    `recipes` takes the route ids only. Any other key is refused by name, and the problem gives the route id for a short alias
    (`'illustrious' is written 'sdxl-illustrious'`). The reader does not normalise, so the exporter's digest stays the reader's
    canonical form. Section 1, the guide (`story-guide.md`, `guideTopicsVisual.ts`, `docs:guide`) and the fixtures were updated:
    keys renamed, digests recomputed, and `styleRef` plus story bindings re-pinned. Test: `packs.test.ts`.
  - D5: `visualPlan.ts` strips trailing periods from a place description before joining it. `joinTags` (`prompt.ts`) dedupes
    comma tags case-insensitively for both the ST and workflow positive/negative. Tests: `packs.test.ts` placeDetail, `image.test.ts`
    background with a director prompt starting `no humans`.
  - Pre-existing `src/sprites/stage.ts:347` fixed for the case where the pose path declines (`chooseBody` false: no pose in the
    member's library, a directed set, no matching roster key). Such a member now asks for the on-demand look; before, nothing was
    asked. Test: `stage.test.ts` "on-demand looks with poses on". Not changed: a member the pose path does take (shipped library,
    `stand_relaxed`) still gets the posed body route, not the expression look edit. Whether that was the live case is unverified.
  - `npm run gates:quick`: first run RED (`guideTopics.test.ts`: the compact visual-packs topic was over 800 chars; shortened), then green.
  - `npm run gates` (full, Storybook included, no `--resume`): all green in 423.2 s, first run.
    - Every step ok: build, typecheck, typecheck:test, debug:typecheck, lint, test:release, test:replay.
    - jest: 901 suites passed, 1 skipped; 10,493 tests passed, 1 skipped.
    - test:plugin 128/0; test:debug 1,569 + 408 / 0; test-storybook:ci 166 suites, 1,005 tests.
    - main bundle `dist/index.js` 1,273,037 B.
  - Live re-check owed (no GPU, lanes or staging in this task):
    - D1: on the owner's real ComfyUI with empty `sprites.builders` and no `sprites.sceneRecipe`, `spriteRecipe` should read
      `ready / discovered` with the 2.1 trio, `sprite-qwen-route-missing` should be absent, and a cast scene should record
      `recipe_source: discovered`.
    - D3: right after a reload, change a prepared character's look with no builder entry. The look should wait for the route and
      then render, with no `lookError`. Repeat with `sprites.poses` on for a member the pose path declines.
    - D2: Author view and player copy for a tampered pack.
    - D4: a campaign or fixture pack keyed `sdxl-illustrious` should pin its family tags in the SDXL positive.
- 2026-10-26, stage 2, branch `v3.0-visual-bridge-s2` (from `v3.0-visual-bridge` `cd5208a8`), code `a058db0a`, pilot harness `fac36852`; CPU/dev only.
  - `npm run gates:quick`: green (typecheck, typecheck:test, lint changed, jest whole suite, defect replay cached).
  - `npm run gates` (full, Storybook included, no `--resume`): all green in 276.7 s. typecheck, typecheck:test, debug:typecheck,
    lint, build, test:release, test:replay (32 of 32 killed): ok. jest 903 suites passed, 1 skipped; 10,510 tests passed,
    1 skipped. test:debug 1,572 + 408 pass / 0 fail; test:plugin 128 pass / 0 fail; test-storybook:ci 166 suites, 1,004 tests.
    Main bundle `dist/index.js` 1,272,761 B (budget 1,300,000); route, instruction and Qwen render code ride the lazy image chunk.
  - Earlier full runs on the way, both environment: one jest timing test (`consequences.test.ts` C6 p95 <= 5 ms) under load,
    passing alone; and test:debug charter/index rows because `worktree:setup` copied master's gitignored campaign story index
    (pin `c5723c5`) while this branch pins `abc94b5` (the index matching this branch's pin was copied in; no code change).
  - Guard updates: error-copy rows for the new route/readiness/render sites, the stage-1 cast-scene recipe row moved to
    `renderQwenJob`; session baseline names `image.automaticRoute`; settings reference (`docs:settings`) and author guide
    (`docs:guide`) regenerated.
  - Tests that fail without each change: `autoScene.test.ts` (readiness reasons, plate input check, route choice and
    references-only refusal, visible list, instruction contents with no future look or place, aspect size, illustrated reply),
    `autoSceneHost.test.ts` (who can be drawn, unreachable ComfyUI, plate render and record, idle lease hand-back with the wait
    recorded, pack or reply change discards before save, saved file removed on a lost run), `autoRoute.test.ts` (route record on
    placed pictures, SDXL fallback reason, director's visible list, SDXL setting, manual not routed, forced arm, placement on the
    cueing reply and refusal of a vanished target), `castSceneHost.test.ts` (cast scene placement target, idle wait recorded),
    `imagePilot.test.mts` (frozen cases, schedule, blind pack).
  - Live gate and pilot: NOT run (no GPU, no lanes, no staging in this task). Owed: the pilot (section 7 stage 2, "Pilot run
    needs") and section 11's live checks plus an automatic picture through each route.
- 2026-10-26, stage 2 merged onto the fixed stage 1: `git merge v3.0-visual-bridge` (`a5d93697`, D1-D5) into `v3.0-visual-bridge-s2`
  (`c2fc62ae`), plus owner decisions 7-9 for the pilot harness. CPU/dev only.
  - Conflicts resolved: `castSceneHost.ts` (stage 2's shared `renderQwenJob` kept; its recipe and recipe-problem refusals are now
    `CastSetupGap`, D2; the manual cast scene's missing member throws `packGap`, D2; `PACK_CHANGED` keeps `castRetry`), the author
    guide visual-packs field (stage 1's family-id text plus stage 2's automatic-scene sentence; `docs:guide` regenerated), the compact
    topic `guideTopicsVisual.ts` (both, under the 800-char cap), and this gate record (stage 1's live gate and fixes, then stage 2).
  - Stage 2 on the fixed stage 1: route choice, the automatic Qwen render and the cast scene resolve the recipe through stage 1's
    generation-paired `discoveredSceneRecipe` (D1; both call it per render, so no recipe wait is needed there; on-demand looks keep
    D3's `recipeChecked`). The automatic route's `no-reference` reason now carries `packGap`'s precise text (pack missing or
    refused, asset mismatch, wrong kind, unbound). No stage-2 code builds pack tags; its tests now ask the resolver for
    `sdxl-illustrious` (D4) and use the recomputed fixture digests from stage 1.
  - Pilot harness: two arms (`PILOT_ARMS`), no composite skip record; one frozen director answer per case
    (`storyOrchestratorImage.plan`, route `auto`) stored as `<runDir>/director/<case>.json` and passed as `ImageArgs.director` to both
    arms and both seeds (`runtime.ts` `directorAnswer`: parsed against the arm's route, no director call, picture records
    `director: "frozen"`); a case without an answer is not drawn; no reference padding.
  - Tests that fail without the change: `autoRoute.test.ts` (frozen answer reused by both arms, one director call, `director:
    "frozen"`), `autoSceneHost.test.ts` (precise `no-reference` detail; checked by restoring the stage-2 `autoSceneHost.ts`),
    `imagePilot.test.mts` (two arms, 48 renders, frozen answer refused when missing, key carries each item's director file).
    `codeHealth` S4: `StoryImageDirector.plan` went one branch over; the director step moved to `directorAnswer` (no list change).
  - `npm run gates:quick`: first run RED (codeHealth S4 above), then green.
  - `npm run gates` (full, Storybook included, no `--resume`), run 1: RED at test:plugin only, `comfyReclaim.test.mjs` "a reserve miss
    first asks the idle owned ComfyUI…" (40 ms wait window, 5 ms polls; got the 900 MiB reading under load). No `server-plugin/`
    change on this branch; the file passes 3 of 3 alone. Every other step ok (jest, test:debug, test:release, test:replay,
    Storybook 166 suites / 1,005 tests).
  - `npm run gates` run 2 (full, no `--resume`, same tree): all green in 260.6 s. build, typecheck, typecheck:test, debug:typecheck,
    lint, test:release, test:replay (32 of 32 killed): ok. jest 904 suites passed, 1 skipped; 10,517 tests passed, 1 skipped.
    test:debug 1,573 + 408 pass / 0 fail; test:plugin 128 pass / 0 fail; test-storybook:ci 166 suites, 1,005 tests.
    Main bundle `dist/index.js` 1,273,138 B (budget 1,300,000).
  - The worktree's gitignored campaign story index matches this branch's pin (`abc94b5`); nothing copied.
  - Live gate and pilot: NOT run (no GPU, lanes or staging). Still owed: stage 1's live re-checks (D1-D4), the pilot (48 renders,
    12 director calls) and section 11 plus an automatic picture through each route.
- Live re-check + stage-2 live + pilot 2026-10-27 (lane 33, 3090, ComfyUI 8188 via the controller, controller 18888 with the merged
  wake-after-image fix, landmarks 8096 started for the run; owner away). Verdict: D1, D2 (author copy), D3, D4, stage-2 routing,
  placement, idle wait and stale discard PASS live; journey NOT GREEN on the known gpu-idle miss only; two new routing defects found and
  fixed on the branch (D6, D8), one open (D7); pilot rated by Sol, Opus rating owed.
  - Builds served only through the candidate route (`installCandidateRoute`, this worktree's `dist/`), served manifest commit asserted on
    every run; nothing staged into the owner's ST slot. `8fa73c4e` for the journey and the D1-D4 / stage-2 probes, `85065989` (D6) for the
    stage-2 retries and the main pilot run, `b0cab8e7` (D8) for the pilot supplement. `so-image-pilot.mts` gained `--candidate` (same
    route as the journey) and records the served commit in `run.json`.
  - Lane 33: `st-lanes.mts restore-model 33`, `start 33 --headed`; at the end `so-p41-journey.mts cleanup`, `so-library.mts remove
    so-p41-bridge`, `stop 33`, `no-model 33`. The lane server runs the owner's installed plugins (no `GET /packs`), so the probe answered
    `/packs` in the page with this branch's `readInstalledPacks` (as in the 2026-10-26 gate).
  - Probe: `vb2-probe.mts <phases>` (session scratchpad, archived), run as `st-lanes.mts run 33 -- <probe> <phases>`. Fixture packs rebuilt
    with `sdxl-illustrious` keys (`mkpacks-live.mjs`); story `SO-P41 Bridge` = prepared Ash and Bram from the kept journey plus pack-bound
    `SO-P41 Pim`; Bram carries `sprites: {pose: "no_such_pose", poses: []}` so the pose path declines him. Showcase POC cast only.
  - Evidence: `C:\dev\so-lanes\reviews\visual-bridge-s2-2026-10-27\` (`vb2\` probe records + `probe.log`, `p41-vb2s2-run1\`, `pilot\`
    (run, key, director answers, images, refs), `pilot-supp\`, `blind\`, `sol-*`, `unblind.mjs`, `sol-unblinded.json`, probe and pack
    scripts). Originals under `C:\dev\so-lanes\33\debug\{vb2,p41\2026-10-27T00-15-16-273Z-vb2s2-real-run1,image-pilot\vb2-pilot*}`.
  - D1 PASS. Real ComfyUI, empty `sprites.builders` (the journey's three SO-P41 entries removed), no `sprites.sceneRecipe`:
    `spriteRecipe` `ready / discovered`, problem null, `sprite-qwen-route-missing` does not fire (`recipe.json`). Cast scene Ash on that
    route: `recipe_source: discovered`, root = Ash's accepted source, 52 s (`cast.jsonl` `ash`). Every automatic Qwen picture and pilot
    render records `qwen_image_2.1_int8_convrot` + `recipe_source: discovered`.
  - D3 PASS (both paths recorded; `look-*.json`, `look-*-diag.jsonl`).
    - Poses off, Ash `a yellow oilskin coat` asked 7.6 s after reload: route already `ready` (discovery answered first), look rendered,
      no lookError, 113 s.
    - To exercise the wait, `/discover` was delayed 25 s in the page (`--delay-discover 25000`): Ash `a green fishing smock` asked 6.6 s
      after reload with `spriteRecipe` still unchecked, waited, rendered `look_1e63a1bf`, no lookError, 134 s.
    - Poses on, member the pose path declines (Bram, no pose in his list): the on-demand expression look ran. First try ended in the
      builder's QA lookError (seam 3 levels, "Render it again"); second try (`a brown leather vest`) rendered `look_5073b901`, 200 s,
      no D3 error either time.
    - Poses on, member without authored poses (Ash, shipped library, `stand_relaxed`): the posed body route ran on the derived builder
      (published the look, then the body). Tries: one cut short by the probe switching poses off, one QA lookError ("no face"), third
      (`a grey knitted sweater`) rendered body set `lp_5c8eaa80`, 120 s. No "Choose an expression reference pack" copy anywhere.
  - D2: author copy PASS; player line not reachable. Tampered Pim pack: Pim leaves the stage; the cast scene alert in Author view names the
    pack and its digest problem ("SO-P41 Pim's visual pack so-p41-pim@773a1c9c96bc is not installed, or the catalog refused it …"),
    576 ms. The cast panel renders only in Author view (`src/runtime/chatPanels.ts:24` `castPanelShown = authorView`), so
    `CastSceneControls`' player branch cannot be shown; noted, not changed. An automatic turn with the tampered pack went to SDXL with
    reason `no-reference` (`tamper.json`). Pack restored afterwards.
  - D4 PASS. `automaticRoute: sdxl`, Pim alone (`auto-d4-sdxl.json`): positive = quality block, `1girl, long silver hair, purple eyes,
    purple witch hat, purple hooded coat` (the `sdxl-illustrious` pack tags), action, place, one shot tag. Director request holds the bound
    place and the pack tags, 0 of 4 spoiler strings.
  - Stage 2 live (`auto-s2-*.json`, everyN 1, group members switched with `/enable` / `/disable`, restored after):
    - On `8fa73c4e`: Pim alone → `qwen / references-ready` (plate on, `aspect {requested: portrait, drawn: reference}`); Bram alone →
      `qwen / references-ready` (twice); Ash and pairs → `sdxl / visible-not-in-cast` whenever the director wrote short names ("Ash",
      "Bram") for cards named `SO-P41 Ash` (D6); Ash once `sdxl / look-pending` (current outfit set by quality while its look was
      being rebuilt). D4 turn `sdxl / setting-sdxl`; tampered pack `sdxl / no-reference`.
    - On `85065989` (D6 fixed): Ash alone (director listed Ash + Pim) → `qwen` with both identities; Ash with Bram enabled → `qwen`; the
      all-three line, director "Ash" short name → `qwen`. All `recipe_source: discovered`, 832×1248.
    - `too-many-visible` and `no-one-visible` were not produced live (the director never listed 3, or nobody); covered by tests only.
    - Placement: every automatic picture placed on its plan's `target` (the cueing reply), 14 of 14.
    - Idle wait recorded on every picture (`idle_wait_ms` 3,032–44,822; the high ones waited out a reply).
    - Stale discard PASS: the cued reply's text was edited during a Qwen render → direct returned "The story or the reply changed while
      this picture was drawn, so it was discarded.", nothing placed (`stale.json`).
  - Controller: no 409 wedge. `/status` after the run: `phase text`, `imageResidency.releaseFailures 0`, `lastReleaseGiveUp null`,
    `sleepStats {sleeps 50, wakes 34, wakeFailures 1, strayWakes 0, wakeReclaims 33}` (the one wake failure predates the probes). The page
    logged 44–50 `POST /api/plugins/story-orchestrator-gpu/lease 409` per probe/pilot run: the broker refusing a second lease while an image
    job held it (retried, every job finished); not the text-wake wedge.
  - Journey on `8fa73c4e`: `node scripts/debug/st-lanes.mts run 33 -- scripts/debug/so-p41-journey.mts run 1 --candidate --keep --label vb2s2`
    → NOT GREEN, 1 miss: gpu-idle 14–15 % > 10 % (the known lane-browser draw, same as vb20). All other 31 steps pass (look, look-rebuild,
    illustration, background, swipe, delete, reload, chat-switch, stale). Against vb20: ComfyUI calls 48 vs 47 (floor ≤ 35, still a miss),
    Artemis 80 vs 86, Sol 29 vs 35; 10 turns / 13 replies in play, 0 silent; 0 stale findings; 0 refusals. Record:
    `p41-vb2s2-run1\record.json`.
  - Pilot: `st-lanes.mts run 33 -- scripts/debug/so-image-pilot.mts run --group 1793060156284 --chat "2026-10-26@21h16m05s959ms" --candidate
    --out <debug>\image-pilot\vb2-pilot`, then `pack`.
    - First attempt stopped at c02: the harness threw when `resetQuality` of an already unset key returned false (harness defect, fixed:
      only a refused set is an error). Rerun into the same `--out` (12 director answers frozen, then 48 renders).
    - 42 of 48 rendered on the first full run. Missing: c04 and c12 qwen-refs (Ash's navy-coat look read as "pending or stale", D7) and
      c11 qwen-refs (`too-many-visible` though the frozen answer listed Bram and Cleo only, D8).
    - Supplement for those 6 renders after the D8 fix: `--only c04,c11,c12 --arms qwen-refs --out …\vb2-pilot-supp` with the same frozen
      director files copied in; before it, the pilot-made duplicate navy look (`look_2e7b87a7`) was removed from Ash's source and
      `sprites.onDemand` set off so the stage could not republish it (lane test data; documented deviation). All 6 rendered on the
      journey's accepted look (`sha256 5c845924…`, the same file as ref-B). Rows merged into `run.jsonl` (`run.main.jsonl` kept).
    - Timing: SDXL median 22 s (max 56), Qwen median 37 s (max 97). c12's frozen answer was taken while Ash's look was ambiguous
      (`routeReason look-pending`), so it carries no Qwen `instruction`; its Qwen prompt fell back to the caption.
    - Pack: 53 images (48 + 5 hidden duplicates), refs A Ash, B Ash navy coat, C Bram, D Cleo, 0 missing.
  - Sol blind rating (`codex exec -m gpt-6.1-sol -s read-only -c model_reasoning_effort=high --skip-git-repo-check -i <4 refs + batch> -o …`,
    ≤1024 px JPEG copies in a folder without the key, two batches of 27/26 images, no tool calls in either log). Unblinded with
    `unblind.mjs key.json sol-ratings-1.md sol-ratings-2.md` (originals only, 24 per arm):
    - qwen-refs: face 4.81, hair 5.00, body 4.97, outfit 4.88, same person 100 %, action 4.29, cast count 5.00, setting 4.63,
      pose/composition 4.75, style 4.50, anatomy 4.67, worth interrupting 4.46; changed-look outfit (c04/c12) 5.0; pair swaps or merges 0 of 8.
    - sdxl-directed: face 1.13, hair 1.22, body 2.53, outfit 1.13, same person 0 %, action 2.75, cast count 3.25, setting 4.21,
      pose/composition 3.38, style 2.75, anatomy 4.54, worth interrupting 1.17; changed-look outfit 2.0; pair failures 6 of 8 (both
      identities replaced in 3, one character absent in 2 c11 renders, one replaced pair).
    - Duplicate agreement: 3 of 5 identical scores, the other two differ by 0.43 and 0.57 mean absolute per image dimension.
    - Caveat that dominates the identity gap: the p41 harness gives each card the showcase avatar, which contradicts the card text
      (`CARD_ART_DEVIATION`, review 18). The Qwen arm draws from the sprites, the SDXL arm from card text plus the director, so SDXL
      identity scores measure that mismatch as much as the renderer. Review 18's arm B controlled for it; this pilot did not.
    - Sol's own note: the strongest images keep sprite identity and stage the action; the main Qwen slip is wrong-hand/wrong-actor
      detail in pairs (c10 pointing character) and daytime weather where night was asked.
  - Opus blind rating: owed. Brief `C:\dev\so-lanes\reviews\visual-bridge-s2-2026-10-27\opus-rater-brief.md`, material in the key-free copy
    `…\blind\`, output `ratings-opus.json`; unblind with `node unblind.mjs pilot\key.json ratings-opus.json`.
  - Defects:
    - D6 (fixed `85065989`): `src/image/autoSceneHost.ts:24` matched the director's visible names to the roster by exact card name only,
      so a short name ("Ash" for `SO-P41 Ash`) sent the picture to SDXL as `visible-not-in-cast`. Now resolved through
      `memory/nameFold` (`resolveName`: card name, id, aliases, one unique word of the card name). Test `autoSceneHost.test.ts` "a visible
      name given as the roster id or one word of the card name resolves to that member" (fails without the change).
    - D8 (fixed `b0cab8e7`): `src/image/runtime.ts:325` ran the references-only early refusal on every scene subject, ignoring a frozen
      director answer's visible list, so a 3-member scene with a 2-person frozen answer was refused `too-many-visible`. The early check now
      uses the frozen visible list when one is given. In `auto` the same early check only decides whether the director is asked for the
      Qwen instruction, so a 3-present scene drawn as a pair still gets no instruction (not changed). Test `autoRoute.test.ts` "a forced
      reference arm checks the frozen answer's visible pair, not every character in the scene".
    - D7 (fixed after this entry, see the D7 entry below; was open): `src/sprites/visualManifest.ts:67-70` `currentVisual` returns null when two looks share a signature with different
      hashes, and `src/sprites/builder/onDemand.ts:115` keys the look set by story + builder config, so the same outfit rendered again
      under another story or another builder config (here the derived builder after the journey's explicit entry was removed) publishes
      a second look for the same signature. From then on that look reads "pending or stale" for the cast scene and the Qwen route, and the
      stage keeps rebuilding it (duplicates seen live for the smock, sweater and navy coat). Fix options: reuse a published look for the
      signature before rendering, or let the newest accepted look win instead of refusing.
    - Harness (fixed `b0cab8e7`): `so-image-pilot.mts` treated a reset of an unset quality as failure.
    - Minor: cast-scene player copy unreachable (D2 above).
  - Gates for the fixes: `npm run gates:quick` green after D6 (165 s) and after D8 (158 s); full `npm run gates`: see the next entry.
  - Cleanup: `so-p41-journey cleanup` (cards, groups, sprites rows, journey story; leaked 0), `so-library remove so-p41-bridge`; no SO-P41
    card, group or visual source left. Residue moved to `C:\dev\backups\story-orchestrator\vb2s2-lane33-residue-20261027\`: 3 character
    folders, the pack image folder, 2 plates, the `visual-packs` folder, 2 group image folders, the orphan bridge chat, and a post-run
    `settings.json`. Lane `sprites`, `display`, `image` restored from ST's pre-run backup `settings_default-user_20261026-232607.json`
    (minus 3 stale SO-P41 visual-source rows it still held). Lane stopped and set to no-model. Landmarks stopped. ComfyUI and the
    controller left as found (running, controller-managed).
- `npm run gates` (full, Storybook included, no `--resume`) on `b0cab8e7`: all green in 278.5 s, first run. build, typecheck,
  typecheck:test, debug:typecheck, lint, test:release, test:replay (32 of 32 killed): ok. jest 904 suites passed, 1 skipped; 10,519 tests
  passed, 1 skipped. test:debug 1,573 + 408 pass / 0 fail; test:plugin 128 / 0; test-storybook:ci 166 suites, 1,005 tests. Main bundle
  `dist/index.js` 1,273,156 B.
- D7 fix 2026-10-27 (unit level; no GPU, lanes or staging). Owner decision, both parts as recommended:
  - Decision 1, reuse before render: a look is a property of the character's appearance, not of the story. Before an on-demand look
    or a posed look base renders, an accepted, published look for the same visual root + look signature is reused whatever story or
    builder config published it; only a genuine miss renders.
    - `src/sprites/builder/onDemand.ts`: the set is `publishedLook(accepted, fields).set` when one exists, else the keyed `look_<key>`;
      a cached hit on the reused set checks the neutral file against the published hash and does not publish again.
    - `src/sprites/poses/bodyRenderer.ts` `lookBase` (new dep `published`, `bodyHost.ts` reads the accepted source): a published base
      whose cached neutral file matches the published hash is the base; otherwise the base renders and publishes as before.
  - Decision 2, newest wins: `visualManifest.ts` `visualChoice(source, signature)` returns `{set, look, shadowed}` = the newest (last
    published) look of that root and signature; `currentVisual` and `publishedLook` are views of it, so existing duplicates heal with no
    cleanup. A republish of an older set keeps its place, so the choice does not flip. The cast scene and the automatic Qwen route
    (`castSceneIdentities`), the stage head (`liveHeadStage.actorLook`) and the posed stand-in (`stageBodies` → `publishedLook`) all read
    `visualChoice`. The chosen set is recorded: `CastSceneIdentity.set`, written by `identityRecord` into the image record. Stale guards
    stay keyed on the chosen look's hash (`castSceneKey`, `currentIdentities`, `verifyInputs`). Visual sources are install-wide settings,
    not chat state, so rollback and replay read the same deterministic choice.
  - Tests (each fails without its part; checked by reverting the part): `onDemandReuse.test.ts` "an outfit already published for this
    visual root is reused under another story and another builder config, never rendered or published again" (+ a genuine miss still
    renders); `bodyRenderer.test.ts` "a look base already published for the visual root is reused whatever story or builder rendered
    it; a changed or missing copy renders"; `visualManifest.test.ts` "two published looks for one signature resolve to the newest, the
    same choice for every reader, and a stale root never wins"; `castScene.test.ts` "a look published twice for the same outfit
    illustrates with the newest copy and records which, instead of reading pending"; `autoScene.test.ts` "a current look published twice
    with different files is ready on the newest copy, not look-pending".
  - `PoseBodies.render` hit the S4 branch ratchet (42 > 40); the reuse moved into `lookBase` (render stays at 40 branches, 150 lines).
  - Gates: `npm run gates:quick` green (after fixing the S4 ratchet and a typecheck:test tuple error). Full `npm run gates` run 1 (no
    `--resume`): RED at test, 1 failure, `onDemandReuse.test.ts` timed out on a fixed 30 ms tick under full-suite load (the new test's
    flake, not the product); the test now waits on apply/failed. Run 2 (full, no `--resume`, fixed tree): all green in 285.8 s. build,
    typecheck, typecheck:test, debug:typecheck, lint, test:release, test:replay (32 of 32 killed): ok. jest 905 suites passed, 1 skipped;
    10,525 tests passed, 1 skipped. test:debug 1,573 + 408 pass / 0 fail; test:plugin 128 / 0; test-storybook:ci 166 suites, 1,005
    tests. Main bundle `dist/index.js` 1,273,207 B.
  - Live: NOT run. Owed: a live re-check that rendering an outfit under a second story or builder config reuses the published look,
    and that a lane with existing duplicates draws the cast scene / automatic Qwen picture on the newest.
- Opus blind rating of the stage-2 pilot (2026-10-27, added after the D7 fix). Same brief, key-free `blind\` copy; unblinded by the lead
  with `node unblind.mjs pilot\key.json ratings-opus.json` → `opus-unblinded.json` (notes in `ratings-opus.md`). Originals only, 24 per arm:
  - qwen-refs: face 4.66, hair 5.00, body 4.72, outfit 4.97, same person 100 %, action 3.96, cast count 4.79, setting 3.58,
    pose/composition 3.92, style 4.58, anatomy 3.96, worth interrupting 3.75; changed-look outfit 4.75; pair swaps or merges 1 of 8
    (c12 s202, roles swapped).
  - sdxl-directed: face 1.06, hair 1.28, body 1.88, outfit 1.19, same person 0 %, action 2.54, cast count 1.92, setting 3.42,
    pose/composition 3.17, style 1.92, anatomy 3.29, worth interrupting 1.50; changed-look outfit 2.5; pair failures 8 of 8 (wrong or
    missing cast in every pair).
  - Hidden duplicates: 5 of 5 identical (mean absolute difference 0).
  - Rater notes: one Qwen image is a six-panel comic grid (img-01), against the recipe's "never panels"; recurring role and expression
    slips (Ash points instead of Bram at the window; Cleo gains glasses); settings often miss the asked storm.
  - Both raters agree on direction and size of the gap (Qwen far ahead on identity, outfit and worth interrupting; SDXL ahead on
    nothing). Opus is the lead's model family, so it is the less independent rating even though blind; Sol stays the independent one.
    The showcase-avatar vs card-text confound (`CARD_ART_DEVIATION`) applies to both.
- D7 live check 2026-10-27 (lane 33, 3090, ComfyUI 8188 via the controller, landmarks 8096 for the run; owner away). Verdict: checks 1-3
  PASS; journey regression NOT GREEN on the known gpu-idle miss only.
  - Served `2ed29119` only through the candidate route (`installCandidateRoute`, `C:\dev\so-bridge2\dist`, served manifest commit asserted,
    `dirty: false`). The "old way" duplicate was made with `9624c32c` (pre-D7, D6+D8) built in a throwaway detached worktree
    `C:\dev\so-d7old`, served the same way, removed after. Nothing staged into the owner's ST.
  - Setup = the journey, kept: `st-lanes.mts run 33 -- scripts/debug/so-p41-journey.mts run 1 --candidate --keep --label d7` (prepared Ash,
    Bram, Cleo; Ash's published look `look_7962158d` = `{"outfit":"a long navy wool coat over the jacket"}`, sha `f97410991a01`).
    Then probe `d7-probe.mts` (archived): story `SO-P41 D7` (id `so-p41-d7`) in a new group, the journey's three explicit SO-P41 builder
    entries removed (derived builder config), so both story and builder config differ from the journey. Showcase POC cast only.
  - Check 1 PASS (reuse). New build, Ash asked the journey's outfit: actor `default -> look_7962158d` (the journey's set), looks 2 -> 2,
    no new `look_*` folder, no still render. 2 ComfyUI jobs, both the blink/talk frames of the reused set (`anim-look_7962158d` was new;
    the journey had not rendered them). Contrast, old build, same request: still rendered ("Change only outfit"), published
    `look_e12f2541` (sha `7e99631285b2`), looks 2 -> 3, 3 jobs (still + 2 frames): the defect reproduced and gave check 2 its duplicate.
  - Check 2 PASS (newest wins). Lane state: two Ash looks for one signature (`look_7962158d`, then `look_e12f2541`). New build:
    cast scene Ash 44 s, placed, no alert, `CastSceneIdentity.set look_e12f2541` sha `7e99631285b2`; automatic turn (Ash alone, everyN 1)
    plan `qwen / references-ready`, picture `qwen` with identity set `look_e12f2541`. No look-pending, no rebuild (looks stayed 3).
  - Check 3 PASS (posed base reuse across stories). Second story `SO-P41 D7 B` (id `so-p41-d7b`, new chat), poses on, Ash (shipped
    `stand_relaxed`) asked the navy coat: body set `lp_2b06656c` drawn from `look_e12f2541/neutral.png` (the newest published base, published
    under `so-p41-d7`), looks 3 -> 3, no new `look_*` folder, no base render. 3 ComfyUI jobs: 1 DWPose proportions read of the base, 2 frames.
  - Finding (not D7, not changed): with ComfyUI stopped by the controller's reclaim after the journey, the on-demand look ended
    `lookError "ComfyUI did not list its models: fetch failed"` before the reuse check: `onDemand.ts` runs `comfyDiscover` and the model
    fingerprints (they key the set) before `publishedLook`, so even a pure reuse needs ComfyUI up and nothing woke it. Rerun after
    `node scripts/local/cli.mjs start-comfy`. Candidate: check `publishedLook` before discovery, or let the look path wake ComfyUI.
  - Journey regression on `2ed29119`: NOT GREEN, 1 miss: gpu-idle 21-34 % > 10 % (the known lane-browser draw; higher than vb2s2's
    14-15 %). All other steps pass (wizard, base, prepare, expressions, frames, rig, poses, play, pose, look, look-rebuild, illustration,
    background, swipe, delete, reload, chat-switch, stale). ComfyUI calls 44 (vb2s2 48, floor 35), Artemis 71, Sol 29; 10 turns / 18
    replies, 0 silent; 0 stale findings; 0 refusals.
  - Evidence: `C:\dev\so-lanes\reviews\visual-bridge-s2-2026-10-27\d7-live\` (`c1-reuse.json`, `c2-old-dupe.json`, `cast-c2-new.json`,
    `auto-c2-new.json`, `c3-posed.json`, `looks-*.json`, `calls.jsonl`, `probe.log`, `d7-probe.mts`, `p41-d7-run1\`).
  - Cleanup: `so-p41-journey cleanup` (cards, groups, sprites rows, the three stories; leaked 0). Residue moved to
    `C:\dev\backups\story-orchestrator\d7-lane33-residue-20261027\`: 3 character folders, 2 group image folders, post-run `settings.json`.
    Lane `sprites` restored from ST's pre-run backup `settings_default-user_20261027-030300.json`. Lane stopped, no-model. Landmarks
    stopped. ComfyUI and the controller left running, controller-managed.
- D9 fix 2026-10-27 (`578ad73f` on `v3.0-visual-bridge-s2`; unit level, no GPU, lanes or staging). The D7-live finding: a look that only
  needed reuse failed `ComfyUI did not list its models: fetch failed` when the controller had stopped ComfyUI (the install-wide Qwen route
  resolved `unreachable` at page load, so no derived builder config; `onDemand.ts` also discovered and fingerprinted before `publishedLook`).
  - `onDemand.ts`: published look + cached still + cached frames apply with no route, discovery, fingerprint or lease; route, discovery,
    fingerprints, base pack and look key are one lazy `prepare()` reached only by a render (frames or still) or a set named by the key.
  - Wake = the existing one: an image lease (`reserveGpu`) makes the broker/controller run `startComfy`, as SDXL renders do (lease, then
    discover). `builder/comfyWake.ts` `discoverWaking`: discovery fails -> a `comfy-discovery` lease -> discover again -> release; still down
    is a precise status naming the tray / `cli.mjs start-comfy`. An `unreachable` route is re-resolved after the wake (`retryDefaultRecipe`).
  - Pose bodies (`bodyHost.ts`) discover through `discoverWaking`. Their look-base reuse cannot skip ComfyUI: the body key carries the
    discovered cutout / second-reference and the proportions read is a DWPose job, so they wake instead.
  - Tests: `onDemandWake.test.ts` (reuse with ComfyUI down and route unreachable: no discovery, no lease, no build; frames needing a render
    wake once, release, re-check the route, render only blink/talk; an unbrokered wake fails with the start hint). All 3 fail on `e3f19b55`.
    `onDemandRecipe.test.ts` adapted (discovery error now wrapped). `errorCopy.json` +1 row (`comfyWake.ts#reason`).
  - `npm run gates:quick` in `C:\dev\so-bridge2`: green (typecheck, typecheck:test, lint, jest 10528 passed / 1 skipped, replay --cached).
  - Not live-checked (no GPU/lanes this task): the ComfyUI-stopped reuse and wake want one lane check.
- Merge prep 2026-10-27: branch `v3.0-merge-bridge` (worktree `C:\dev\so-merge3`) = master `2bb4bf8f` + `--no-ff` merge of
  `v3.0-visual-bridge-s2` `578ad73f` (merge `3cea7708`). One conflict, `src/guide/pages.generated.ts`, regenerated (`npm run docs:guide`,
  `npm run docs:settings`: author guide 76 topics on 8 pages). Everything else auto-merged (guide, guideTopics, schema, storyDiff, validate,
  StoryEditor, errorCopy / ownership-sites ledgers, arrival-findings golden). Campaign story index copied by `npm run worktree:setup`.
  - Main bundle 1,298,651 B (budget 1,300,000; master 1,294,986). Budget unchanged.
  - `npm run gates:quick` (base master): green (jest 10656 passed / 1 skipped).
  - `npm run gates` (no `--resume`, Storybook included) on `3cea7708`: all green in 430.5 s, first run (typecheck, test:replay, typecheck:test,
    build, debug:typecheck, lint, test, test:release, test:debug, test:plugin, test-storybook:ci 167 suites / 1009 tests).
  - Not merged into master, not pushed. Live gate not rerun on the merge (journey regression and the D9 lane check still owed).
- Post-install live check 2026-10-27 (master `727da9cc` staged into ST's slot, media plugin with `GET /packs` installed; lane 33, 3090,
  ComfyUI 8188 via the controller, landmarks 8096 for the run; owner away). No candidate route: the lane served the staged build (manifest
  commit `727da9cc`, bundle `4b3cd2bd…`; `dirty: true` only from two untracked files in the repo root, `.claude/launch.json` and
  `scripts/debug/so-cast-presentation.mts`). Verdict: checks 1, 2 and 4 PASS; journey NOT GREEN on the known gpu-idle miss only; one
  pre-existing defect found (D10).
  - Lane 33: `st-lanes.mts restore-model 33`, `start 33 --headed`. At the end: `so-p41-journey.mts cleanup`, `so-library.mts remove` for
    `so-p41-post` and the two `so-p41-d7*` stories an earlier cleanup left, `stop 33`, `no-model 33`. Landmarks stopped.
  - Probe `pi-probe.mts` (archived), run as `st-lanes.mts run 33 -- <probe> <phases>`. Fixture packs from `mkpacks-live.mjs` (as before).
    Story `SO-P41 Post`: the journey's prepared Ash and Bram plus pack-bound `SO-P41 Pim`, the three explicit SO-P41 builder entries
    removed (derived builder config), no `sprites.sceneRecipe`. Showcase POC cast only.
  - Evidence: `C:\dev\so-lanes\reviews\visual-bridge-postinstall-2026-10-27\` (`pi\*.json|jsonl` + `probe.log`, `net.jsonl` = every
    media/GPU plugin request with status, `p41-pi-run1\record.json`, `journey.log`, probe and pack scripts). Originals under
    `C:\dev\so-lanes\33\debug\{pi,p41\2026-10-27T09-13-20-147Z-pi-real-run1}`.
  - Check 2, `GET /packs` PASS. The installed media plugin answered `200` with the 4 fixture packs (style, identity, 2 places) and
    `errors: []`, with no in-page route (`packs-route-initial.json`). Pim stood from the pack's base asset on the staged build
    (`stage-initial.json`). A tampered Pim pack took her off the stage; after the restore and a reload she stood again (`stage-restored.json`).
  - Check 1, D9 PASS (both halves). ComfyUI was already down when the probe began: the controller had reclaimed it after the journey.
    - Render with ComfyUI down (`d9-wake.json`): page loaded with `spriteRecipe unreachable` ("ComfyUI did not list its models"). Ash
      asked `a red rain cape` 16.7 s after reload: `discover` 400, then a `lease` (granted 44.5 s later while the controller started
      ComfyUI), `discover` 200, `release`; ComfyUI up at 42.7 s, the route re-checked to `ready / discovered` at 47.3 s, then the still
      and frames rendered (4 jobs). Look `look_a0b25136` + `anim-look_a0b25136` published, no lookError, 216 s.
    - Reuse with ComfyUI down (`d9-reuse.json`): outfit cleared, ComfyUI killed (`taskkill` on the 8188 listener, controller showed
      `evicted`), reload (route `unreachable` again), same outfit asked: stage on `look_a0b25136` after 2.2 s. During the 32.5 s run the
      page made 0 `discover`, 0 `jobs`, 0 `lease` calls (only 3 sprite file reads and a reference-pack read through the media plugin).
      ComfyUI stayed down, the route stayed `unreachable`, looks 3 -> 3, no new folder.
  - Check 3, p41 journey on the staged master: `st-lanes.mts run 33 -- scripts/debug/so-p41-journey.mts run 1 --keep --label pi` ->
    NOT GREEN, 1 miss: gpu-idle 13-14 % > 10 % (the known lane-browser draw; vb2s2 14-15 %, d7 21-34 %). All other steps pass
    (wizard, base, prepare, expressions, frames, rig, poses, play, pose, look, look-rebuild, illustration, background, swipe, delete,
    reload, chat-switch, stale). ComfyUI calls 43 (d7 44, vb2s2 48, floor 35), Artemis 64 (d7 71), Sol 26 (d7 29); 10 turns / 16 replies,
    0 silent; 0 stale findings; 0 refusals. The preflight `POST /api/plugins/story-orchestrator-gpu/control/start-comfy` 404 and the
    lease 409s while a job held the GPU appear in earlier runs too.
  - Check 4, automatic pictures, `automaticRoute auto`, everyN 1: PASS with ComfyUI up.
    - Ash alone (prepared): plan `qwen / references-ready`, picture `qwen`, recipe `qwen21-current-look-cast-scene`, `recipe_source:
      discovered`, identity root = Ash's accepted source, idle wait 3,058 ms, placed on the cueing reply (`auto-ash.json`).
    - SDXL fallback: Pim alone with her pack tampered after its digest: plan `sdxl / no-reference`, SDXL picture placed, `prompt_source:
      directed` (`auto-pim-tampered.json`). Pack restored after.
  - D10 (pre-existing, not changed; first run of check 4): with ComfyUI stopped by the controller, an automatic picture fails "fetch
    failed" and wakes nothing. `src/image/runtime.ts:317` (`plan`, from `fa57a898`) resolves the checkpoint with `comfyDiscover()` before
    any lease, so the plan throws before `render` would take one. Both the Ash and the tampered-Pim turns failed this way
    (`directs: fetch failed`, discover 400 x3, no lease); they passed after `node scripts/local/cli.mjs start-comfy`. Manual pictures go
    through the same `plan` (not run live). Fix candidate: discover through `discoverWaking` (as D9's look
    path does), or take the image lease before the checkpoint check.
  - Cleanup: `so-p41-journey cleanup` removed 4 cards, 2 groups, the SO-P41 visual sources and live-head rigs, and the journey story
    (leaked 0). Residue moved to `C:\dev\backups\story-orchestrator\postinstall-lane33-residue-20261027\`: 3 empty character folders, the
    pack image folder, 2 plates, the lane's `story-orchestrator\visual-packs` folder, 2 group image folders, the orphan probe group chat,
    and a post-run `settings.json`. Lane `judge` and `sprites` settings restored from the pre-run copy taken at lane start. ComfyUI left
    running and controller-managed (started with `cli.mjs start-comfy` for check 4).
- D10 fix 2026-10-27 (branch `v3.0-d10-wake`, worktree `C:\dev\so-d10`, base `v3.0-merge-hs-bh` `ed58d2aa`; unit level, no GPU, lanes or
  staging). Every image entry that discovered ComfyUI before taking a lease now discovers through D9's `discoverWaking` (discover; on
  failure a `comfy-discovery` lease makes the controller start ComfyUI, discover again, release). ComfyUI up = one discovery, no extra lease.
  - `image/runtime.ts` `plan`: the ComfyUI checkpoint resolve (`fa57a898`) wakes; `plan` takes an optional signal, `direct` passes
    `run.signal`, so a lapsed run aborts the wake. Covers automatic and manual pictures.
  - `image/autoSceneHost.ts` `qwenCheck` (automatic `qwen`/`auto` route): wakes before the reference check, so a stopped ComfyUI no
    longer reads `media-unavailable` and silently drops to SDXL (with the `st` backend nothing else woke it before routing). Still `null`
    discovery when the wake fails.
  - `image/castSceneHost.ts` `renderQwenJob` (prepared cast scene and the automatic Qwen render): discovery ran before its render lease;
    now wakes.
  - Left as is: `render` (discovers inside its lease), health/workflow-health probes and settings/Studio model lists (a probe must not
    wake an idle ComfyUI), `capabilities.ts`.
  - Tests: `cleanHost.test.ts` D10 pair (ComfyUI down: automatic turn takes `comfy-discovery` then the render lease, draws and places, no
    error; control up: only the render lease); `autoSceneHost.test.ts` (qwenCheck wakes, ready, lease released);
    `castSceneHost.test.ts` (cast scene wakes then renders). All 3 fail with the source change reverted.
  - `npm run gates:quick`: green (typecheck, typecheck:test, lint, jest related, replay --cached).
  - `npm run gates` (no `--resume`, Storybook included): all green in 405.1 s, first run (jest 10669 passed / 1 skipped; test-storybook:ci
    167 suites / 1009 tests).
  - Main bundle 1,254,283 B (base 1,254,258, +25; budget 1,300,000 unchanged).
  - Not live-checked. Owed lane check: ComfyUI stopped by the controller, `automaticRoute auto`, everyN 1: an automatic turn shows
    `discover` fail, one `comfy-discovery` lease, `discover` 200, release, then the picture (qwen for a prepared member, sdxl fallback)
    placed; with ComfyUI up, no `comfy-discovery` lease. Also a manual picture and a prepared cast scene with ComfyUI down.
  - Not merged, not pushed.
- D10 live gate 2026-10-27 (branch `v3.0-d10-wake` `b71c5133`, worktree `C:\dev\so-d10`; lane 33, 3090, ComfyUI 8188 under the controller,
  landmarks 8096 for the run; owner away). Nothing staged into ST (its slot keeps master `727da9cc`), lane 0 untouched, not merged. Verdict:
  checks 1-4 PASS.
  - Serving: `npm run build` in the worktree (bundle `d2726c2ab427`, manifest commit `b71c5133`, `dirty: false`), served to lane 33's
    browser by a CDP route holder (`candidate-hold.mjs`, as in the plan 24 live gate). In page: manifest commit `b71c5133`, `index.js`
    sha256 `d2726c2ab427` = worktree build; 1031 files served, 0 chunk 404s. The probe refuses to run on any other commit.
  - Lane 33: images deliberately ON for this image check (`image` has no `enabled` key on the lane = on by default; `sprites.enabled` on),
    recorded here as the exception to "no ComfyUI from lanes". `st-lanes.mts restore-model 33`, `start 33 --headed`. Prepared cast from
    `so-p41-journey.mts run 1 --keep --label d10prep --only preflight,wizard,story,card-art,base,prepare` (partial by design: 3 bases +
    3 prepares pass; a first try without `card-art` was refused "default picture" and cleaned up). Then the post-install probe, adapted
    (`d10-probe.mts`): fixture packs from `mkpacks-live.mjs`, story `SO-P41 Post` (prepared Ash and Bram, pack-bound Pim), `GET /packs` 200
    with 4 packs and `errors: []`, all three on stage, sprite recipe `ready`.
  - ComfyUI down = the 8188 listener killed (`taskkill`), then a `down` phase that waits until ComfyUI has stayed down for 12 checks
    (60 s) with the controller in `text`, no image lease and text loaded, killing again if anything restarts it. Lease keys are read from
    the request body (`workflowKey`).
  - Harness finding (not a product defect): the first tampered-Pim try killed ComfyUI right after a render. The controller was
    restoring text (`phase: restoring`), and the broker's `freeImages` calls `startComfy`, so ComfyUI was back ~43 s later with no page
    lease (`discover` 400 then 200, no `comfy-discovery`). That run did not exercise the wake and is not counted; the `down` phase exists
    because of it.
  - Check 1, automatic turn, `automaticRoute auto`, everyN 1, ComfyUI down: PASS for both routes.
    - Ash alone, prepared (`auto-ash-down.json`): `discover` 400 at 7.1 s, `comfy-discovery` lease 200 at 49.1 s (controller started
      ComfyUI), `discover` 200 at 50.0 s, release 50.0 s, render lease 85.8 s, 1 job. Plan `qwen / references-ready`, picture `qwen`,
      `recipe_source: discovered`, identity = Ash's accepted base, placed on the reply. No error.
    - Pim alone with her pack tampered after its digest (`auto-pim-tampered.json`): `discover` 400 at 11.0 s, `comfy-discovery` lease 200
      at 49.4 s, `discover` 200 at 50.2 s, release 50.4 s, SDXL checkpoint lease 86.7 s, 1 job. Plan `sdxl / no-reference`, SDXL picture
      placed. Pack restored after (byte-identical to the original).
  - Check 2, ComfyUI up (`auto-ash-up.json`): Ash, `qwen / references-ready`, placed; `discover` 200 x4, one lease (the render),
    0 `comfy-discovery`. PASS.
  - Check 3, ComfyUI down, PASS for both:
    - Manual picture, a real click on the last reply's "Illustrate this moment" (`manual-manual-down.json`): `discover` 400, one
      `comfy-discovery` lease 200 at 24.7 s, `discover` 200, release, SDXL lease, 1 job, 1 picture placed (`sdxl / not-automatic`),
      84.7 s.
    - Prepared cast scene, Play page "Draw current-look cast" with Ash and Bram (`cast-cast-down.json`): a `discover` 400 when the
      workspace opened (health probe, no wake, as designed), then `renderQwenJob`'s `discover` 400, one `comfy-discovery` lease 200 at
      38.8 s, `discover` 200, release, render lease, 1 job; placed with both members' current-look identities, no alert, 121 s.
  - Check 4, ComfyUI unstartable, PASS (`auto-ash-blocked.json`): ComfyUI held down, then a stub on 127.0.0.1:8188 answering 503 to
    everything (`block8188.mjs`; no controller config change), so the controller's `startComfy` spawn could not bind and exited. Automatic
    Ash turn: `discover` 400, `comfy-discovery` lease 409, no render lease, 0 jobs, no picture. Error (also in
    `storyOrchestratorImage.status().lastError`): "ComfyUI did not answer (ComfyUI /object_info answered 503.), and the GPU controller could
    not start it (Owned ComfyUI process exited before becoming ready.). Start it from the tray or with node scripts/local/cli.mjs
    start-comfy." No "fetch failed". The error reaches no toast (as before D10). Stub stopped, then `node scripts/local/cli.mjs
    start-comfy`.
  - Evidence: `C:\dev\so-lanes\reviews\d10-wake-2026-10-27\` (`d10\*.json` per check, `probe.log`, `net.jsonl` = every media/GPU plugin
    request with status and lease key, `run-*.log`, `candidate.log`, `journey-prep.log`; the prep journey record dir; the probe, pack,
    holder and stub scripts; lane `settings.pre-run.json`). Originals under `C:\dev\so-lanes\33\debug\{d10,p41\...d10prep-real-run1}`.
  - Cleanup: `so-p41-journey cleanup` (errors 0, leaked 0) and `so-library.mts remove so-p41-post`. Residue moved to
    `C:\dev\backups\story-orchestrator\d10-lane33-residue-20261027\`: 3 empty character folders, the pack image folder, 2 plates, the lane's
    `story-orchestrator\visual-packs`, the probe group's image folder and orphan chat, and a post-run `settings.json`. Holder stopped,
    `stop 33`, `no-model 33`, then the lane's `settings.json` restored to the pre-run copy (story-orchestrator block, tag map, active group;
    compared equal). Landmarks stopped. ComfyUI left running and controller-managed.
- Fair SDXL arm, 2026-12-12 (Claude, owner asked for the Qwen vs SDXL comparison). Removes the `CARD_ART_DEVIATION` confound of the
  2026-10-27 pilot: there the SDXL arm got card-text identity (Ash "short copper hair, mustard rain jacket", Bram "grey beard, knitted
  sweater") while the sprites show a red-haired girl in a green tunic and a young knight in plate armour.
  - Arm `sdxl-packtags`: the same 12 cases, seeds 101/202, sizes and the director's action/setting/shot tags, with each character's
    identity rewritten as Danbooru tags read off the accepted sprites (what a correct `sdxl-illustrious` pack would supply) and the
    card-contradicting negatives dropped. WAI v17 through ComfyUI directly (owner's `WAI_Illustrious_v17` workflow values: euler_ancestral /
    normal, 28 steps, cfg 6), ~7 s an image, 24 renders. Qwen arm reused unchanged (the 24 pilot originals, supplement for c04/c11/c12).
  - Blind pack 53 (24 + 24 + 5 hidden duplicates), the review-18 brief, one fresh Opus rater with the folder only. Evidence:
    `C:\dev\so-lanes\reviews\image-route-fair-2026-12-12\` (`blind\`, `key.json`, `sdxl-packtags-cases.json`, `render.py`,
    `ratings-opus.json|md`, `opus-unblinded.json`).
  - qwen-refs: face 4.91, hair 4.94, body 4.69, outfit 4.97, same person 100 %, action 4.00, cast count 4.92, setting 3.50,
    pose/composition 4.00, style 4.58, anatomy 4.38, worth interrupting 3.83; changed-look outfit 5.0; pair cast < 4: 0 of 8.
  - sdxl-packtags: face 2.59, hair 2.81, body 3.56, outfit 2.59, same person 6 %, action 2.58, cast count 4.54, setting 3.42,
    pose/composition 3.29, style 2.17, anatomy 3.50, worth interrupting 2.42; changed-look outfit 2.75; pair cast < 4: 3 of 8
    (identity bleed between the two characters).
  - Duplicates 5 of 5 identical. Best 3 all Qwen, worst 3 all SDXL. Rater note: SDXL images are moodier (storm, lightning) but swap
    hair colours, invent badges and tabards and merge pairs; Qwen keeps identity but drifts to stiff poses and ignores the storm.
  - Verdict: correcting the identity tags narrows the gap (SDXL worth 1.50 -> 2.42, face 1.06 -> 2.59) but Qwen still leads on every
    identity and composition dimension; setting is a tie. The auto route (Qwen when every visible character has a prepared look, SDXL
    otherwise) stands. Single rater, the lead's model family; Sol not asked this round. Gameplay comparison still owed.
