# ST-Prompt-Template (EJS) — 2026-11-27 harvest

meta: `https://github.com/zonde306/ST-Prompt-Template` · head `49bc7ed` (new repo) · AGPL-3.0: ideas only, no code ·
SECURITY-new.md: CAUTION (runs JS from cards, lorebooks, presets and replies) · read: README, `docs/features.md` (template
processing, content injection, @INJECT, decorators, settings), `src/modules/handler.ts` (all), `src/modules/ui.ts:1-30`,
`src/utils/evaluate.ts`, `src/utils/prompts.ts:100-224`, `src/function/ejs.ts:60-220`, `src/function/variables.ts` (`precacheVariables`,
`checkAndSave`, `clonePreviousMessage`), `src/function/regex.ts:60-90`. Skipped: `src/3rdparty/*` (vendored ejs, sandbox), code editor,
`docs/reference.md`, `libs/`, `dist/`. No prior review.

## What it is

Runs EJS (`<% %>` JavaScript) wherever ST text goes: presets, cards, lorebook entries, the outgoing prompt and rendered replies.
State lives in variables at three scopes (global settings, `chat_metadata.variables`, per message per swipe in
`message.variables[swipe_id]`). Lorebook entries become program parts through title tags (`[GENERATE:BEFORE]`, `[RENDER:AFTER]`,
`[InitialVariables]`, `@INJECT pos=…`) or `@@` decorators (`@@if <js>`, `@@preprocessing`, `@@iframe`, `@@preload`). A reply that holds
`<% setvar(...) %>` changes state when it renders. The MVU stack builds on it (`extension-research-2026-11-08/mvu-helper.md`).

## How it works

- Prompt pass: TC at `GENERATE_AFTER_DATA` (skipped for `main_api === 'openai'`), CC at `CHAT_COMPLETION_SETTINGS_READY`; every message's
  content is regex-processed then evaluated, with `[GENERATE:n:BEFORE|AFTER]` entries spliced around message n and `@INJECT` entries
  inserted last (`handler.ts:174-407`). Nothing in the prompt is exempt: preset, lore, extension injections, chat history.
- Scan pass at `WORLDINFO_ENTRIES_LOADED` (`handler.ts:76-172`): removes special-title entries from the scan arrays, removes entries whose
  `@@if` is false, replaces `@@preprocessing` entries with evaluated copies (content and keys), force-activates `@@activate` entries
  through `WORLDINFO_FORCE_ACTIVATE` (`worldinfo.ts:197`) and dedupes them.
- Render pass (`handler.ts:409-619`): with `raw_message_evaluation_enabled` (default **true**, `ui.ts:16`) a reply containing `<%` is evaluated
  once and `message.mes` is overwritten, then `updateMessageBlock` (`:488-524`): no `MESSAGE_EDITED`. The displayed HTML is evaluated again
  each render. `message.is_ejs_processed[swipe]` is stored on the message (`:608-610`).
- On `CHAT_CHANGED` (`makeLast`) it re-renders every message in dry-run mode (`:740-749`); a dry-run render whose HTML contains `<pre>`
  re-emits `CHARACTER_MESSAGE_RENDERED(id, 'preload')` "so other extensions see it" (`:596-606`).
- Swipe/continue prompts read variables from the message before the reply (`prepareContext(-1 - isInPlace)`, `:36, :43`).
- A filter regex `/<%…%>/g` is pushed into `extension_settings.regex` (prompt only, user input and AI output) so chat-borne code is not
  re-run in prompts (`:846-861`, `regex.ts:85`). It does not cover extension prompts.
- `@INJECT` probability uses `Math.random` (features.md:375-381).

## Patterns for SO

### P1. Lore present while a gate holds — feature · lore/game layer · absent · value 3 · effort M
What: `@@if variables.stage === 2` keeps an entry in the scan only while a condition on current state is true, and drops it as soon as it
is false (`handler.ts:105-108`, features.md:797-812). Reversible, not latched.
Ours: lore follows the replayed checkpoint path plus monotonic switches: transition consequences and earned life effects
(`src/runtime/worldInfoGates.ts:28-39`, `earnedWorldInfo` `:51-52`). 49 pressure thresholds add more latching switches
(`49-situations-and-pressures.md:75`). Nothing turns an entry on only while, say, `trust >= 3` or `is_night`, and off again when it stops.
Fit: story data, not code. `lore_while: [{ when: GateNode, world_info: {enable, disable} }]` (story or checkpoint level), evaluated with the
existing pure gate evaluator against the current blackboard inside `worldInfoPlan`. The blackboard already rolls back, so rollback ≡ replay holds
without a detector. Scan mode recomputes per scan at no write cost. File mode writes one batched flip per boundary at most. Entries join the
gated-entry census, so the normaliser rests them off. Guide topic, validation (refs exist, gate keys declared), Studio row.
Use: time-of-day lore (`is_night` is derived, v2.8 50), mood/relationship lore, faction-band lore without three checkpoints.
Invariants: none broken. It must not read a held-secret key into a shared tier: the gate reads only the blackboard and the entry text goes
through the same scan as authored lore.

### P2. Conflict row `ejs-template` — host interop · checks · absent (58 G-rows pattern) · value 2 · effort S
What breaks with it installed (by code read):
1. Model-derived text that SO injects (memory tiers, hearsay, canon, the warden note) is EJS-evaluated at generate time
   (`handler.ts:250-330`). A `<%` that a read copies from player or model text runs as page JS. PT's own chat filter regex does not cover
   extension prompts (`:855`, placements 1, 2).
