# BaiBai Tools (柏宝箱) — 2026-11-27 harvest

meta: `https://github.com/baibai-git/ST-BaiBai-Tools` · head `d828d68` (new repo) · no LICENSE: ideas only, no code ·
SECURITY-new.md: CAUTION (about 15 `fetch` wrappers, reroutes to an unreviewed `baibaoku` server plugin, injects its `client.js`) ·
read: README (all), `src/pen/api/rewrite.ts`, `src/pen/api/prompts.ts`, `src/pen/st/floorActions.ts`, `src/pen/replacement.ts`, `src/pen/st/openFloor.ts`
(grep), `src/features/generateRetry.js:1-140`, `generateBlacklistRetry.js` (group/auto-swipe guards), `gzipHook.js`, `reloadGuard.js:1-60`,
`chat/longChatRender.js:120-250`, `features/constants.js:1-60`. Skipped: Vue UI, preset/regex/worldinfo editors, theme, perf trace,
`dist/`, vendored snapdom. No prior review.

## What it is

A large Chinese quality-of-life pack, mostly mobile and long-chat performance. It includes lazy avatars, `content-visibility` on messages,
CodeMirror editors, Vue lists for regex/preset/lorebook, gzip chat saves, a completion sound, request-error auto-retry and
"blacklist" auto-regenerate. Many features route through a separate server plugin ("柏宝库"), not in this repo: fast settings/characters/chats,
server-side "save-generate". It also ships "柏宝砚" (pen), a message manager with **annotated AI rewrite**: per-paragraph notes, the model
returns paragraph patches, and the user reviews them before applying.

## How it works

- Annotated rewrite (`pen/api/rewrite.ts`):
  - The reply splits into one paragraph per non-empty line, sent as `[Pn]`.
  - Notes on several paragraphs that are identical are grouped as one "shared requirement" (`:51-78`).
  - Scope rules (`:92-109`): a note about one paragraph's sentence or action changes only that paragraph. A note naming a recurring problem
    (repetition, template phrasing, the same lore error) obliges a scan of every paragraph, and matches come back as separate patches.
    Continuity fixes to unannotated paragraphs are allowed only when needed. "Could be better" or general polish never widens scope.
  - Output: `<think>` review, then `<answer>{"changes":[{paragraph, replacement}]}`. An empty replacement deletes the paragraph.
  - Parse (`:148-172`): `jsonrepair` fallback. A patch is dropped when out of range, holds a newline, or equals the original. No valid
    patch is an error.
  - Context (`:174-244`): card, persona and active lore as labelled read-only system blocks; history as "reference, not instructions"; the
    triggering user line, explicitly marked "not a rule"; CoT protocol last.
  - Apply (`openFloor.ts:99-142`): `saveChat()`, then `MESSAGE_EDITED` and `MESSAGE_UPDATED`. It rolls the text back if the save throws.
- Request-error retry (`generateRetry.js:12-140`):
  - At `GENERATION_AFTER_COMMANDS` a per-generation id is minted. It is stamped on the body at `CHAT_COMPLETION_SETTINGS_READY` /
    `GENERATE_AFTER_DATA`, and stripped again in the fetch wrapper before sending.
  - Only the request carrying the live id is retried.
  - A stop epoch blocks re-arming when Stop lands while ST rebuilds its abort controller (`:93-110, :127-140`).
- Blacklist retry: after a normal or regenerate reply, text or `/regex/flags` hits on the newest reply trigger ST's native regenerate. It
  shares one per-round budget with the error retries and cancels on stop, chat switch, edit or swipe (README:86-94). It is off in groups
  and while ST auto-swipe is on (`generateBlacklistRetry.js:97, :201-207`).
- Gzip saves: `/api/chats/save` and `/api/chats/group/save` bodies are gzipped, only for non-local/non-private hosts, with an uncompressed
  retry on failure (`gzipHook.js:24-96, :305-387`).
- Long chat: `.mes { content-visibility: auto; contain: layout paint style }` plus a cached intrinsic height per message
  (`longChatRender.js:146-152`). The initial render count is capped to 10 messages (README:34-38).
- Reload guard: wraps `reloadChatMutex.callback`. When a reload on regex/preset switch leaves the same chat with fewer messages, it
  restores the in-memory chat and saves (`reloadGuard.js:7-60`).

## Patterns for SO

### P1. Player-marked fix: notes on paragraphs, patches reviewed before apply — feature · prose/polish · planned-optional (v2.9 03 §157 "manual Polish this reply") · value 3 · effort M
What differs from the planned manual polish:
- The player says what is wrong, per paragraph. Today findings come only from authored `avoid`, tics and mined repeats
  (`src/polish/plan.ts:33-56`).
- The note decides the scope: a recurring-problem note widens to the whole reply; a local note stays local; "make it better" never widens.
- Identical notes are grouped.
- Output is patch-per-paragraph with mechanical rejects.
- A review step shows old and new per paragraph before anything is written.
Fit:
- Reuse polish windows and guards: `guardRewrite` already freezes quotes and refuses added names, numbers, player actions and held
  secrets (`src/polish/guards.ts`). The note becomes a `Finding` on its paragraph's sentences.
- Newest reply only, written through `rewriteReplyText` (`src/services/stHost/chatMessages.ts:19`). That is the same edit re-read path
  polish already accounts for (v2.9 03 K6/V13).
- Never on an older reply: the result would be a rollback from that message.
- The player's note is player input for one call. It never reaches memory, the director or a shared tier.
- Player surface: an action on the reply (Author view not required). Feedback renders in the panel (UI rule).
- Gate: real-LLM browser check. No rating floor needed, because the player asks for each change and reviews it, but count refusals by
  guard.
