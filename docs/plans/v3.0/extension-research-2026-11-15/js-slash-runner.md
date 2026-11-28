# js-slash-runner (Tavern Helper) — 2026-11-15 harvest

meta: github.com/N0VI028/JS-Slash-Runner · HEAD v4.12.1 (new repo, skimmed) · **PolyForm Noncommercial: ideas only, never code** ·
read: README, `@types/function/{variables,inject,macro_like,generate,audio,chat_message,displayed_message}.d.ts`,
`@types/iframe/{event,exported.mvu}.d.ts`, `src/function/inject.ts`, `src/swipe.ts`, `src/panel/render/message_recovery.ts`, panel tree ·
skipped: `dist/`, generate internals, Vue panels, tool-call compat, i18n · SECURITY.md verdict: **CAUTION** (card JS same-origin with
ST, install-extension API, unpinned jsDelivr scripts) · no prior review.

## What it is

A script runtime for card authors. Card regex output and "scripts" run as `srcdoc` iframes with full page access, and get a
large API: scoped variables (`global|preset|character|chat|message|script|extension`), prompt injection, raw generation, event
hooks, chat/lorebook/character/regex writes, audio, macros. It is the host for MVU (MagVarUpdate): the model writes
`_.set(path, [old,] new)` commands in its reply, MVU parses them into `stat_data` stored per message floor, and card HTML
status panels render that state inside messages. Most Chinese "game cards" are TH + MVU + EJS.

What card authors use it for, and SO's native answer:

| Card use | TH/MVU mechanism | SO today |
|---|---|---|
| Typed game state | `stat_data` + zod schema in the variable manager (`variables.d.ts` `registerVariableSchema`, UI only) | qualities, types, `range` clamp, `step_rule` (`src/engine/schema.ts:93`) |
| Clamp/limit a model write | `VARIABLE_UPDATE_ENDED` listener clamps per update (`exported.mvu.d.ts` examples) | `Blackboard.applyDelta` clamp, `step_rule`, evidence quotes |
| Fix model name typos | `COMMAND_PARSED` listener rewrites paths | `memory/nameFold.ts` |
| Swipe-consistent state | variables per message floor (`message` scope) | boundary rollback ≡ replay |
| Status panel in chat | regex → HTML iframe, unsandboxed | sheet, HUD, in-chat elements, `html` widget sandboxed (`src/runtime/htmlWidget.ts:24-29`) |
| Player action buttons | `eventOnButton` script buttons | intents, chat-end chips (fill, never send) |
| Inventory / money | free-form `stat_data` objects written by the model | authored `as: "item"` bools, `count` ints (v2.8 18 Q2, H16a) |
| BGM / ambience | `playAudio('bgm'|'ambient', {url})` (`audio.d.ts`) | absent |
| Lore by state | `injectPrompts({position:'none', should_scan:true})` (`inject.d.ts:1-17`) | absent (see P1) |

Verdict: the game-state half is what SO already does with stronger guarantees (authored keys, evidence, seeded chance, rollback).
SO's sandboxed HTML widget (opaque origin, CSP `connect-src 'none'`, nonce + `event.source` check,
`src/components/widgets/HtmlWidgetFrame.tsx:43-44`) is the safe version of TH's message iframes; keep it that way.

## How it works (worth knowing)

- `injectPrompts` maps `position:'none'` to ST `extension_prompt_types.NONE` (-1) with `scan` set (`src/function/inject.ts:22-31`): the
  text is never placed in the prompt but joins the World Info scan buffer. Verified in ST: `world-info.js:4718-4726` adds every
  extension prompt with `scan` true via `getExtensionPromptByName`, regardless of position (`script.js:485`, `:3257-3271`). A
  `filter` callback can veto it per generation.
- `once: true` injects for the next generation only.
- `message_recovery.ts:1-40`: when ST replaces a `.mes` node with the same `mesid` without a render event (cancelled empty swipe),
  a `#chat` childList observer re-renders it. SO's `inlineMount.ts:117` rebuilds on any added/removed `.mes`: covered.
- `src/swipe.ts`: on `MESSAGE_SWIPE_DELETED` (ST ≥ 1.13.5) per-swipe variables are spliced and later indices shifted down.

## Patterns for SO

