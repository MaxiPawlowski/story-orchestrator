# EchoCore (SillyTavern-GPT-SoVITS) — 2026-11-27 harvest

meta: github.com/haide-D/SillyTavern-EchoCore (manifest name `SillyTavern-GPT-SoVITS`, v3.4.5) · HEAD `03fcd90` (one commit in
clone) · MIT · new repo. Security: **CAUTION** (`_refresh-2026-11-27/SECURITY-new.md`). Ideas only for SO; nothing here would need its
local server. Read: `README_EN.md`, `manifest.json`, `frontend/js/bgm_player.js`, `scene_analyzer.js`, `trigger_system.js` (head),
`chat_injector.js`, `prompt_injector.js` (tag format + injection), `reading_controller.js` (head), `services/smart_trigger_engine.py`
(head), `services/eavesdrop_service.py` (head), `config.py:294-316`. **Not inspected: anything under `runtime/` (bundled Windows
Python), the binaries, `remote_server/`, themes, the admin UI.** Nothing run.

## What it is

A voice "OS" for ST: a local FastAPI server (TTS providers: GPT-SoVITS, MiniMax, ElevenLabs, Fish, …) plus a large front end: voice
bubbles beside replies, read-along with highlighting, per-chat background music, a phone-style UI where off-stage characters "call"
the player, "eavesdrop" (a generated private conversation between characters), an LLM "live character engine" that analyses each
message for presence/location/emotion/intent, and 12 themes.

## How it works (what matters to SO)

- Voice tags in the reply: a prompt injector (default **on**, `config.py:294-295`) puts a system instruction at depth 1
  (`prompt_injector.js:537-547`) telling the model to write `[Character_Name, emotion] "…"` before each spoken line
  (`prompt_injector.js:44`), with per-emotion usage rules and "no abrupt emotion jumps" (`:48`).
- Calls and eavesdrops land in the chat by **appending to the last non-user message in place**: `targetMessage.mes += …`
  (`chat_injector.js:332,354`), then `updateMessageBlock` and emits `MESSAGE_UPDATED` and an untyped `CHARACTER_MESSAGE_RENDERED`
  for that index (`:506-513`), then saves. The appended text is remembered in `chatMetadata.pendingPhoneContents[index]` and
  **re-appended to the new reply after a swipe** of that message (`:423-426`, `:443-489`). Waits for `GENERATION_ENDED` if a stream
  is running (`:252-281`). `_findLastAIMessageIndex` takes the last `!is_user` row with text, system rows included (`:516+`).
  A fallback pushes a new assistant row with `chat.push` + `addOneMessage` and no event (`:124-149`).
- Background music: one `<audio loop>` per tab, tracks in IndexedDB, per-chat track + volume in localStorage keyed by
  (chatId, group/character); every `play` bumps an epoch so a stale async play cannot start; `NotAllowedError` becomes "press play";
  stops on `CHAT_CHANGED` and `pagehide`; object URLs revoked (`bgm_player.js:46-131`, `reading_controller.js:381`).
- Off-stage call decision: an LLM scene read marks each character present/absent and location (`scene_analyzer.js:104-206`,
  `canCall = absent && location known`, `:199`); a server scorer weighs absence time, emotion, intent and trajectory against a
  threshold and never calls a present character (`services/smart_trigger_engine.py:37-120`).
- Read-along keeps a snapshot `{chat array, chatId, message object, mes, swipe_id}` and aborts if any changed
  (`reading_controller.js:16-29`).

## Patterns for SO

### P1. Extension conflict row `echocore` — host-fact/check · Repair · absent (fits plan 58) · value 3 · effort S

- Effect on SO, from a code read (not run):
  - An append fires `MESSAGE_UPDATED` on the last reply with changed text. SO treats `update` as an edit
    (`runtime/turnBridge.ts:100`, `:302-322`): it rolls back from that message, then the untyped `CHARACTER_MESSAGE_RENDERED` that
    EchoCore emits next commits the boundary again (`turnBridge.ts:94`, `:171`, `:192-193`, turn key cleared at `:312-315`). The
    re-read sees a phone-call or eavesdrop transcript inside the character's reply: facts, promises and witness spans can be drawn
    from text the character never said in scene.
  - After a swipe, the old call text is re-appended to the new swipe, so each swipe carries it.
  - The default voice-tag instruction puts `[Name, emotion]` markup into every reply: extraction quotes, promise byte-exact quotes,
    reply polish and the planned prose measures (59) read it as prose.
  - The append target can be one of SO's own rows (`extra.so_row` note/image rows) because it picks the last non-user row
    (`chat_injector.js:516+`).
- Sketch (plan 58 pattern): `KNOWN_EXTENSIONS` row (`services/stHost/extensionConflicts.ts:61-65`). Folder depends on the install
  URL (`third-party/SillyTavern-GPT-SoVITS` or `…EchoCore`): match both. `on`: loaded. Severity `degrades`. Copy: "A voice extension
  adds call transcripts and voice tags into replies; the story reads them as part of the scene." Firing fixture: a row with
  `extra.appended_content`. Optional second rung, only if the owner installs it: strip `^\[[^\]]+,\s*\w+\]\s*` before quotes in
  the read's input (a parse-side fold, never a rewrite of the message).

