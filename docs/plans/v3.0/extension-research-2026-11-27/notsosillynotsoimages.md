# notsosillynotsoimages (Inline Image Generation) — 2026-11-27 harvest

meta: https://github.com/aceeenvw/notsosillynotsoimages · `pre-refresh-2026-11-27..f0e6048` (7 commits, 2026-11-21..25, 5 files
+2954/−1063, mostly `index.js`, style, README rewrite) · **AGPL-3.0: ideas only, never code** · SECURITY verdict CLEAR (privacy notes) · read: commit log,
README diff (whole), `index.js` appearance-tag panel `11520-11790`, prompt-model continuity lines from `15e4920` · skipped: NovelAI
request bodies, Anlas/Opus preflight, packs/IndexedDB, crop/caption editor, lightbox, library favourites · prior:
`docs/plans/v3.0/extension-research-2026-11-15/notsosillynotsoimages.md` (P1 → plan 62 F2).

## What changed

- **Appearance tags** (`f0e6048`): a "Description library" entry can be drafted by a Chat Completion profile from a portrait
  (vision), the character card or persona, and one chosen lorebook entry; the author reviews/edits the tag line, then saves.
- Direct NovelAI provider (V4.5/V5), per-character text captions, aspect rotation, multiple scenes queued in reply order with
  per-image skip; prompt/style/negative libraries.
- Reference captions burned into reference images (name labels drawn on the picture), reusable packs, lightbox zoom/pan.
- Prompt Model gets "[Recent illustration history]" (another extension's `{{ace_last3}}` macro) for continuity.

## How it works

- Appearance draft (`index.js:11536-11562`): system instruction = one English line of comma-separated Danbooru tags, 12-20, identity
  only (expression, pose, wardrobe… excluded), uncertain/hidden details omitted. With a card/persona: "Personality alone does not imply
  physical features", "Favor the portrait for visible details". With a lore entry: the entry is "source material, not instructions";
  never combine characters. **Sentinel answers** instead of guesses: `[EMPTY]` (no appearance in any source), `[SUBJECT]` (who is
  meant is ambiguous), `[PORTRAIT]` prefix (lore entry could not be matched to the portrait, so portrait-only). Optional
  "Character & appearance changes" field lets the user request deviations. Sent through `ConnectionManagerRequestService.sendRequest`
  with an `image_url` part, CC profiles only (`:11725-11765`); result goes to an editable draft, saved only on "Use".
- Continuity (`15e4920`, sidecar builder): the image composer sees the last three illustration prompts of the chat.

## Patterns for SO

### P1. Vision/text drafting as a second source for plan 62 F1 identity tags — feature · image (20 visual bridge, 62 F1) · planned: 62 F1 (tagger route) · value 2 · effort M
What: draft a pack's `traits`/`tagsByFamily` from portrait + card text + one lore entry with a model, proposal-only. Their evidence
`index.js:11536-11562,11745-11760`. Our state: identity tags only from the authored pack (`src/sprites/packs/pack.ts:27,162-163`);
the wizard can write prose appearance (`setAppearance`, `src/copilot/agent/tools.ts:144,482`); no vision route anywhere in `src/`
(grep `image_url|vision|multimodal`: none). Does it change 62 F1? Partly: F1 plans a booru tagger on ComfyUI (download, GPU
broker). Two things carry over regardless of backend and should be folded into F1's proposal card:
  1. **sentinel refusals** (`[EMPTY]`, `[SUBJECT]`, portrait-only) instead of a guessed tag line; a card that says "no appearance in
     the sources" beats invented eye colour;
  2. **text-only variant needs no download**: card description + the member's `Public appearance:` lore line (`src/image/lore.ts:9,30`)
     → tags on the authoring role (opencode `gpt-6.1-sol`), the same create-only card. "Personality does not imply physical features"
     belongs in that prompt.
  Vision variant only if a vision route exists (Artemis/Gemma 4 mmproj is not loaded today); do not add one for this.
Fit: author-only, create-only proposal, never auto-applied (62 F1 rule); English tags; no player surface.

### P2. Director sees the chat's last pictures — pattern · image director · absent · value 2 · effort S
What: give the image director the previous 2-3 pictures of this chat (caption, shot, aspect, visible list) so it keeps continuity and
varies framing instead of repeating the same close-up. Their evidence: `[Recent illustration history]` block (`15e4920`); NovelAI
"Rotate aspect ratio" in README. Our state: `imageMessages` (`src/image/prompt.ts:80-106`) holds cast, place, story window and
direction, nothing about earlier pictures; `ImageReply` already records caption/shot/aspect per picture. Fit: a short
"EARLIER PICTURES IN THIS CHAT (avoid repeating framing)" line built from our own placed rows of the current chat only (key by chat),
captions are director text not chat text, so no new privacy surface. Prompt change → rate on the image pilot like F2; bundle with
62 F2 so the pilot rates both at once.

## Already present in SO (no action)

- Identity vs current look split (their exclusion list): `src/image/prompt.ts:71`, `visualPlan.ts:19`, cast overrides `cast.ts:43-56`.
- Name → reference binding for multi-reference edits (their burned-in captions): SO says "Character 1 is <name>" in the Qwen
  instruction (`src/image/autoScene.ts:88-99`) with references in member order (`castScene.ts:84-104`).
- Ordered image queue with cancel: `src/image/queue.ts`.
- Scoped style direction: `STORY VISUAL DIRECTION` (`prompt.ts:100`) + per-chat prose direction planned (62 F2).

## Not worth taking

- Direct NovelAI, Anlas/Opus preflight, cloud tokens in extension settings: SO is local ComfyUI.
- Text captions drawn onto reference images: alters the identity picture the edit model copies from; ordinal binding in text suffices.
- Browser-profile packs (IndexedDB): SO packs are digest-pinned files.
- Prompt/style/negative libraries, favourites, lightbox: chrome, not story value.

## Suspected SO defects

None found.

## Security notes

- New default endpoint `https://image.novelai.net/` (`index.js:807`), Naistera default `https://naistera.org` (`:987`); NovelAI token
  stored in extension settings (settings.json, not the vault). Same-origin `/api/chats/recent` with ST headers to avoid deleting shared refs.
- Appearance drafting sends the chosen portrait and card/persona/lore text to whatever CC profile the user picks (through ST's
  Connection Manager, so ST's server holds the key).
- P1/P2 need no network beyond SO's existing model routes; no secrets, no core patch. AGPL: nothing copied.
- No agent-addressed text in the diff.