### P1. Scan-only state words for authored lore — feature · lore · absent · value 3 · effort S
What: let ordinary lorebook entries fire on story state ("location = harbour", "time_of_day = night", an active quest) without a
word of it reaching the prompt and without the chat having said the keyword recently.
Their evidence: `inject.d.ts:1-17`, `src/function/inject.ts:22-31`; ST `world-info.js:4718-4726`.
Our state: checkpoint gating replays the path (`runtime/scanGatePlan.ts:30`); scannable injections exist but are prompt-visible
(`constants/injectionRegistry.ts:22,62`); no scan-only block (grep `scan_words|scanOnly|addInject` in `src/`: none).
Fit: a new registry entry, position NONE, `scan: true`, content = `key: value` words of qualities the author marks `lore_scan: true`.
Invariants: only `display.public` or code qualities whose value is not a held secret (an activated entry reaches the prompt, so a
hidden value could leak by which lore fires); withheld on quiet/impersonate like other blocks; text stable per boundary so the
cache prefix is untouched (it is not in the prompt at all). Guide topic + `injectionRegistry` allowlist row. No model call.

### P2. Scene audio as a deterministic presentation effect — feature · stagecraft · absent · value 2 · effort M
Their evidence: `audio.d.ts` (`bgm` and `ambient` channels, playlist, title from URL). Plays from an element in the page; no ST
seam needed.
Our state: skipped twice for "no verified host seam" (`docs/plans/v2.1/stagecraft-design.md:44`, triage `v2.8/61` rows x4, R37).
TH shows the seam question is moot: an `<audio>` in our own mount root, files from the story's assets folder (same-origin
`/user/files`), `effects.audio {bgm, ambient}` applied like `effects.background` (idempotent, on activate and hydrate), device
switch + volume under Display. Only the verdict input changes; value stays low unless the owner wants it. Not for a model to choose.

## Suspected SO defects

- **D1 (low confidence). Swipe-id revision keys shift on a lower swipe delete.** ST decrements `swipe_id` and emits
  `MESSAGE_SWIPE_DELETED` (`SillyTavern-MainBranch/public/script.js:9386-9388`); SO already knows this for fingerprints
  (`src/runtime/fingerprints.ts:6`) but keys reasoning and polish revisions by `send_date|swipe_id`
  (`src/runtime/reasoningRevision.ts:11`, `src/runtime/polish/shadow.ts:47`, `src/runtime/polish/standIn.ts:38`). After a delete the
  surviving swipe gets a new key: its stamp is lost (benign), and if two swipes share a `send_date` (swipes whose `swipe_info` lacks
  one) the survivor inherits the deleted swipe's hash and `reasoningStale` drops its reasoning. Needs a fixture: three swipes, delete
  the middle, read. Fix shape: key on `send_date` + text hash, as `fingerprints.ts` reasons.

## Host facts

- Extension prompt with position NONE (-1) and `scan: true` = scan-only text (ST `world-info.js:4718-4726`, `script.js:485`). Its
  `filter` is awaited per scan (`script.js:3268-3271`).
- `MESSAGE_SWIPE_DELETED` payload `{messageId, swipeId, newSwipeId}`; SO subscribes (`src/runtime/turnBridge.ts:96`) and refreshes
  identity only.

## Not worth taking

- Running author or card JavaScript with page access (TH's core): the security surface this repo's screen flagged; SO stories are data.
- Model-written state commands in the visible reply (`_.set(...)` blocks): SO reads off-path with evidence; visible markup and
  unevidenced writes are MVU's main failure mode.
- Expected-old-value `set` (MVU three-arg form) as a staleness check: SO's reads already see current values in scope and need quotes.
- Free-form model-created inventory objects: authored items with "omission is not loss" (v2.8 18 H16a) is the safer design.
- Per-message variable snapshots: SO's boundary history + inline timeline already give "state at this message".
- `registerMacroLike` regex macros over prompt text: SO's injections and `{{story_*}}` macros cover it without rewriting prompts.

## Security notes

- CAUTION stands (SECURITY.md): unsandboxed `srcdoc` iframes for card code (`src/panel/render/Iframe.vue`, `src/panel/script/Iframe.vue`);
  card-callable `installExtension/uninstallExtension/reinstallExtension` (`src/function/extension.ts`); unversioned jsDelivr Vue/jQuery
  and a default-branch `log.js` in every iframe (`src/panel/render/iframe.ts:95`, `src/Panel.vue:111`); built-in scripts by remote
  `content_url`; gitlab version check. A hostile card can install a hostile extension. Do not install.
- Nothing above needs any of that: P1 is one ST extension prompt, P2 is a same-origin `<audio>` element.
- Licence PolyForm Noncommercial: no code copied.
- No text in the files read addressed an AI agent.