2. Default `raw_message_evaluation_enabled` overwrites saved `mes` of any reply containing `<%` with no edit event: the 58 G2 silent-rewrite
   path (`:519-523`).
3. `@@if` / `@@activate` / special titles on entries in a story's books change the scan arrays after our first-observer pass
   (`:95-171`). Inert unless an author writes them.
`on`: folder `third-party/ST-Prompt-Template` loaded and `extension_settings.EjsTemplate.enabled !== false` (`ui.ts:6, :60-73`).
Severity `degrades`, applies always (item 1 needs no story feature). Copy: "Another extension runs code it finds in prompts; story memory
built from chat text reaches it."
Mitigation, optional and only while the row is on: escape `<%` to `<%%` in SO-injected model-derived text. EJS prints `<%%` as `<%`
(features.md:481-503), so the model sees the original bytes, and the escape is deterministic per text, so no prefix churn.
Add to 58 as G4. Do not install PT to test: stub folder and settings as G1-G3 do (`58-extension-conflict-rows.md:85`).

### P3. Prompt-ready event split for host-side prompt edits — host-fact/test-idea · payload · present · value 1 · effort S
PT edits TC prompts at `GENERATE_AFTER_DATA` and CC at `CHAT_COMPLETION_SETTINGS_READY`. Depending on listener order (not
checked), SO's payload capture may read the prompt before PT's edits, and the next-turn preview is built without them. Either way, with PT
on, what we record can differ from what was sent. Note only. When P2's row is on, a payload golden should say "post-processing extension
present".

## Suspected SO defects

- **Medium-low: a render event for an OLD message commits a boundary.** The TurnBridge takes any `CHARACTER_MESSAGE_RENDERED` /
  `MESSAGE_RECEIVED` whose type is not `first_message|extension` (`src/runtime/turnBridge.ts:16-20, :93-94, :171`). It dedupes only through
  `turnKeys` (`:190-194`), and those are cleared on every chat change (`reset()` `:153-160`, called `:274`). `commitBoundary(at)` passes the id
  through (`src/runtime/runtimeManager.ts:255`), and `normalizeContext` has no monotonic clamp (`src/engine/engine.ts:547-552`), so a boundary
  commits with `lastMessageId` moving backwards and the counter advancing. Mechanical counters and transitions get one extra evaluation
  with no new turn.
  Host trigger: PT re-emits `CHARACTER_MESSAGE_RENDERED(id, 'preload')` after `CHAT_CHANGED` for every already-processed message whose HTML
  holds `<pre>` (`handler.ts:597-606, :740-749`). Same class as Deep Swipe (58 G3).
  Proposed guard (one line, TurnBridge): ignore a render for `id < engine.lastMessageId` unless a mutation marked it (regeneration/swipe
  bookkeeping already exists in `regeneration.ts`), and journal it. Needs a no-model fixture that emits the event for an old id after a
  reopen and expects no boundary. Verify that a legitimate path never renders an older id first. Group regenerate re-adds at the same
  index, which is `>=`.

## Host facts

- ST's own decorators are only `@@activate` / `@@dont_activate` (`public/scripts/world-info.js:100`). PT's other `@@` lines are its own, and
  per its docs PT drops unknown `@@x` lines (features.md:766-770).
- `WORLDINFO_FORCE_ACTIVATE` takes `{world, uid}` entries and adds them to the scan (`world-info.js:1020-1026`). Any extension can push lore
  past SO's scan view this way. Our gate never sees it.
- PT stores state on chat messages (`message.variables[]`, `variables_initialized[]`, `is_ejs_processed[]`, `variables.ts:820-840`), all saved
  in the chat file. Harmless to SO but present in run headers/diffs of a PT install.
- `checkAndSave()` saves the chat only when `autosave_enabled !== false` and the default is false (`variables.ts:694-697`, `ui.ts:13`), so PT's
  chat-open re-render does not save behind our back by default.

## Not worth taking

- EJS / JS in story content, `[InitialVariables]`, schema-validated variables: SO stories are typed data. Running author code is the CAUTION
  verdict itself. Same call as mvu-helper.
- `@INJECT` position/role/regex insertion: `INJECTION_REGISTRY` owns depths. Prompt layout is quality-rated (architecture §Local text
  backend). Random probability breaks seeded chance.
- "Instruction blocks apart from knowledge blocks" (features.md:221-277): plausible, but a layout change needs a blind rating. No evidence
  here beyond the author's claim.
- `injectPrompt`/`getPromptsInjected` (lore feeding a preset's CoT section): would put story text inside the thinking scaffold. The owner
  wants thinking on, and this changes it unrated.
- `[RENDER:AFTER]` + `@@iframe` status bars: covered by v3.0 44 in-chat elements, rendered from the snapshot, not from code in lore.
- Compiled-template cache keyed by content hash: no compile step in SO.

## Security notes

- CAUTION stands: code execution from cards, lorebooks, presets and **replies** (`raw_message_evaluation_enabled` default on). The sandbox
  is off by default (`ui.ts:25`) and the code itself says it leaks (SECURITY-new.md). With SO installed, SO-injected text widens the
  surface (P2 item 1).
- It writes a temp rule into `extension_settings.regex` (install-wide settings) at each generation (`regex.ts:85-90`).
- No network off localhost, no secret/user/backup endpoints, no server plugin (SECURITY-new.md; consistent with the files read). Nothing
  addressed to AI agents in the files read.
- Ideas we take (P1 data-driven lore gate, P2 row) need none of its code or capabilities.
