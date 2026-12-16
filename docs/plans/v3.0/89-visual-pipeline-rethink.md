# v3.0 89: visual pipeline rethink (prep vs play)

Status: PROPOSED 2026-12-12 (Claude, on the owner's request after the plan-20 fair arm). Nothing built. Owner decides the open
questions at the end before any build row starts.

Inputs: plan 20 Gate record 2026-12-12 (fair SDXL arm), 18 e2e review, 80 image quality, 41/33/36/74, 45 backdrops, 39 sprite
motion, 44 in-chat elements, 71 playtest fixes, 88 (beat look-ahead). Owner guidelines 2026-12-12:
- expensive work at story preparation (multi-model, layered, sequential, no time limit, must run on the local 3090); fast work in play;
- CSS motion is a prototype: try it on real characters, refine and enrich it; GPT-6.3 Astra takes video natively and may help;
- generated characters look dated ("90s anime"); the cover Qwen image is the bar; improve prompting and the base;
- support card creation, in-chat images, evolving sprites and dynamic backgrounds, each with a reason behind it.

## 1. What the evidence says

- Qwen Image 2.1 wins identity by a wide margin and is the only route whose pictures match the sprites: fair arm worth 3.83 vs
  SDXL 2.42, same person 100 % vs 6 %, pair bleed 0/8 vs 3/8 (20 Gate record). Setting is a tie; Qwen's weak spots are stiff
  reference poses, ignored weather/time, wrong actor in pairs.
- The cost problems were all in play, not in rendering: director call 20-67 s, ~88 s plan-to-picture, +25-35 s on the next reply
  from text sleep/wake (18); depth evicting text (71 F4); loops swapping text out 138 s (71 C19); stale-art side work 40-90 s a turn
  (71 C45). Everything rated well is prep-time work (card base, looks, expressions, frames, poses, rigs, depth, loops, stills).
- Style is inherited, never chosen: every Qwen recipe says "preserve ... art style" of image 1 (`src/sprites/builder/recipes.ts:49-50`,
  `:67`, `src/image/castScene.ts:91`). The base comes from whatever card art exists; the wizard makes cards with no art (41:52), the
  showcase base came from `demo-art.py` (Qwen 2512, "clean anime visual novel character art, soft cel shading"). Story
  `illustrations.style` reaches only the SDXL director; style packs are resolved but nothing renders from them (no consumer of
  `style.recipes`, `src/sprites/packs/scene.ts:129`). So the dated look is a base-art and style-anchor problem, not a model problem.
- Qwen 2.1 does text-to-image and editing with the same weights (one resident model, no swaps), so it can make the base too.
- Wan 2.2 i2v on a sprite (ad-hoc 2026-12-12, loop recipe 4 on Ash, lite 384x576x29 @12 fps, 81 s): identity kept, subtle motion
  (MAE vs frame 0 up to 8.9), closes to 0.96. Evidence `C:\dev\so-lanes\reviews\image-flows-site-2026-12-12\media\video\`.
- GPT-6.3 Astra is listed in opencode (`openai/gpt-6.3-astra`, released 2026-12-11) with native video input (press reports;
  untested here). The harness bridge has only ever passed images (`sprites/liveHead/synthesis/visionRequest.ts`).

## 2. Principles

1. **Two phases.** Prep = story/cast preparation: owner-started, resumable, cached by content hash, runs with the text model unloaded
   (GPU exclusive), any number of models and passes, may run overnight. Play = cache lookups and cheap work only; GPU work only in the
   idle window, never evicting or sleeping text, at most one job queued, one model family resident (Qwen).
2. **Every visual has a reason**: a trigger tied to story structure (checkpoint, place, codex latch, chapter, look change), never a timer.
   Retire "every N replies" and open-ended automatic pictures.
3. **One backbone.** Qwen 2.1 for characters, looks, scenes and places. SDXL stays only as the fallback for people with no prepared look
   until S1b says whether Qwen text-to-image beats it there; if it does, SDXL leaves the play path (no checkpoint swap ever in play).
4. **Style is chosen once, at the root.** A story style anchor (preset prompt + one style reference image) is applied when the base art
   is made; every later edit inherits it through "preserve art style".
5. **Machines rate, the owner decides.** Prep loops render N candidates and a vision critic picks or rejects against the references and
   the style anchor; the owner accepts the result once per character/place.

## 3. Flows

| Flow | Phase | Reason / trigger | How |
|---|---|---|---|
| F1 Card art (new) | prep | wizard creates a character, or a card has no/weak art | Qwen text-to-image with the story style anchor, 4 seeds; critic picks; base cleanup + BiRefNet cut-out; reference views |
| F2 Sprite pack | prep | story is prepared | expressions, blink/talk frames, poses from a demand list derived from the story (checkpoint moods, authored looks), not a fixed set |
| F3 Evolving sprites | prep + play | story state changes a character | predictable changes (authored outfits per chapter, injuries a checkpoint grants) pre-rendered at prep; cheap layers (wet, dirty, bandage) as region decals; unpredictable looks rendered in the idle window and shown from the next turn, never blocking |
| F4 Places | prep | story declares places (`place_backgrounds`) | Qwen text-to-image per place in the style anchor; variants as edits of that image (night, rain, snow, damaged) so the place stays the same place; depth + mask per variant; optional loop only for author `"pre"` places |
| F5 Dynamic background | play | `story_time`, weather quality, place change | pick the prepared variant, crossfade; a place the living director invents gets a still in the idle window |
| F6 In-chat image | prep mostly | see section 4 | focus shots and title cards prepared; key moments rendered after the reply in the idle window |
| F7 Scene picture (route B) | play | only through F6 key moments | Qwen cast scene with refs + the prepared place image as plate (plan 20 stage 5) |
| F8 Motion | browser | stage events | CSS/WAAPI kept, enriched per section 5 |
| F9 Loops / cinemagraph | prep | author `"pre"` place | Wan only at prep; play never renders video. Default stays off (owner 2026-11-27) |
| F10 Depth | prep | every prepared place variant | moves out of play; the 10 s floor stops mattering |
| F11 Live head | prep | unchanged | rig at prep, WebGL in play |

Prefetch: when 88's look-ahead says a beat is likely next (`scene.headingTo` p >= threshold), its place variant or key-moment picture
may start in the idle window ahead of time.

## 4. In-chat images: uses that the VN stage does not cover

The stage already shows who is here and where. An in-chat image earns its place only when it shows something the stage cannot:
- **Focus shot (recommended first).** An object or clue up close (letter, map, wound, artifact) when its codex entry latches. Authored
  codex entries may carry `image` text; rendered at prep, so play cost is zero. Ties to disclosure: shown only once latched.
- **Title card.** Chapter seal or scene break: a wide establishing shot of the new place with the chapter/scene title. Prep, per chapter.
- **Key moment.** A fired transition or quest end marked `illustrate` by the author (or living director): one Qwen cast scene with refs
  and place plate, rendered after the reply in the idle window, placed under it. Budget about one per chapter.
- **Gallery.** Key moments and focus shots collect in the Journal, the "CG gallery" of visual novels; the "Previously..." block reuses them.

## 5. Motion with real characters

- M1: replace the placeholder cast with prepared real sprites (showcase June/Tobin/Wren, p41 Ash/Bram/Cleo) in the motion recordings
  (`so-cast-presentation.mts`).
- M2: GPT-6.3 Astra as a motion critic: feed each recorded clip (webm) with a rubric (weight, timing, readability, overshoot, staging);
  tune durations/easings; re-record. Needs the harness bridge to pass a video attachment (spike S3).
- M3: richer vocabulary on prepared assets: per-character motion profile (energy, weight) drafted at prep from the card; pose-to-pose
  crossfades using prepared pose frames for gestures; camera push-in on emphasis; lighting tint from `story_time` (39 next-plan items).
- M4 (optional tier): Wan idle loops for featured characters at prep (~81 s lite each), shown instead of the still when idle.

## 6. Spikes, cheapest first (floors declared before any run)

- **S1 Style.** 4 style presets (e.g. current "clean anime VN, soft cel"; modern gacha key-visual; modern anime screencap, thin lines, soft
  gradients; painterly semi-realistic) x 3 characters, Qwen text-to-image, 4 seeds. Blind rating (Sol + Opus) on modernity, appeal,
  consistency + owner pick. Floor: the chosen preset beats the current one on appeal by >= 0.5 with no identity/anatomy dimension lower.
  - **S1b.** Qwen text-to-image vs SDXL for an unprepared NPC from card text, 12 cases x 2 seeds, same rubric. Floor for dropping SDXL
    from play: Qwen worth >= SDXL worth.
- **S2 Place variants.** 6 places x 4 variants as Qwen edits. Floor: rater "same place" >= 90 %, variant fidelity >= 4.
- **S3 Video critic.** Check opencode passes a webm to `gpt-6.3-astra`; 3 clips rated twice (agreement). Floor: same verdict >= 2 of 3.
- **S4 Prep runner.** Design only: a resumable job list (Qwen batch, then Wan batch, then depth batch) with per-item hashes, progress UI,
  ETA; measure one full showcase story (3 characters, 4 places).
- **S5 Focus shot.** One codex entry with `image` text through prep to latch; live check on a lane.

All runs: local 3090, ComfyUI started only for the run, lanes with images off except the run's own, test casts only (no campaign).

## 7. Retire / change

- Retire automatic pictures every N replies and the generic `pictureCue`-gated scene pictures; F6 replaces them.
- Move depth and loops out of play (F9, F10). Background route A (`purpose: background`, SDXL) retires once F4 exists.
- Danbooru canonicalisation (41 H16i) only matters if SDXL stays in play after S1b.

## Decisions 2026-12-12 (owner)

- Q1: GPT-6.3 Astra allowed for visual critic roles only (motion clips, image QA); authoring, wizard, Ask and rating stay on Sol.
- Q2: open. A style moodboard (series suggested by the owner's ChatGPT talk + three contrast picks by Claude, 42 characters) waits
  for the owner's votes: `C:\dev\so-lanes\reviews\style-moodboard-2026-12-12\index.html` (outside the repo, wiki-hosted images).
  The S1 presets are built from those votes.
- Q3: all three in-chat uses (focus shot, title card, key moment); budget per chapter as proposed in section 4.
- Q5: the prep runner runs only when the owner starts it; never scheduled.
- Q4: open (the campaign hold covers its sprites, poses and the X6 animation job; spikes use test casts meanwhile).
- Q2 moodboard votes (owner 2026-12-12): liked Genshin Impact (series favourite), FGO Babylonia, Wistoria, SAO Alicization, Fire
  Emblem Engage, Silent Witch (one favourite: colour and composition), Tales of Arise 2D art; neutral Frieren ("bland"), Granblue
  (designs fine, drawing not); disliked Fate/strange Fake ("looks old", face shape), Metaphor ReFantazio, Unnamed Memory
  (watercolour look). Priorities: eyes first, then face/anatomy, hair, level of detail. Eye colour should differ from hair
  colour (no monochrome characters).
- Style brief for S1 derived from the votes: young-adult faces with soft jaw and small nose (never aged or realistic), large
  detailed eyes with layered highlights and a gradient iris, crisp clean lineart, cel shading with polished soft gradients in
  hair and eyes, rich saturated palette, high costume detail; never watercolour, painterly, sketchy or thick lines. No series,
  studio or artist name goes in a prompt, and no reference image from those works is used in the product.
- S1 arms: A gacha-premium polish, B modern TV-anime flat cel, C vivid graphic palette, D light-novel cover lighting, plus the
  current prompt as baseline; 3 test characters each, blind rating plus the owner's pick.

## S1 record 2026-12-12 (style presets)

- Qwen 2.1 text-to-image (int8 convrot, Qwen3-VL 8B encoder, 25 steps, cfg 1, 832x1216), 5 arms x 3 test characters x 2 seeds
  = 30 images; ~14 s per image warm (36 s cold). Pack, key, prompts, page: `C:\dev\so-lanes\reviews\style-s1-2026-12-12\`.
- Blind rating (Opus subagent, one rater), mean per arm, appeal / eyes / face / modern / detail:
  - A gacha-premium polish: 4.67 / 4.17 / 4.33 / 4.67 / 4.83
  - D light-novel cover: 3.83 / 3.50 / 4.00 / 4.00 / 3.67 (2 of 6 flagged painterly)
  - C vivid graphic: 3.00 / 3.50 / 3.67 / 3.17 / 3.83 (1 artifact)
  - B modern TV flat cel: 2.83 / 3.33 / 3.50 / 3.33 / 2.83
  - base (current prompt): 2.67 / 3.17 / 3.33 / 3.33 / 3.00
- No aged faces in any arm. Best 3 all arm A; worst 3 base and B; per-character best all arm A.
- Floor (appeal +0.5 over base, no regression): A passes (+2.0). Owner pick pending on the voting page.
- Owner votes (blind, 2026-12-12; love 2, yes 1, neutral 0, no -1), mean per arm: D light-novel cover +1.17 (6 of 6 positive, the
  one love), base +0.33, B 0.00, A -0.17, C -0.83. Owner and Opus disagree on A: its men read as boys (the "youthful, soft jaw,
  small nose" words); A's witch was liked. Owner's pick decides: D is the S1 winner. Votes in `owner-votes.json`.
- Next (S1b round 2, proposed): D as the base, A's eye and costume detail words, explicit "adult in his/her twenties", no
  "youthful" for men; same 3 characters + 2 new ones, owner vote again.
- S1b round 2 (2026-12-12): 11 test characters (7 women incl. thief, archer, cleric, warrior, dark-skinned sorceress; a bard;
  an elderly archmage and an elderly herbalist) x arms D (unchanged) and E (D + A's eye/hair/costume detail, no "youthful", age
  in each character's text) x 2 seeds = 44 images, ~14 s each. Pack and page: `C:\dev\so-lanes\reviews\style-s1b-2026-12-12\`.
  Owner votes (blind): no "no" at all; D mean +1.05 (4 loves), E +1.14 (6 loves); elders came out old (owner liked half, neutral
  on the rest). Owner: "mucho mejor". Decision: **E is the style anchor prompt** (age-neutral, ties or beats D). Owner note:
  the thief's hands are hidden or broken in nearly every image; F1 needs a hands check (critic) and poses that show hands.
  Unrequested revealing outfits appeared on the warrior and sorceress: F1 adds outfit modesty to the character text when wanted.
- cfg 1 means the negative prompt has no effect; style comes from positive words only.

## S2 record 2026-12-12 (place variants as edits)

- Qwen 2.1: 3 bases text-to-image (tavern interior, forest path, castle courtyard; 1216x832, 14 s) + 4 edits each (night, rain,
  snow, damaged; "same image, same camera ... change only ..."; ~22 s). Files and pairs: `C:\dev\so-lanes\reviews\place-variants-s2-2026-12-12\`.
- Blind same-place check (Opus subagent, 12 real pairs + 6 decoy pairs of different places): 12/12 real judged same place,
  0/6 decoys; layout kept 4.33/5, change quality 3.83/5. Floor (same place >= 90 %) passes.
- Problems: weather edits on an interior put rain and snow indoors (quality 1-2); one night edit added objects (lamp post,
  cabins); slight reframing on several; edits come back 1248 wide instead of 1216 (32 px drift), so F5 crossfades need a
  resize/align step; a frozen scene kept a flowing fountain. F4 rules: interiors get time-of-day and condition variants only
  (weather shows through windows), outdoor places get weather; the critic checks "nothing added".

## S3 record 2026-12-12 (Astra 6.3 as motion critic)

- opencode 2.3.0: a video attachment is not delivered as video (Astra answers "CANNOT SEE VIDEO" with tools forbidden; with
  tools it extracted frames with ffmpeg on its own).
- Frame-sheet fallback (16 fps tiles with timestamps, image attachment): 2 stage clips x 3 runs, same scores each run, verdict
  2/3 and 3/3 alike; fixes concrete (anticipation dip, overshoot + settle).
- codex 0.177.4 (`npx -y @openai/codex@0.177.4 exec -m gpt-6.3-astra -i clip.mp4`, read-only sandbox; installed codex is 0.160):
  Astra reads the video through the hosted `video_understanding.video_view` tool, no shell. Control clip with known events
  answered correctly. Critic on the same 2 clips x 3: identical scores and verdict 3/3 on both, and it caught a small entrance
  rise the frame sheet missed. Floor (same verdict >= 2 of 3) passes. **M2 uses codex + video**; frame sheets stay the fallback.

## S4 design 2026-12-12 (prep runner)

What exists (code map 2026-12-12): sprite builder with durable per-set cache `so-sprites.json` (key + sha, `files.mjs:175`),
depth and loop files keyed by content, serial `ImageQueue`, `SpriteBatchLease`, broker `control/unload|load|automatic` and
`openImageBurst`, partial demand helpers (`posesToPrepare`, `preTargets`, `changedLookIssues`, `stagePackIssues`,
`castInventory`), one story-level button `#so-prepare-poses`, deterministic pixel/face QA. Missing: one demand list, a job
ledger, a runner that resumes, place generation and variants, a vision critic in the product, a codex image field.

1. **Demand list** (pure, `src/prep/demand.ts`, lazy): from the story record and the style anchor, one row per asset
   `{id, flow F1-F10, inputs, key}`; key = content hash of recipe + inputs + model fingerprints + style anchor id/rev (same
   rule as `editKey`). Sources: roster cards (F1 card art, reference views), `stagePackIssues`/`posesToPrepare`/
   `changedLookIssues` (F2 pack, F3 predictable looks), `place_backgrounds` + checkpoint backgrounds (F4 base + variants:
   interiors time/condition only, exteriors + weather, only the variants the story's time/weather qualities can reach),
   parallax setting (F10 depth), `loop: "pre"` (F9), codex entries with a new `image` field (focus shots), chapters (title
   cards). Already-present files with a matching key are done.
2. **Ledger**: media plugin file `user/files/so-prep/<storyId>/prep.json`, rows `{key, flow, status pending|running|done|
   rejected|failed, attempts, sha, qa, ms}`; written per item, so a reload, crash or Stop loses at most the running item.
   Resume = rebuild demand, skip done keys. Story edits change keys, so only touched assets re-render.
3. **Runner** (page-driven first, lazy chunk, one `RunOwnership`): refuse while a chat generation runs; broker
   `control/unload` + one `openImageBurst` for the whole run (new `stHost/gpuBroker` `controlGpu`), `automatic` restore on
   finish, Stop or error. Order by dependency and model: style anchor -> card art -> sprite base -> expressions/frames/poses ->
   reference views -> place bases -> variants -> depth -> focus shots -> title cards -> loops (optional, last, Wan). Owner-started
   only (Q5). A server-side runner in the media plugin is phase 2, only if page-driven runs prove fragile.
4. **Critic**: stills go through a vision rater moved from the harness (`scripts/debug/lib/sheetRater.mts`) into the product
   on the authoring harness route (Sol; Astra 6.3 allowed for image QA): identity vs references, hands, face, "nothing added"
   for variants, style match. Reject -> new seed, at most 2 retries, then `rejected` for the owner (never silently kept).
   Deterministic QA (face/eyes/seam) runs first and costs nothing. Motion critique (M2) stays a development tool through codex
   (`codex exec -i`), not a product call: the harness bridge has no codex transport.
5. **UI**: Studio page "Prepare story" (Presentation group): demand table grouped by flow with done/missing counts, time
   estimate, Start / Stop / Resume, per-item status and the rejected review grid (accept anyway, re-roll). Play attention
   banner check `story-not-prepared` (degrades, "N pictures still to prepare"), linking to it. `#so-prepare-poses` folds in.

Estimate from measured numbers (Qwen 2.1 int8, 3090: T2I 14 s, edit 22 s, first load +22 s; depth 14-68 s; Wan lite loop 81 s)
for a typical story of 5 cast and 8 places:
- card art (4 candidates + 2 reference views + cut-out) ~2 min per member: 10 min
- sprite pack (base, 6 expressions, blink + 4 mouths, 2 poses) ~5-7 min per member: 25-35 min
- places (base + 3 variants + depth) ~2 min each: 16 min
- 8 focus shots + 4 title cards: ~5 min
- critic retries ~+15 %: total about 1 h; optional loops +12-40 min.
Owner-facing claim: "about an hour for a 5-character story, resumable".
Build order when approved: demand list + ledger + runner on places (F4, the newest flow) first, then card art (F1), then fold
sprites in. Floors: a resumed run re-renders nothing done; restore leaves text loaded; no item kept that the critic rejected.

## Build plan 2026-12-12 (owner: "add everything you've recommended on the plan and build it", plus S5)

Branch `v3.0-89-prep`, worktree `C:\dev\so-89-prep`. Order: places first (newest flow), focus shots (S5), then card art and
sprites fold in. Each build closes on `npm run gates:quick`; the merge on `npm run gates`.

- **B1 pure (engine + prep):**
  - `BackgroundEffect.prompt` (what the place looks like; makes it preparable). Variants come from what the story already
    declares: each checkpoint's `effects.backdrop` (or `backdrop_defaults`) `time`, `weather`, `indoor`. Interiors get time
    variants only (night, dusk), exteriors also weather (rain, snow, fog). Condition variants (damaged) wait for an authored
    field.
  - `CodexFact.image` (focus shot prompt: the object or detail the fact reveals); validated, diffed, in the guide.
  - `src/prep/style.ts`: style anchor prompts (character E, place style), variant edit instructions with the S2 rules
    ("nothing added", time-only indoors), modest-outfit and visible-hands wording for card art.
  - `src/prep/demand.ts`: demand rows `{id, flow, name, prompt, base?, variant?, key}` for places, variants and focus shots;
    key = content hash of recipe + prompt + style anchor rev + model names.
  - `src/prep/variant.ts`: `variantFileName(base, variant)`, `variantFor(backdrop)` (time/weather to variant).
- **B2 host files:** media plugin routes `GET/PUT /prep/:story` (ledger `user/files/so-prep/<story>/prep.json`); prepared
  images saved as ST backgrounds (`<base>.png`, `<base>__night.png`, ...) and focus shots under `user/images/so-focus/`;
  Qwen 2.1 graphs (text-to-image, edit with an `ImageScale` back to the base size so variants align).
- **B3 runner** (lazy chunk, `RunOwnership`): refuses while a chat generates; broker `control/unload` + one image burst,
  `automatic` restore on finish/Stop/error; dependency order bases -> variants -> focus shots; ledger per item; resume skips
  done keys. Critic: deterministic checks first, then a vision rater on the authoring route (identity/hands/"nothing added"/
  style), 2 retries, then `rejected` for the owner.
- **B4 UI:** Studio page "Prepare story" (Presentation group) with counts, estimate, Start/Stop/Resume, rejected grid;
  check `story-not-prepared` (degrades) on Play linking there.
- **F5 play:** when a background applies, the variant matching the checkpoint's backdrop time/weather is used if prepared,
  else the base; lookup only, no GPU.
- **S5 focus shot:** the discovery card shows the fact's prepared image when its fact latches; live check on a lane.
- Later builds: F1 card art (Qwen + style anchor E, 4 candidates, critic, cut-out, reference views), F2/F3 sprite packs into
  the runner, title cards, key moments, gallery, M3 motion polish with the codex critic.

## Gate record 2026-12-12 (B1-B4, F5, S5 on branch v3.0-89-prep, not merged)

Built (commits d5640649c, ebb7b0d2f, c5f52c788):
- B1: `BackgroundEffect.prompt` (600 chars, plain), `CodexFact.image` (300 chars, plain), guide text + compact topics;
  `src/image/prep/{style,variant,demand}.ts` (style anchor rev 1, variant rules: interiors time only, exteriors + weather;
  variants reachable from beat/default backdrops, the clock and a `weather` quality; keys chain variant -> base).
- B2: media plugin `prep.mjs` (allowlisted Qwen nodes + `EmptySD3LatentImage` + `ImageScale`, one owned save per job,
  candidates in `user/images/so-prep-candidates/`, promote to backgrounds or `user/images/so-focus/`, never overwrites a
  file Prepare story did not make, ledger `user/files/so-prep/<story>.json`); page client `stHost/prepFiles.ts`;
  `image/prep/graphs.ts` (edits scaled back to the base size, so variants align: fixes the S2 32 px drift).
- B3: `image/prep/runner.ts` (order, resume by key + file, 3 attempts with new seeds, rejected never promoted, variant
  without base fails, stops on lost ownership) + `critic.ts` + `runnerHost.ts` (refuses while a reply is written, broker
  `control/unload` + one image burst, per-item lease outside turns, `control/automatic` restore in `finally`; critic on the
  authoring route when it is a harness, else "Not checked by the picture critic" in the ledger).
- B4: Studio Presentation -> **Prepare story** (`#so-prepare-story`, `#so-prepare-start|stop`, `[data-so=prep-row]`
  with status), stories `Studio/PrepareStory`.
- F5: `runtime/sceneBackground.ts` shows the prepared variant (`image/prep/scenePick.ts`) for the beat's backdrop
  time/weather or the blackboard's time, else the authored background.
- S5: the journal card (`[data-so=discovery-card]`) shows a learned fact's focus shot (`[data-so=discovery-focus]`);
  a missing file hides the image and keeps the text.

Gates:
- `npm run gates:quick` (worktree): green in 356 s — lint, typecheck, typecheck:test, jest whole suite (package.json
  changed), Storybook all stories, defect replay --cached.
- `node scripts/release/tmpGuard.mjs --test server-plugin/story-orchestrator-media/prep.test.mjs media.test.mjs`: 5 + 26 pass.
- `npm run build`: compiled; main bundle 1,242,882 B (budget 1,300,000).

Not done / NOT green:
- Full `npm run gates` not run: other sessions were running gates and the playtest integration tonight (one run at a time).
- **Live gate not run**: it needs `npm run plugins:install` (new media routes) and an ST restart on the shared install,
  which the playtest session (plan 93) asked to hold tonight and during the 2026-12-13 playtest. Owed: lane run with the
  demo story (`test/prep/prep-demo.story.json`: tavern night, forest rain, a codex letter focus shot), Prepare story
  from the Studio, then play to the forest beat and the letter fact. Until then the merge waits.
- Check `story-not-prepared` (Play banner) not built: needs prep status on the snapshot; next build.
- Critic only runs when the authoring route is a harness that takes images (opencode Sol by default).

## Merge record 2026-12-13 (owner decision relayed by the plan 93 session: prep and place loops into today's playtest)

- Added after the 12-12 record: night/dusk variants of backgrounds already installed (no prompt needed; the saga has 0
  prompts, 74 installed places -> 148 variants), shorthand string backgrounds read in the demand list (Studio drafts are
  raw), loops pre-render the prepared variants of a `loop: "pre"` background and `pre` never loops an unplanned still
  (no mid-game Wan render).
- Rebased over plan 88 (codex `replaces` and `image` coexist). `npm run gates` all green (affected, no --resume) in 406 s on
  2e2b165d5 over 8d4f92e25; an earlier full run was green except 2 test:debug rows that failed on master too (pin bumps;
  fixed on master c366f3ea7) and one inlineMount timing row (3/3 in isolation).
- Install switch `display.backdrop.loops` goes to "lite" for the playtest. After it: switch it back off, or give every other
  story `backdrop_defaults.loop: false`, or their places go "auto" and render loops mid-game (plan 93 relays this to the owner).
- Loop places: 6 places / 24 checkpoints picked privately (campaign `notes/plan89-loop-places.json`), authored by the plan 88
  session. Loops pre-rendered by `C:\dev\so-lanes\reviews\plan89-loops\prep-loops.mts` (product recipe and keys, media
  plugin `writeLoop`, Astra 6.3 critic via codex, 3 attempts, a place with any failing still loses all its loops).

## Prep and loop run 2026-12-13 (adolion-saga, owner ST, quiet GPU profile)

- Night/dusk prep: 134 variants (148 reachable minus 14 the background already shows). Edited and passed: 90 (78 first round,
  12 second). Colour-graded fallback (owner decision, refused twice): 44. Failed: 0 (3 hit a GPU lease conflict and passed on
  Resume). Run 14:15-15:59Z plus Resume, about 1 h 50 min; draw ~27 s each, critic (authoring route, Sol 6.2) in batches of
  at most 4 images.
- Fixes found by the run (merged, gates green each time): JPG references as PNG; failing item recorded, run goes on; draw
  without waiting for the critic, batches capped at the harness's 4 images; night instruction no longer asks for new lights;
  variant check allows small new lights (re-check of 23 round-1 candidates: 7 pass, all 5 with lights in absurd places refused);
  colour-grade fallback (ComfyUI core nodes, ledger `graded`).
- Place loops (Wan 2.2 5B lite, Astra 6.3 via codex as critic, 3 attempts, a place with any failing still loses all loops):
  6 places picked, 3 base loops passed, then night/dusk loops for those 3: 1 place passed all three stills, 2 lost theirs
  (variant loops refused for warping and motion). 1 place / 1 checkpoint keeps `loop: "pre"`; the plan 88 session sets
  `loop: false` on the other 23 checkpoints (private list `notes/plan89-loop-places.json`). Render ~36 s, critic ~35 s.
- Environment found: the controller in Automatic kept retrying the text model while commit was short and stalled a Wan render
  (66 min). The owner set a fixed 48 GB pagefile (CommitLimit 79.9 GB); commitGuard stays on. Images ran with text on manual
  hold; Automatic restored after (Artemis loaded).
- Install switch `display.backdrop.loops` = lite for the playtest. Afterwards: back to off, or `backdrop_defaults.loop: false` on
  every other story, or their places render loops mid-game.

## Backdrop GPU fix 2026-12-16 (owner: "el background animado activo esta consumiendo mucha gpu"; branch v3.0-backdrop-perf)

As built (stage only; settings defaults and loop tiers unchanged):
- Video base draws at the loop's own rate: the loops provider returns `loopFps` (the shape's fps, lite 12 / full 24), the
  controller puts it on the video base (`BackdropBase.fps`); unknown rate = 24 (`stats.ts` `VIDEO_FPS`; the element exposes no
  reliable rate). With no effect layer and no transition a frame is drawn only when the video's `currentTime` moved
  (`renderer.videoFrameDue`). Was 60 whenever a video was present.
- Effect layers: undeclared `fps` = 30 (`LAYER_FPS`, was 60); declared rates kept (rain/snow/embers/dust/fireflies particles and shimmer
  still declare 60). Parallax 60 -> 30, smoothness kept by a pointer boost: 60 for 300 ms after the pointer moves
  (`POINTER_BOOST_MS`). Crossfades and tint/intensity easing still draw at 60 while they run.
- Render scale cap 1.5x -> 1.0x dpr (`cover.ts` `renderScale`, `RENDER_SCALE_CAP`); no test pinned 1.5.
- Pause on window blur: host seam `focused()`/`onFocus()` (`stHost/backdrop.ts` `pageFocused`/`onPageFocus`, window
  focus/blur), the frame loop stops with the last frame on screen and the video pauses; resumes on focus.
- `storyOrchestratorBackdrop.stats()` adds `drawnPerSecond` (draws over the last 5 s) and `targetFps` (0 when the loop is idle).
- Expected frames drawn per second: video only 60 -> 12 (lite) / 24 (full); video + undeclared/30 fps layers 60 -> 30;
  still + drift/fog/flicker/cinemagraph 60 or 30 -> 30; any window without focus -> 0. Pixels per frame on a 2x display
  -2.25x (1.5^2). Not yet measured live (no ST/GPU use from this session).
- Tests: `stage/stats.test.ts` (new), `stage/controller.test.ts` (3 pacing/focus cases), `stHost/typedResults.test.ts`
  (allow-list `pageFocused`).
- Gate record 2026-12-16: `npm run gates:quick` green (typecheck, typecheck:test, lint, jest affected, storybook affected,
  replay --cached); `npm run gates` -> `gates: all green (affected) in 411.1s` (no --resume). Not merged, not staged; live
  measurement of `stats().drawnPerSecond` on a lane is owed.

## Unresolved questions

1. AGENTS.md says never use Astra; the owner now proposes GPT-6.3 Astra for video critique (and maybe image QA). Allow it for those
   critic roles only?
2. Style presets for S1: any reference artists/games/shows the owner wants as the target "modern" look?
3. In-chat images: focus shots + title cards + key moments, or a subset? Budget per chapter?
4. Images are on hold for the campaign (2026-10-15, backgrounds reopened 11-08): do these spikes run on test casts only until the
   owner reopens the campaign track?
5. Prep runner may hold the GPU for an hour or more: run only when started by the owner, or also schedule overnight?