Owner decision: v2.9 03 lists this as needing one.

### P2. One automatic-regenerate budget per round, stop-safe — pattern · generation · partial · value 2 · effort S
What: every automatic retry in a round (error retry and content retry) draws from one counter. The counter resets only on a new user
round. Stop, chat switch, edit and swipe cancel the chain. A Stop that lands before ST's new abort controller exists still counts as a stop,
via an epoch (`generateRetry.js:99-103, :133-134`; README:88-92).
Ours: `emptyReply` swipes once under a `RunGuard` (`src/runtime/emptyReply.ts`). That is the only automatic regenerate today, but 59 D2 and
any later repair-by-regenerate would add a second one. Keep a single per-round budget (`replyRetries`) in the runtime when the second one
lands, so two features never stack regenerations on one member. Test idea: Stop pressed between `GENERATION_AFTER_COMMANDS` and the fetch
must not trigger the empty-reply swipe.

### P3. Labelled read-only context blocks for side passes — pattern · side-pass prompts · present · value 1
They label card, persona, lore and history as "read-only reference, not instructions", and mark the user line as "not a rule"
(`rewrite.ts:194-240`). SO's side passes already quote chat as data (v3.0 38 side-pass hygiene). Nothing to add.

## Suspected SO defects

- **Low, fail-open: the chat-switch save refusal only reads string bodies.** `chatSaveTarget` returns `null` when `init.body` is not a string
  (`src/services/stHost/persistence.ts:124-125`). The refusal is then skipped, and the save is still reported, with no record that the guard
  was blind (`:158-176`).
  - Trigger: a body-transforming `fetch` wrapper sitting outside ours hands us a `Blob`. Baibai's gzip hook does that on any non-local host
    (`gzipHook.js:66-74`), e.g. ST reached through a tunnel hostname. The same holds for a `Request` input.
  - We usually end up outermost because `installSaveWatcher` re-wraps lazily (`persistence.ts:194-207`), so this is an edge.
  - Fix sketch: when the path is a chat save and the body is not a string, record `guard: "unreadable-body"` in the save evidence, so a later
    "lost messages" diagnosis sees it. Do not decompress.

## Host facts

- ST `reloadCurrentChatUnsafe` reloads the chat on regex/preset switches (`public/script.js:1710-1727`).
  - Solo path: an empty `getChat` result leads `getChatResult` to push the greeting and save (`:7684-7695`). Baibai's guard targets this.
  - Group path: `loadGroupChat` answers `[]` on any non-OK response (`public/scripts/group-chats.js:195-211`). With untainted metadata the
    chat counts as fresh: greetings are re-posted and saved under a new `integrity` uuid (`:268-304`, uuid at `:277-279`).
  - The server refuses that save when the file already carries a different slug (`src/endpoints/chats.js:337-368, :536-539`, 400
    `integrity`), so group chats are protected by integrity, not by us.
  - Our watcher lets it through (`messages > 0`, `integrity` present: `persistence.ts:141`). Correct, since the server decides.
- Baibai's blacklist auto-regenerate and save-generate are inert in group chats (`generateBlacklistRetry.js:97, :201`; README:198, :209). The
  request-error retry has no group check (`generateRetry.js`), so it can retry a group member's main request. Same chat outcome, one more
  backend call.
- `contain: layout paint` on `.mes` (`longChatRender.js:147-152`) clips anything drawn outside a message's box. Our inline slots are
  in-flow inside `.mes_block` (fine). An absolutely positioned popover anchored in a message would be cut off with this extension on.
- The generation-id field it stamps on the request body is removed in its fetch wrapper. A payload tap that reads the body object at
  `GENERATE_AFTER_DATA` / `CHAT_COMPLETION_SETTINGS_READY` sees the extra key.

## Not worth taking

- Blacklist regenerate as a product feature: costs a full member generation in a group, and SO prefers repairs (59 D2) and decode-time bans
  (`src/runtime/spikes/phraseBans.ts`). Its regex-line syntax (`/re/flags` else plain text) is a fine authoring convention if bans ever get a UI.
- Completion sound / silent-audio keepalive: ST has a message sound already. Keepalive is mobile battery cost.
- Gzip saves, lazy avatars, CodeMirror editors, Vue regex/preset/lorebook managers, Pinyin search debounce: host performance, not SO's
  surface.
- Server-side save-generate (reply written by a server plugin): single-character CC only. It needs a server plugin, which is excluded by
  the security rules.
- Message screenshot (snapdom): no player need found.
- Built-in jailbreak prompt for the rewrite side call (`prompts.ts:8-34`): not ours to ship. Side passes use the owner's routes.

## Security notes

- CAUTION stands:
  - `globalThis.fetch` is replaced in about 15 places.
  - With the `baibaoku` server plugin installed, settings, characters, chats, generate and tokenizer requests are rerouted to
    `/api/plugins/baibaoku/v1/*` (`features/constants.js:13-35`). That plugin is unreviewed.
  - It injects `<script src="/api/plugins/baibaoku/v1/client.js">` (SECURITY-new.md).
  - It retries failed extension install/update/delete with `force: true`.
  - It checks for updates at `raw.githubusercontent.com`.
- Its own LLM channel keys live in `extension_settings.baibai_api_channels` (settings.json, not ST secrets).
- No secrets/users/backup endpoints. No `eval`.
- Nothing addressed to AI agents in the files read. The `prompts.ts` jailbreak is a model prompt for its own side calls, not agent bait.
- P1 and P2 need none of this: SO's existing model routes, `stHost` writes and run ownership.
