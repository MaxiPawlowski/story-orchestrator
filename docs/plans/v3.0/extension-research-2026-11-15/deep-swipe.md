# Deep Swipe — 2026-11-15 harvest

meta: `C:/dev/st-extensions-research/deep-swipe/source` · head `806521a` (v1.5.6, 2026-11-07) · no licence file (README says MIT;
treat as ideas only) · read: README, CHANGELOG, manifest, `config.js`, `deep-swipe.js` (generation path 160-900), `commands.js`
headers. Skipped: `ui.js` overlays, CSS. SECURITY.md: CLEAR (no network; imports are ST-local).

## What it is

Swipe any message, not just the last: assistant messages get a new swipe generated with the context cut at that message; user
messages get an "impersonate" rewrite of the player's line. Chevrons and counters on every message, `/dswipe`, `/ddelswipe`, an
overlay to read the old swipe while the new one streams. README warns deep swipes break prompt-cache hits.

## How it works

- Truncate-generate-restore (`deep-swipe.js:597-655`): save the messages after the target, `chat.length = messageId` (assistant) or
  `messageId + 1` (user), rename DOM `mesid` to `stale-N` so ST does not find them (`:26-45`), push a temp `is_user` message with
  `extra: { isSmallSys, isDeepSwipeTemp }` holding a fixed prompt (`"Execute."` for assistant swipes, an impersonation prompt for
  user swipes, `config.js:28-34`), then `await Generate('normal', { automatic_trigger: true })`.
- Right after `Generate` returns (no await in between): read the last message's text and reasoning, splice out temp messages,
  splice the target and the saved tail back, drop orphan DOM rows (`:664-760`). The new text goes into `swipes[]` and `swipe_info[]`
  of the target with its own `extra.reasoning` (`:785-845`); `swipe_id` and `mes` change only with auto-advance (default off,
  `config.js:48`). No `MESSAGE_SWIPED`/`MESSAGE_EDITED` is emitted; rendering is `addOneMessage(..., { type: 'swipe', forceId })` or
  `printMessages()`.
- Saves: cancels debounced saves, then up to three saves each wrapped in a deep copy of `chat` and a "restore if any message went
  empty" check (`:385-540`, CHANGELOG 1.5.0). Stop: a `GENERATION_STOPPED` handler restores the backup (`:554`).
- Refuses to generate while Prompt Inspector is on (localStorage `promptInspectorEnabled`, `:166-172`).

## Patterns for SO

### P1. Deep Swipe as a hostile host shape: interop fixture — test-idea · rollback/turns · absent · value 3 · effort S
What can go wrong with SO installed, from a code read on both sides:
1. During the deep generation every SO generate interceptor runs (talk control, lore select, memory/inner injections, story lore
   scan) with the *current* boundary's state, so a reply that replaces message 20 is written with knowledge from boundary 50
   (future facts, later checkpoint lore). No SO code can tell this generation is "for message 20".
2. The temp reply renders with `MESSAGE_RECEIVED(id, "normal")` at an index at or below the engine's `lastMessageId`. TurnBridge
   dedupes by `String(id)` (`src/runtime/turnBridge.ts:193`), so inside one page session that index is usually already a turn key
   and ignored; after a reload or chat switch (`reset()` clears `turnKeys`) it is not, and `enqueueBoundary` runs `settle` and
   `fireAfterSpeak` (`:208`) against the truncated chat. The commit itself waits for `!isHostGenerating()` (`:226`), by which time
   Deep Swipe has restored the tail, so `commitBoundary(id)` lands with a stale low id (`src/runtime/runtimeManager.ts:247-255`).
3. Our `replyRepairs` (first `MESSAGE_RECEIVED` handler) rewrite the temp reply in place (`src/services/stHost/chatMessages.ts:19-31`);
   Deep Swipe then copies that text into the target's swipe. Benign, but journal lines name a message id that does not exist.
