# mvu-helper — 2026-11-27 harvest

meta: github.com/KritBlade/mvu-helper · `pre-refresh-2026-11-27..f94bd33` = 16 commits, v0.3.473 → 0.3.490 (87 files, +2553/−679, most
of it docs and tests) · **AGPL-3.0: ideas only, never code** · SECURITY.md: CAUTION stands · read: log, `src/features/imagegen/
prompt-assembly-core.js` header + noun-link functions (HEAD `:1-30`, `:424-480`, `:538-560`), `reply-cast-core.js`, `shared/name-mention.js`,
`shared/completion-finish.js`, `own-state.js`, `connection-profiles.js`, `wand-menu.js` diffs, `doc/macros_api/reply_edit.md`,
`doc/extra_llm_calls/calls.md` diff · skipped: adult-content wording (intimacy latch, undressed outfits), event-pack DSL, GUI DNA CSS,
i18n, tests · prior: `docs/plans/v3.0/extension-research-2026-11-15/mvu-helper.md` (P1 turn budget per day part = 56 C7 → 49;
P2 late finish reason, no row).

## What changed

- Image prompts: a "noun link" for two or more people (below, P1), with 12-seed measurements in the file header.
- "same-as-last-picture" outfit choice now means "the last clothes a picture drew them in", with a note when that picture showed
  them otherwise (`reply-cast-core.js` `lastPictureWearOf`). Adult-content specific; nothing for SO beyond 11-15.
- A documented reply-edit API for other extensions: hand in an edit for one reply, MVU writes the reply once at the end of the turn;
  refused when the reply was swiped, regenerated or the chat changed (`doc/macros_api/reply_edit.md:18-76`).
- Finish reasons: more provider words count as normal (`stop_sequence`, `complete`, `tool_use`), Ollama `done_reason` and Claude/Cohere
  stream deltas read (`completion-finish.js:10-37`).
- End-of-reply pass reruns on the saved state when a later stage (a picture) changed the reply (`own-state.js`
  `runOwnStateOnSavedReply`), guarded by "same chat, same row object, same swipe".
- Wand menu rows ranked so two extensions' rows keep a stable order (`wand-menu.js`).
- Docs: a connection profile gives a side call its model and its preset's settings (web search included), never the preset's prompts.

## Patterns for SO

### P1. Tie each look to its person by a count noun in text-encoded image prompts — pattern · image track (62) · partial · value 3 · effort S
What: when the composition's count tag says what everyone is ("1girl, 1boy", "2girls"), people are named "the girl"/"the boy" or
"girl1"/"girl2" in the composition and each look opens "The girl1 in the frame is <name>:" and is wrapped `[<name>] … [/<name>]`, so an
LLM-text-encoded image model binds garments and hair to the right body.
Their evidence: `prompt-assembly-core.js:6-29` (header with measurements on Krea2, 12 seeds a variant, matching outfits: the second
person kept their own clothes 3/12 named vs 8/12 with nouns; with two of one noun 2/12 named vs 9/12 numbered; wrapping tags 11-12/12
vs 8/12 for plain named sentences), `:430-480` (`countTagNouns`, `peopleLabelsOf`, `withLabels`). Only applies when the count tag can
say every person's noun; otherwise names stay.
Our state: the SDXL route pins every visible subject's identity tags into one flat, deduplicated list (`src/image/visualPlan.ts:28-33`,
used at `src/image/runtime.ts:98`), so two people's hair/eye tags carry no owner (CLIP-era bleed; no fix in SO today). The Qwen edit
route asks the director for an instruction that uses names (`src/image/prompt.ts:77-78`); names say nothing to an editing model about
which reference picture is whom.
Fit: image track only (held except backgrounds). For any text-encoder route (Qwen-Image/edit, a future Krea/Flux-class route), compose
per-person sentences opened by count noun or ordinal and closed by a marker; for the edit route, refer to "the person in picture 1/2"
instead of names. For SDXL the honest fix is regional prompting, not wording; record the flat-tag bleed as a known limit in the 62
QA row. Measure on the image pilot with the same 12-seed design before adopting. Candidate row for 62 (F4), after F1.

### P2. One write per reply for post-reply edits — pattern · reply repairs / 58 conflicts · present (ours) · value 1 · effort S
Their API exists because several async writers erased each other's `.mes` edits and each write redrew and saved the chat
(`reply_edit.md:18-30`). SO's in-line repairs run synchronously at `MESSAGE_RECEIVED` before render (`src/runtime/replyRepairsLive.ts:5-11`),
and the delayed polish write abandons on any change since its read (hash, swipe, send date, row identity;
`src/polish/ledger.ts:118-126`, `src/runtime/polish/standIn.ts:66-70`). So SO cannot erase another extension's edit. With mvu-helper
installed, MVU edits a reply several times after it lands, so SO polish will mostly abandon as `write-mismatch`. Worth one line in
58 (extension conflict rows) if the owner ever runs it alongside: "polish abandon reasons by count" already exists in stats; no build.

## Host facts

- Connection Manager side calls take the profile preset's settings (temperature, reasoning effort, web search) and never its prompts
  (their `doc/extra_llm_calls/calls.md` diff); matches `public/scripts/custom-request.js:575-605` (preset keys → settings →
  `createGenerationParameters`). Keys the preset omits fall back to the active CC settings (see `simulation-blackboard.md` Host facts).
- ST rebuilds a non-streamed direct Claude reply without `stop_reason`, and rewrites streamed Ollama chunks as `{choices:[{text}]}`,
  so neither carries a finish reason (their `completion-finish.js:21-24`; not verified here, SO's finish reading in
  `src/services/stHost/modelReply.ts` covers OpenAI-style bodies, which is what SO's routes return).

## Not worth taking

- Wand-menu rank ordering: SO has one wand row (`#so-wand-drawer`).
- End-of-reply state pass rerun after pictures: SO state never lives in the reply text.
- Outfit carry-over from the last picture: adult-content driven; SO looks come from authored appearances and identity packs.
- Extra finish-reason words: no SO surface blames transport (11-15 P2 stands).

## Suspected SO defects

None from this diff.

## Security notes

- CAUTION unchanged (SECURITY.md): remote jsDelivr bootstrap, card-shipped logic engine. New `src/sillytavern/todevloop.bat` runs the
  author's dev server on his own path: never run.
- `doc/ai_guide/*` (agent-addressed docs) not read for instructions; nothing in this diff addresses an AI agent.
- P1/P2 need no network, secrets, server plugin or remote code.
