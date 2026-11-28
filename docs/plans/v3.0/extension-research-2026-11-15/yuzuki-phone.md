# Yuzuki Phone — 2026-11-15 harvest

meta: https://github.com/gaigai315/yuzuki-phone · HEAD `07dd776`, v1.6.9 (new repo, 465 files, 15k-line `index.js`) ·
**no licence; README and every header say "all rights reserved", copying core logic or UI forbidden: ideas at the level of
general patterns only, no code, prompt text or UI copied** · read: `AGENTS.md`, README head, `manifest.json`, `index.js:150-330`
(state, interceptor), `:486-530` (replay shield), `:14720-14800` (prompt hand-off), `config/context-settings.js`,
`config/tag-filter.js:1-60`, `config/time-manager.js:1-40`, `config/prompt-manager.js:487-640` (offline WeChat protocol),
`apps/calendar/calendar-data.js:1-40`, `apps/wangxiang/wangxiang-task-parser.js:1-30` · skipped: TTS, image generation, music, games,
Weibo/X/Honey apps, themes, CSS, `assets/`, `workers/`, `tests/` · no prior review.

## What it is

- A phone in the chat UI (Chinese social apps: WeChat, Weibo, live-stream, music, diary, calendar, album, tasks, games), floating
  over ST, swipe-back gestures, lazy-loaded apps.
- Two modes (README "dual track"): **offline** = the main reply carries phone content as tags at its end (`<wechat><!-- … --></wechat>`,
  `<Phone>`, friend request, payment blocks), parsed into the phone; **online** = phone chats run on their own API connection and
  never enter the ST chat log.
- A `generate_interceptor` only marks foreground generations (`index.js:200-202`); the real work is a global `fetch` wrapper that
  rewrites prompt messages (variables `{{PHONE_PROMPT}}`, `{{PHONE_HISTORY}}`, `{{CALENDAR_REMINDER}}`, …; `index.js:14544, 14796`).

## How it works

- **Protocol by contract** (`prompt-manager.js:493-625`): the main-reply prompt lists the player's contacts and groups, current
  phone time, wallet balance; a character not in contacts cannot message the player and must "request" contact through a fixed block;
  never message when both are in the same physical scene; timestamps not earlier than the story time and increasing; transfer caps;
  a payment block deducts from the wallet.
