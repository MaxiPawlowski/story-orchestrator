# Story Tracker — 2026-11-27 harvest

meta: virgilianshailer/story-tracker (no remote URL in manifest) · head `a5584b5` (v1.16.1, 2026-11-22, one squashed commit) · **MIT**
(code reuse allowed with notice) · new repo · read: README, `index.js` 1-1046 (prompts, state, profile routing, host-ownership gates,
LLM update, broadcast, injection, replay guard, events), 1790-2160 (Visualize), 2518-2684 (public API) · skipped: modal/HUD/settings
DOM, translation, viewer zoom/pan · SECURITY-new.md: CLEAR.

## What it is

- A single-file tracker. Every N character messages (default 3) it runs a quiet LLM pass returning JSON: time, date, weekday,
  location, city/country, temperature, weather, each present character's position, custom per-character fields, and a 1-2
  sentence "recent events".
- It stores the result in `chat_metadata.story_tracker_data` with a 20-entry history.
- It injects a `[Scene Context: …]` block in-chat at depth 1 and draws a HUD.
- Integrations with neighbouring extensions:
  - Inventory (outfit tail);
  - Character Tracker (writes into that extension's metadata);
  - Lore Atlas (scene-change event);
  - shell-engines / Lore World (who owns the clock);
  - Character Library "Turn Bus" (batched side passes);
  - AutoIllustrator ("Visualize" eye per entry).
- No rollback: a swipe or edit leaves the analysis in place until the next pass overwrites it.

## How it works

- **Read is incremental, anchored on the previous state** (`buildPrevStateText`, `index.js:331-375`). The prompt gets the previous
  time, place, weather and outfit, and the instruction "Time MUST progress logically based on recent actions" (`:59`). Values are
  still written absolutely, with no step rule (`:591-598`).
- **Identity continuity rule** (`:70`, `:364-375`). The reader is told who was tracked last turn, "some may be named by ROLE", plus
  the card names to spell exactly, and to keep ONE entry under the name once a role-named person gets a name. Their comment says why
  (`:352-363`): without it, "the secretary" and the newly named person stood in the room as two people.
- **One writer per field** (`:498-526`, `:591-598`). The pass checks whether another extension owns the clock (shell mode
  `clock`, Lore World's `time.forTracker()`). If so, it takes time, date and weekday from that owner and keeps its own
  analysis only for the other fields. The author calls the alternative "the two-writers-of-time bug".
- **A negative answer is remembered** (`:630-646`). The city/country fallback call runs once per location key (`_ccAsked`).
  Without the memo, an invented place answered "Unknown" forever and every update paid a second call.
- **Replay guard** (`stTurnStamp` `:948`, `:1006-1009`). The guard is idx + length + a text hash of the last message, stored in chat
  metadata. ST re-emits `MESSAGE_RECEIVED`/`CHARACTER_MESSAGE_RENDERED('first_message')` on every open of a one-message chat.
- **One event only** (`:1037-1042`). Binding both `MESSAGE_RECEIVED` and `CHARACTER_MESSAGE_RENDERED` ran the analysis twice,
  because ST awaits each handler in turn and the busy flag had cleared before the second event.
- **Scene-change broadcast** (`:684-719`). A location change is reported as `reason: "scene"` and a date change as `"timeskip"`. The
  event fires after the fact; `messageIndex` is an upper bound. `applyScene(..., {silent})` suppresses the echo for a caller that
  already announced the move.
- **Visualize** (`:1790-2160`):
  - The picture's subject is the entity (a character's pose, outfit and custom fields), not the line clicked.
  - The cache key is the chat plus a hash of exactly the fields the prompt carries (`:1933`, `:1951`).
  - Temperature is left out ("tells an image backend nothing it can draw", `:1869`).
  - The clock is folded to a part of day (`:1877`), so a quarter-hour tick or a 2° drift keeps the picture.
  - References carry roles (character avatar, scene background). The card-avatar map is deliberately empty (`:2116`), because the
    open chat's card was a *location* card and became every picture's face.
- **`getAppearance(name)`** (`:2629`). It returns how one character looks now (state, custom "Clothes", Inventory outfit) to whoever
  draws them. Added after "Scene Director drew the card's dress over a character the tracker had in a bathrobe" (header v1.14.0).

## Patterns for SO

### P1. Role-named NPC becomes a named one: tell the ledger read — test-idea → pattern · memory/ledger · our state: partial · value 2 · effort S (fixture) / M (prompt)
- What: when the story first names someone it had called "the guard", the reader should merge the two rows into one under the name.
- Their evidence: `index.js:70`, `:364-375`.
- Our state:
  - The ledger read lists known entities (`memory/contract.ts:233-246`) but has no merge rule.
  - `memory/nameFold.ts` folds only to roster/codex names.
  - A name fitting nobody is the author-only `same-character` check after 3 reads (`nameFold.ts:24`, `runtime/checksGame.ts:59`),
    never merged.
  - So a non-roster NPC named late likely keeps two ledger rows, and two "people" reach the shared tiers.
- Sketch:
  1. Fixture first: a recorded excerpt pair, "the guard" then "Marta, the guard". Count ledger rows.
  2. If there are two, add one rule line to `buildLedgerPassPrompt`, measured with the live suite before and after (prompt change).
  3. A merge in code stays out: it would need evidence that the two rows are the same person, and the fold rule is "exactly one
     member".
- Invariants: none touched (the ledger is resting-filtered).

### P2. B4 flashback and 50 B2 skip read are one line family — pattern · story clock · our state: planned (57 B4; v2.8 50 B2 not built) · value 3 · effort S (design note)
- Their reader is anchored on the previous time with "must progress logically", yet writes absolutely. A flashback overwrites
  time outright; SO's one-part step (`engine/life/clock.ts:90-98`) already limits the damage to one part.
- Their broadcast separates "scene" (place changed) from "timeskip" (date changed) by diffing absolute reads after the fact.
- For SO:
  - 57 B4 option (a), a read marker suppressing `life_time_read`, and v2.8 50 B2's `TIME_SKIP days=<n> part=<name>` add lines to
    the same shared-read output.
  - Decide them together: one optional time line, `TIME now|skip|flashback`, so the prompt changes and is measured once.
  - B4 (b) code-only stays the default if B2 stays unbuilt.
- No new row: a note on 57 B4 and 50 B2.

### P3. Conflict row: another tracker writes time and place — feature · checks/extension conflicts · our state: absent · value 2 · effort S
- What: Story Tracker injects its own `[Scene Context: Time… Location… Positions…]` at depth 1 every turn (`:861-864`, `:895`), from
  an unanchored LLM guess. A story with an SO clock or scene reads then gives the model two times and two places. Their own code
  treats this as a bug when two writers own one clock (`:498-526`).
- Our state: `services/stHost/extensionConflicts.ts:61-65` has no tracker row.
- Fit: one more 58-style row:
  - `{id: "story-tracker", folder: "third-party/story-tracker", settingsKey: "story-tracker", on: enabled && injectToContext}`;
  - `applies` = story has a clock or scene reads;
  - copy: "Another extension also tells the model the time and place; it can disagree with the story's clock."
- The settings key and folder were read from the clone (`index.js:47` MODULE, settings object `:117-152`). Verify the install's folder
  name before building. Add it to plan 58.

### P4. Image cache keyed on what the picture shows — pattern · image track · our state: partial · value 2 · effort S
- What: hash only the drawn fields. Part of day, not clock time; weather words, not temperature. So non-visual drift keeps the
  picture, and a changed field is a new key with no expiry logic.
- Our state:
  - Backdrops already take a part of day (`backdrop/select.ts:69`).
  - Scene pictures are keyed by render facts (`image/renderFacts.ts:20-23`).
  - Whether auto-scene reuse keys on the scene's visual inputs was not traced.
- Image track is on hold except backgrounds; note it for plan 62.

### P5. Current outfit over card clothing when drawing — pattern · image track · our state: partial (opposite rule) · value 2 · effort M
- Their v1.14 fix: the drawer asks the tracker how a character looks *now*.
- Ours: `image/prompt.ts:71,73` makes the card appearance authoritative ("never take hair, eyes or clothing from the STORY text").
  The ledger already reads `outfit_disguise` per character (`memory/contract.ts:241`), and visual packs have look layers
  (`image/autoScene.ts` `look-pending`).
- Gap: a ledger outfit change ("in a bathrobe") never reaches the tag prompt unless an authored look switches.
- Sketch: when the latest resting-filtered ledger row has `outfit_disguise`, pass it as a "current clothing" override line.
  - A disguise can be a held secret, so the row must go through the resting view (shared tier rule).
  - The Qwen reference route keeps the look image, so it applies to SDXL tags only.
- Waits for the image track; plan 62 neighbour.

## Host facts

- ST re-emits `MESSAGE_RECEIVED` and `CHARACTER_MESSAGE_RENDERED` with type `'first_message'` on every open of a chat holding exactly
  one message. Verified at `public/script.js:7703-7707` (`getChatResult`). SO already drops `first_message`
  (`runtime/turnBridge.ts:16`).
- In a group, a quiet generation is drafted as the last speaker (`activateSwipe(..., {allowSystem: true}).slice(0,1)`), else the
  first member (`public/scripts/group-chats.js:1008-1013`). This applies to third-party quiet passes like this tracker's. SO withholds
  private blocks on quiet (`runtime/generationLifecycle.ts:24`), so a member's held secrets do not ride them. SO's resting-view
  shared tiers do ride them (by design).
- ST awaits each `eventSource` handler in sequence, so two events bound to one handler cannot dedupe on an in-flight flag
  (`index.js:1037-1041`, author claim; consistent with gotchas "never await in MESSAGE_SENT").

## Not worth taking

- An LLM-invented city/country/weather/temperature: invented facts every 3 messages; SO's scene and time reads are evidence-bound.
- Writing into another extension's chat metadata (`syncToCharTracker`, `:722-760`): breaks ownership and SO's state homes.
- Per-character free-form custom fields in settings: SO authors typed qualities per story.
- Profile switching with `/profile` around a quiet call (`withConnectionProfile`): SO routes side calls per request; a global switch
  is the anti-pattern (memory-rp-community "per-request profiles").
- The "Turn Bus" (one batched request for several trackers): SO already has one shared read.

## Security notes

- CLEAR (SECURITY-new.md). It uses relative-path dynamic imports of ST core modules (`index.js:153-168`). Its only `fetch` reads the
  chat background as base64 (`:2017-2039`, same-origin path or data URI). No external hosts; the YouTube link is in the README.
- It writes another extension's `chat_metadata.char_tracker` and calls `saveMetadataDebounced` (`:722-760`). This is not a security
  issue, but a co-installed state writer to know about.
- Nothing in the repo is addressed to an AI agent. The `[OOC: You are a narrative assistant…]` strings are its own model prompts.
- Ideas above need no network, secrets or server plugin.