### P2. Notes for plan 62 H1 (scene audio) — pattern · audio · planned: 62 H1 · value — · effort —

- H1 already says: our own `<audio>` element, boundary-applied, stop on leave and rollback, device volume, off until a gesture
  (`docs/plans/v3.0/62-image-identity-and-scene-audio.md:33-41`). EchoCore confirms the shape and adds three details worth writing
  into H1 when it is built:
  - an epoch on every play so a boundary that changes track twice in a row cannot leave the older track playing
    (`bgm_player.js:99-120`); in SO terms, the play takes the run token and re-checks after `await audio.play()`;
  - `NotAllowedError` from `play()` is the autoplay block: show a one-line "tap to play" in the HUD card, never a toast
    (`:117`);
  - stop on `pagehide` too, not only chat leave (`:89`).
- No IndexedDB library: H1 plays story assets by URL, which fits "same-origin only".

### P3. Notes for plan 63 (off-stage messages, owner question) — pattern · living world · planned: 63 stub · value — · effort —

- EchoCore decides "who calls" with a model read every message plus a scored threshold (`smart_trigger_engine.py:37-120`). 63 feeds
  only from accepted Meanwhile proposals (`docs/plans/v3.0/63-offstage-messages.md:13-16`): keep that.
- One deterministic gate is worth copying if 63 is approved: a member may reach out only while away for at least N boundaries and
  known to the player (EchoCore: absent and location known, `scene_analyzer.js:199`; SO: `knownEntities`, presence). No scoring
  model; at most one contact per away stretch.

## Host facts

- An extension can rewrite a rendered reply and re-emit `CHARACTER_MESSAGE_RENDERED(index)` with no type
  (`chat_injector.js:506-513`). SO's dedupe is per message id (`turnBridge.ts:192-193`), so a plain re-render is ignored; it is the
  `MESSAGE_UPDATED` before it that clears the key and causes the recommit.
- `streamingProcessor.isFinished === false` used as "still generating" (`chat_injector.js:262`): also true after an errored stream
  (`gotchas.md` §SillyTavern host). Their wait can hang until the next generation ends.
- Pushing to `chat` and calling `addOneMessage` emits no `MESSAGE_RECEIVED`/`CHARACTER_MESSAGE_RENDERED` (`chat_injector.js:143-144`):
  SO commits no boundary for such a row, but every later read and the transcript copiers see it.

## Not worth taking

- Local TTS server, model weights, admin UI, cloudflared tunnel, self-update: SO never needs a local server; owner rule.
- Voice/emotion tags in the reply prose: pollutes prose and every reader of it (anti-pattern for SO; P1 treats it as a conflict).
- Per-message LLM scene analysis for presence/emotion (`scene_analyzer.js:54-95`): SO reads presence and mood inside the one shared
  read; a second model call per message is cost with no gain.
- Eavesdrop as a generated private conversation shown to the player: overhearing is a disclosure; in SO it would have to pass the
  audience contract and held-secret filter, and Meanwhile already covers off-stage scenes.
- Themes shipped as JS modules the page imports from the server (`theme_engine.js:556-570`): remote code into ST's origin.
- Daily "egg" presets from a remote server: telemetry and remote prompt content.

## Suspected SO defects

None in SO from this read. The `MESSAGE_UPDATED` rollback-and-recommit in P1 is SO working as designed against an extension that
edits replies; it needs a Repair row, not a code change.

## Security notes

- CAUTION (SECURITY-new.md): FastAPI binds `0.0.0.0` with auth off by default and CORS reflecting any origin with credentials
  (`manager.py:44-49,321,323`; `config.py:359-361`; `middleware/auth_middleware.py:54-56`). Any LAN host or web page can call every
  router, including `/system/tunnel/start` (launches cloudflared and publishes the server) and the update routes (`git pull` or a
  downloaded zipball).
- Theme upload: a theme's `entry_js` is `import()`ed by the ST page from the server (`frontend/js/theme_engine.js:556-570`). A
  planted theme runs JS in ST's origin with the user's CSRF token, so it can reach `/api/secrets`.
- Telemetry on by default to `api.st-tts.com` (client UUID, version, OS) and remote prompt "presets" imported on click
  (`frontend/js/daily_egg.js`, `settings_ui.js:60-61`).
- Runtime downloads: cloudflared `latest` (unpinned), GPT-SoVITS 7z from modelscope.cn, `pip install` on every `start.bat` launch.
- Bundled embeddable CPython + site-packages under `runtime/python`: not inspected, per brief.
- LLM/TTS keys pass from the page to its local server (not ST secrets).
- Verdict for this install: do not install.
- No text addressed to agents found in the files read.
- None of the ideas above needs a server, a network call off the page's origin or remote code.