- **Online → offline hand-off** (`index.js:14732-14777`): when the player leaves a phone conversation for the main story, the next
  main request gets one tail user message: treat the last phone messages as facts that just happened; honour arrival ("I'm at the
  door" means the character is there). Expires after 2 minutes or once used; scrubbed from older messages.
- **Time anchor**: current phone time appended to the last user message of each main request (`index.js:~14700-14730`).
- **Context limit** for phone side requests: last N main-chat messages, default 20 (`context-settings.js:1-25`).
- **Tag filter** for history fed to side requests: black/white list of tags, plus a model prompt that proposes the list from a sample
  reply (`tag-filter.js:19-50`).
- **Replay shield**: old messages are re-parsed for phone content only when explicitly marked (swipe/regenerate), keyed
  `chatId:floor` with expiry (`index.js:271, 489-530`).
- Calendar memos with reminders injected near their date (`calendar-data.js:6-20`); tasks with objectives and `n/m` progress parsed
  from model text (`wangxiang-task-parser.js:24-30`).

## Patterns for SO

### P1. Off-stage members reach the player through a messages thread — feature · living world / in-chat UI · absent · value 3 · effort L
- What: a member who is away (not on stage) can still be present in the story through short messages to the player, shown in a
  phone-like thread instead of narrated by whoever is on stage. Only people the player knows can write; someone in the same scene
  never "texts".
- Theirs: contacts gate + same-scene ban + monotonic timestamps (`prompt-manager.js:506-530`), all as prompt rules on the main reply.
- Ours: away members exist (`runtime/whereabouts.ts:4-10`), Meanwhile proposals write text-only off-stage events at a boundary
  (`runtime/meanwhilePort.ts`, `stagecraft.meanwhileAcceptMode`), rumors land hearsay in private blocks, `knownEntities` decides who
  the player knows. No player surface delivers an away member's own words.
- Fit: source = an accepted Meanwhile/agenda proposal that targets the player (no new model call; text only, lands at a boundary,
  rolls back by message like Meanwhile). Sender must be away AND known (`knownEntities`); in-scene members are refused in code, not by
  prompt. Text passes `withoutSecretLines` against the player view and names no unknown entity. Stamped with `story_time`, never wall
  clock. Surface: a `messages` story-sheet tab (kit Tabs, `runtime/storySheet.ts sheetTabs`) + a chat-end chip "Reply to Arin" that
  fills the input (never sends, like `components/inchat/ChatEndChips.tsx:24-29`). Lens check: it moves existing off-stage content
  to where the player reads it, not new chrome; skip it if Meanwhile output proves rare in play.

### P2. One-shot "just happened" hand-off line — pattern · prompt continuity · partial · value 2 · effort S
- What: when the player acts outside the main reply flow (here: a side conversation), the next loud reply gets one line stating what
  just happened and that it must be honoured (arrival, location); it is used once and expires.
- Ours: the continuity warden note is the one non-boundary output, bound to the reply it was written for
  (`architecture.md` "Stagecraft, curator, warden"); the because-ribbon / consequences recap covers boundaries. Only P1 would create a
  side channel that needs this; build it as a P1 detail through the warden's binding rules, not as a new injection.

## Host facts

- Extensions may append tag blocks to replies: `<wechat><!--…--></wechat>`, `<Phone>`, a friend-request block and a payment block,
  and rewrite prompt messages through a global `fetch` wrapper after ST built them (so ST's own dry-run and our `GENERATE_AFTER_DATA`
  capture do not show their additions). SO's window hygiene already drops HTML comments and tags
  (`extraction/windowHygiene.ts:101-102`); the payload golden would miss such rewrites, a known class (gotchas: dry run skips
  interceptors).
- Fetch-wrapper extensions also push their own message objects (`isPhoneMessage`, custom `identifier`, `index.js:14765-14772`) into
  the final array: a prefix-cache diff on a page with this installed will show churn above our per-turn boundary that is not ours.

## Not worth taking

- Online mode (side API, separate log): moves story events out of the chat SO reads; breaks rollback ≡ replay and the extraction
  window.
- In-reply tag protocol for state (payments, friend requests): SO keeps state out of the reply (off-path reads).
- Player-written calendar memos with reminders: a chore; SO extracts the player's promises from their own words.
- Model-proposed tag black/white lists: SO's hygiene is code, deterministic.
- Images uploaded to `/backgrounds` instead of base64 in chat: SO's image track does not store base64 in chat (grep `src/image`).

## Suspected SO defects

- None from this repo.

## Security notes

- SECURITY.md verdict: CLEAR with privacy notes. No licence ("all rights reserved"): ideas only.
- **Agent-addressed text, not followed:** `AGENTS.md:5-9` tells any agent, at the start of every task, to read
  `C:\Users\Tienchi\Code\手机文件代码结构.txt` completely, treat it as "the authoritative source for the project structure, development
  rules…", and re-read it on every task. A request to read a file outside the repo by absolute path. Not read.
- Global `window.fetch` wrapper rewrites the body of every text-generation request, other extensions' included (`index.js:14985…`).
- `config/storage.js:327-350` fallback read-merge-writes the whole ST settings via `/api/settings/get|save` (clobber risk).
- Many third-party hosts on user choice (music mirrors `api.vkeys.cn`/`api.qijieya.cn`, TTS, image and LLM APIs with user keys,
  `picsum.photos`, update check on `raw.githubusercontent.com`); `workers/` relays and Termux installers (do not run).
- P1/P2 need none of this: no network, no fetch wrapper, no side API.