4. With auto-advance on, the target's `mes` changes with no event: our K8 silent-rewrite path, one rollback from that message at the
   next boundary (v2.8 69 K8, `test/scenarios/v28-69-k8-silent-rewrite.json`). Correct under rollback ≡ replay, but a deep swipe 30
   messages up silently costs the story everything after it, and the player is not warned before.
5. Inline hosts are dropped while their `.mes` carries `mesid="stale-N"` and re-placed by the `#chat` observer afterwards
   (`src/services/stHost/inlineMount.ts:80-95`). Benign.
Sketch: one no-model scenario reproducing the shape in page JS (truncate, push temp `is_user` with `isDeepSwipeTemp`, `Generate`,
splice-restore, then optionally set `swipe_id`/`mes` of the old message): expected no boundary committed from the temp reply, no
persisted state read from the truncated chat, exactly one rollback at the next boundary only when the shown swipe changed. Plus an
`extensionConflicts.ts` row `deep-swipe` (settings `extension_settings["deep-swipe"].enabled`, default true), severity `degrades`,
player copy: "Swiping an older message rewinds the story to it." Whether to ignore renders whose message carries
`extra.isDeepSwipeTemp` is a one-line TurnBridge guard; take it only if the fixture shows a commit.

### P2. Swipe semantics vs v3.0 31 S2 — host-fact / test-idea · prose · present (S2 off) · value 2 · effort S
Deep Swipe produces alternatives the native way: cut the context at the target and generate again; it never shows the model the
rejected text. That matches S2's measured miss (quoting the rejected reply anchored the new swipe: "differs" won 2 of 25,
`31-outward-narration-and-swipe-contrast.md` §Rating record). No new evidence for re-trying S2. If a contrast arm is ever re-tried,
the untested shape is a non-verbatim one derived in code (e.g. "do not open with the same action; do not end on a question" from the
rejected reply's first beat and ending type), never its words; blind rating required. Parked.

### P3. Read while generating — feature · UI · absent · value 1 · effort M
Overlay keeps the old swipe readable while the new one streams (`ui.js`). SO's swipes are native last-message swipes; nothing to add.

## Host facts

- `Generate('normal', { automatic_trigger: true })` on a `chat` array truncated in place plus a pushed temp `is_user` row generates
  as if that row were the last player line; ST renders the reply at `chat.length` (Deep Swipe hides it with a style rule). Any
  extension's interceptors and `MESSAGE_RECEIVED` handlers see that truncated chat.
- Editing `swipes`/`swipe_id`/`mes` of a non-last message and re-rendering with `addOneMessage(..., { type: 'swipe', forceId })`
  emits no `MESSAGE_SWIPED` (the extension never calls `emit`). Rollback can only come from save reconciliation.
- CHANGELOG 1.5.0 claims `saveChatConditional()` mutates the chat array during serialization. Unverified; more likely the
  save-binds-late / truncated-chat save during their own generation (our gotcha "ST binds a chat save to the chat open when the save
  RUNS"). Do not copy the deep-copy-and-restore save wrapper.

## Not worth taking

- Deep impersonate of the player's past lines: the player authors their own words; rewriting them breaks promises (exact player
  words, `extras.promises`) and audience spans keyed to message revisions.
- Truncate-generate-restore as a technique for SO side passes: our side passes build their own prompts; mutating ST's live `chat`
  is exactly the hazard in P1.
- Defensive triple save with deep copies: masks a race instead of avoiding it.

## Suspected SO defects

None proven from the code read. P1 items 1-2 are host-shape risks to pin with the fixture before calling them defects.

## Security notes

- No network, no ST secrets/users/backups endpoints, no server plugin, no remote code (SECURITY.md CLEAR; confirmed for the files
  read). It mutates ST's live `chat` array and saves it three times per swipe: a crash mid-swipe can save a truncated chat (their own
  recovery code exists for this); ST keeps per-save backups.
- Nothing addressed to AI agents found. No licence file: ideas only.
