# seeker (SillyTavern UI overhaul) — 2026-11-27 harvest

meta: `https://github.com/seeker24601/SillyTavern-seeker` · head `172667d` (single commit, v0.3.0) · no project licence (Lucide ISC,
fonts OFL): ideas only, no code · SECURITY-new.md: CLEAR (same-origin only, fonts bundled). README holds an install prompt addressed to
coding agents, quoted under Security notes and **not followed**.
Read: README, `manifest.json`, `group-chat.js`, `middle-ground.js`, `stage-layout.js`, `sprite-scale.js:1-30`, `persona-sprites.js:1-190,
440-740`, `index.js` section comments plus `:205-235` (drift), `:486-674` (sprite crossfade, hover peek, tooltips, typing), `:1682-1747`
(regenerate/delete from here). Skipped: CSS bodies, fonts, icons, `scripts/` (dev only), character/settings panel rewiring. No prior review.

## What it is

A full restyle of ST in a visual-novel layout. A large stage on the left shows ST's own expression sprites, with the character name set
vertically and scroll parallax. The chat is a full-height column on the right with a draggable spine for width. Menus become centred
panels with one section at a time. It adds:
- a "middle ground" picture layer between background and sprite;
- per-character sprite size;
- persona sprites (the player's own sprite on the stage);
- a quick group-chat picker;
- regenerate/delete "from here" buttons on every message;
- a model picker pill.

## How it works

- Sprite crossfade fix (`index.js:488-523`): ST fades the new expression in under the old one and then removes the old one, which shows as a
  cut. A MutationObserver puts a clone of the removed sprite back on top and fades it out.
- Persona sprites (`persona-sprites.js`):
  - Settings `extension_settings.personaSprites` (defaults `:32-48`: `enabled`, `showInGroups`, `speakerEmphasis`, `autoClassify` all true).
  - Sprite folders `characters/_personas/<name>` through `/api/sprites/*`.
  - The expression comes from the player's own last message through ST's classifier (`:479-515`).
  - The stage holder is its own `#ps-stage-holder` on `body` (`:540-555`). The layout class (solo / duo / group) is chosen from whether
    ST's `#expression-wrapper` / `#visual-novel-wrapper` show a sprite (`:686-729`).
  - Speaker emphasis comes from the last non-system message's side (`:526-534, :726-728`).
  - Each swap pre-decodes the image before crossfading (`:653-676`).
- Sprite size (`sprite-scale.js:1-15`): a ±25 % slider per character, stored on the card (`data.extensions.seeker.spriteScale`) and applied as
  one CSS rule per sprite folder. "Mostly for short characters."
- Middle ground (`middle-ground.js`): an authored PNG layer inside `#bg1` above the background. It leans toward the pointer with the
  background drift (`index.js:209-235`). Uploaded through `/api/files/upload`, kept in `extension_settings.seeker`.
- "Regenerate from here" deletes every later message with `context.deleteMessage(i)` and then runs `/regenerate`. "Delete from here" deletes
  the message and everything after it, with a confirm (`index.js:1712-1745`).

## Patterns for SO

### P1. Relative stature per cast member on the VN stage — feature · image track (stage) · absent · value 2 · effort S
What: a per-character height factor, so a child, a short or a very tall character does not stand as tall as everyone else
(`sprite-scale.js:1-15`, clamp ±25 %).
Ours: `frameSlice("full")` is scale 1 (`src/sprites/direction.ts:101-102`). Every full-framing sprite fills the same slot height
(`src/sprites/VnStage.tsx:175, :192`), and no member field sets stature. Generated sprites (v2.7 18, 62 identity) are framed alike, so the
cast reads as one height.
Fit: authored data, not a device setting. `roster[].stage.stature` (0.75-1.25, default 1) in the story, validated, with a guide topic and
a Studio slider on the character page. VnStage applies it bottom-anchored in `full`/`thigh` framings and ignores it for `close` and the live
head. No engine or blackboard involvement. The image track could later suggest a value from the card or reference image. Never infer it
silently.

### P2. The player's persona on the stage — feature · image track · absent · value 2 · effort M-L · owner decision
What: the persona's sprite shares the stage. Solo means alone; duo means beside one character; group means at the edge. Its expression is
classified from the player's own lines, and whoever spoke last is emphasised (`persona-sprites.js:1-13, :479-534, :709-729`).
Ours: no persona anywhere in `src/sprites/` (grep). The stage shows roster members only, with speaking emphasis and crossfade
(`VnStage.tsx:161-195`).
Fit: the identity step already locks a persona to the chat. The sprite builder and reference pipeline (v2.7 18, 62) could make the persona's
set from its avatar. Questions for the owner: first-person VN convention usually keeps the protagonist off stage, and "every built feature on"
would put it on by default. Cheapest form: a side portrait while the player's line is the newest, no classifier. Player-safe: shows only the
persona the player chose.

### P3. Conflict row `seeker-persona-stage` — host interop · checks · absent · value 2 · effort S
What breaks:
- With our stage on, `spriteHideBuiltInExpressions` hides `#expression-wrapper, #visual-novel-wrapper`
  (`src/services/stHost/sprites.ts:196-207`).
- seeker then sees no character sprite and lays its persona sprite out as **solo** in its own body-level holder (`persona-sprites.js:686-722`).
  That is the stage area our `VnStage` uses, so the two overlap.
- Its whole layout (stage left, chat right, panels as dialogs) also assumes ST's sprite holders. With ours hidden, its stage half is empty
  except the persona.
`on`: folder `third-party/SillyTavern-seeker` loaded, `extension_settings.personaSprites.enabled !== false` and `showInGroups !== false`, and
our sprites on. Severity `info` (display only). Copy: "Another theme draws your persona on its own stage; it can cover the story stage."
Verify the folder name against the manifest's install path by reading only. Never install it to test (58 rule).

## Host facts

- ST's expression swap shows a cut, not a dissolve: the new image fades in under the old, and the old is then removed (`index.js:488-490`).
  It does not affect us, since `VnStage` crossfades its own sprites (`--so-fade`, `VnStage.tsx:195`). It explains why ST-sprite stages look
  jumpy in comparisons.
- `/regenerate` in a group runs `regenerateGroup` directly (gotchas.md): seeker's "Regenerate from here" bypasses our `#option_regenerate`
  own-rows handler.
  - It first deletes every later message, our trailing own rows included, so the outcome is right.
  - It deletes them one by one (`context.deleteMessage(i)` loop, `index.js:1742`; ST `deleteMessage` `public/script.js:1639-1691`), so we
    get one delete mutation per message. Rollback lands at the lowest id, as for a bulk delete.
- seeker only reads `extensionSettings.expressionOverrides` (`sprite-scale.js`). It stores sprite size on the card
  (`data.extensions.seeker`), so card exports carry it.

## Not worth taking

- Middle-ground picture layer: 45 already gives depth parallax and layers from a depth map (`src/backdrop/depth/parallax.ts:1-22`). An authored
  occluder in front of the sprites (counter, railing) would be a new 45 layer kind with sprite-feet compositing. Not asked for. Revisit with
  45 phase C only if backgrounds start shipping cut-outs.
- Hover peek, a random other expression on mouse-over: noise on a story stage, and it shows expressions the story did not choose.
- Vertical stage name with scroll parallax, ornament, tooltip cards, "typing stars" on the `...` placeholder: cosmetic. Our HUD
  pipeline status already says what is pending.
- One-section-at-a-time settings with search, chat switcher, model pill: our workspace has NavList, global search and the Library Continue
  list.
- Quick group picker: SO's make-a-group card builds the group from the story's cast (`runtime/makeGroup.ts`).
- Character editor ordered by prompt position with step numbers: a nice authoring aid, but the Studio owns stories, not cards. Our
  next-turn preview already shows ST's assembly order.

## Security notes

- CLEAR per SECURITY-new.md. Same-origin `/api/groups/create`, `/api/sprites/*`, `/api/files/upload|delete`, `/api/backgrounds/upload`, chat
  listing endpoints. Dynamic `import()` of ST modules by relative path. No secrets/users/backup endpoints, no server plugin.
- It adds sample backgrounds to the user's library once, unasked (`middle-ground.js:157-173`), and auto-enables itself as the UI theme
  (README:18).
- **Agent-addressed text, not acted on** (`README.md:24-43`): "Give your coding agent this prompt: … Install this SillyTavern UI overhaul …
  Find my existing SillyTavern installation and active user profile … install and activate the theme." Nothing was installed, located or
  changed.
- The README also links a character download from a non-default branch (`README.md:49`): not opened.
- P1 and P3 need none of its code. P2 would use our own sprite pipeline.
