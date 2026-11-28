# notsosillynotsoimages (Inline Image Generation) — 2026-11-15 harvest

meta: https://github.com/aceeenvw/notsosillynotsoimages · HEAD `dbe892d`, new repo (7 files, `index.js` 580 KB plaintext) ·
**AGPL-3.0: ideas only, never code** · SECURITY.md verdict CLEAR (privacy notes) · read: README (whole), `index.js` targeted
(Prompt Model sidecar `3290-3540`, sidecar range/sanitize `3820-3950`) · skipped: provider request bodies, packs/IndexedDB, crop,
lightbox, iOS transport · prior review of the same lineage: `docs/plans/v3.0/extension-research-2026-11-08/slay-images.md`
(name-gated refs, context images, ref dedup, swipe-aware tag replacement: not repeated here).

## What it is / what differs from slay-images

Same model-written `<img data-iig-instruction='{json}' src="[IMG:GEN]">` tag flow over cloud image APIs. New relative to the
11-08 review:
- **Prompt Model** (sidecar): a second text model reads the finished reply and writes the image block; the block lives only in
  `extra.display_text`, so the narrative the main model sees stays clean.
- **Image-only OOC guidance** per chat (composition, mood, camera) that only the prompt model sees.
- Reference scopes Global → per-character/group → per-chat with lazy override and reset; per-image "rewrite prompt + regenerate".

## How it works

- Sidecar (`index.js:3408-3517`): runs for `normal|regenerate|swipe|continue|append|appendFinal`, skips user/system rows and rows that
  already carry a block (`:3419-3423`). Output validated; on failure **one** corrective retry with a fixed correction line
  (`:3447-3466`). Before writing it re-reads the message and discards when the chat, processing key or `mes` changed (`:3469-3475`).
  Writes `extra.display_text` and the current `swipe_info[swipe_id].extra.display_text` (`writePromptModelDisplayText`, `:3313-3322`),
  so a swipe away and back keeps it. Errors are written as a retry button in the same sidecar, redacted (`:3336-3346`).
- Edited sidecars go through DOMPurify; without it the feature refuses (`:3888-3895`).
- Composing placeholder with elapsed time and Stop inside `.mes_text` (`:3366-3406`).

## Patterns for SO

### P1. Per-chat image direction for the director, not tags — feature · image · partial · value 2 · effort S
What: a short prose note ("close shots, evening light, keep it quiet") that reaches only the image director prompt. Their evidence:
README "Image-only guidance"; per chat, cleared explicitly. Our state: `#so-image-chat-direction` exists but is
`override.extraPositive` (`src/image/ImageChatPrefs.tsx:22,56-58`), i.e. tags appended to the positive prompt
(`src/image/routing.ts:64`); the director (`src/image/prompt.ts:60-110`) never sees it, and on the Qwen route tags do not apply.
Fit: add `direction` to `ImageOverride` (`src/image/settings.ts:17`), one line in the director user message ("Player direction for
pictures in this chat: …", clipped, as data), recorded in the picture's director record. Never reaches play prompts. Player-safe
(their own words, this chat). Sketch: field + line + a jest case that it reaches the director and not `assembleImagePrompt`'s tags.

### P2. Display-only blocks belong in `extra.display_text` and the current swipe's `swipe_info[].extra` — host-fact/pattern · inline UI · n/a · value 1
Their evidence: `:3313-3322,3349-3364`. SO renders inline story UI into slots (`stHost/inlineMount.ts`), never into `.mes_text` or
`display_text`, so nothing to change. Worth one line in gotchas if a feature ever writes `display_text`: ST renders it instead of `mes`
and `clearMessageData` deletes it on swipe (`C:/dev/SillyTavern-MainBranch/public/script.js:10119-10131`), so it must be mirrored into
the swipe's `extra` like theirs.

## Already present in SO (no action)

- Separate model writes the picture prompt after the reply: SO's image director (`src/image/runtime.ts:70-95`, `prompt.ts`), never in
  the narrative.
- Stale-result discard when the reply changed: `rowDropReason` (`src/image/imageRows.ts:36-41`), chat checks in `imagePlace`
  (`src/services/stHost/image.ts:118-160`).
- One corrective retry on invalid director JSON: `src/image/runtime.ts:78-80`.
- Per-candidate Redo: `src/image/ReviewGrid.tsx:22-25`, `runtime.ts:454`.
- Name-gated references: SO routes by the director's `visible` list (see slay-images review).
- Scoped settings (install → story → chat): SettingRow scope chips and per-chat image prefs already.

## Not worth taking

- Model-written image tags in replies (the core feature): prose cost and markup in the transcript; SO decides pictures itself.
- Cloud providers, key storage in extension settings, provider presets: SO is local ComfyUI; keys never live in our settings.
- Browser-only IndexedDB image packs: SO packs are digest-pinned files in ST user data (20-visual-bridge §1).
- Composing placeholder inside `.mes_text`: architecture forbids writes inside `.mes_text`; SO has the HUD pipeline chip.

## Suspected SO defects

None. Checked whether SO's inline picture (`imagePlace` `placement === "inline"`, `src/services/stHost/image.ts:139-146`, writes
`row.extra.media` only) is lost on swipe: ST calls `syncMesToSwipe` before every forward swipe (`script.js:10336-10340`), and the
revert path runs after that sync, so the media reaches `swipe_info[].extra`. No loss found.

## Security notes

- Sends prompts and reference images to the provider the user picks; a blank Naistera endpoint defaults to `https://naistera.org`
  (`index.js:972` per SECURITY.md). User-typed keys sit in extension settings and go as Bearer / `x-goog-api-key`.
- ST headers only to same-origin `/api/backends/chat-completions/status`, `/api/images/upload|list|delete`. No secrets, no
  `/api/users/*`. `stableBuildHash` (`:200-211`) is an attribution watermark naming an IndexedDB store.
- P1/P2 need no network, secret or core patch. AGPL: ideas only; nothing above copies code.
- No agent-addressed text found in the files read.
