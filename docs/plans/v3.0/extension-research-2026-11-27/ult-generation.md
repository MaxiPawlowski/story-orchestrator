# Ult_generation — 2026-11-27 harvest

meta: https://github.com/wetlabac/Ult_Generation (now framed as "NoPaywall_AI_Roleplay" stack) · `pre-refresh-2026-11-27..e8aea9b`
(26 commits; extension moved to `Ult_generation/index.js`, 612 lines) · root `LICENSE` now **AGPL-3.0** (`Ult_generation/LICENSE`
still MIT): **ideas only** · SECURITY verdict CLEAR (don't run the `.bat`/`.vbs`/`ai_bot.py`) · read: commit log, `Ult_generation/index.js`
`1-40,100-300,440-515`, `Ult_generation/README.md`, file list · skipped: `ai_bot.py`, `.bat`/`.vbs` (security only), `NSFW.json`,
screenshots · prior: `docs/plans/v3.0/extension-research-2026-11-15/ult-generation.md` (P1/P2 → plan 62 F1/F1b).

## What changed

- Analysis now runs **two taggers** on the reference: `ImgUtilsDeepGelbooru` (general 0.35, character 0.45) and `WDTimmTagger`
  `wd-eva02-large-tagger-v3` (general 0.30, character 0.75), concatenated and deduplicated in ComfyUI (`ImgUtilsDedup`) (`index.js:13-38`).
- JS post-processing (`extractTags`, `:202-260`): normalise (spaces → `_`, lower case), drop `rating:*` and meta/censor tags (artist,
  watermark, signature, logo, username, censored, mosaic…), dedupe, then order: other tags longest-first, hair/eyes/bangs/braid/nails
  tags last.
- LoRA lookup now optional (no match → generate without LoRA; ambiguity still refuses, `:110-124`); LoRA 0.7/0.7; Illustrious-style
  quality suffix; result node id fixed to the dedup node (`:10`).
- Repo now also ships a Telegram bot and `start_all`/`stop_all` scripts that start/kill Ollama, ComfyUI and ST (not part of the extension).

## Patterns for SO

### P1. Tagger choice and agreement rule for plan 62 F1 — pattern · image (62 F1/F1b) · planned: 62 F1 · value 2 · effort S (inside F1)
What: the new code is a cheap measurement of what F1 should run. Their evidence `index.js:13-38` (EVA02-large v3 + DeepGelbooru,
thresholds ~0.3). Our state: nothing tags pictures (`src/image/*`, no tagger), F1 planned. Changes to F1's sketch, not a new row:
- Prefer `wd-eva02-large-tagger-v3` (via whatever WD node is installed; node discovery as `comfyDiscover`); DeepGelbooru as optional
  second opinion.
- For identity **use agreement, not union**: Ult unions two taggers at low thresholds to maximise recall for a prompt; F1 proposes
  identity tags the author will pin, where a wrong `blue_eyes` is worse than a missing one. Keep a tag when both taggers emit it, or
  one emits it above a higher bar (~0.6); F1b's contradiction check should use the same rule.
- Their meta-tag blocklist (`:221-225`) is redundant with F1's identity allow-list (hair/eyes/marks/species); keep the allow-list.
- Their "hair/eyes last" ordering is a prompt-weight habit for SDXL; SO pins identity tags verbatim (`src/image/visualPlan.ts:19`,
  `prompt.ts:102`), so order inside the pinned list is the author's, not a tagger's.
- Two tagger models = two downloads; the owner's OK and the space check (AGENTS.md) apply to each.

## Host facts

- `ImgUtilsDedup` / `StringConcatenate` exist as ComfyUI nodes for joining tag strings server-side; reading only the dedup node's
  output (`ANALYZE_NODE_ID = "35"`) fixes the "longest comma string" guess the 11-15 report flagged, though `extractTags` still also
  scans every output (`:207`), so raw tagger strings reach the union anyway (their bug, not ours).

## Not worth taking

- Optional LoRA by name: still deferred (20-visual-bridge §7 stage 6); unchanged verdict from the 11-15 report.
- Quality/negative boilerplate, NSFW tag list: content, not technique.
- Telegram remote start/stop, `start_all.bat` telling users to expose ST on the LAN: unsafe ops pattern; SO servers live in the tray.

## Suspected SO defects

None found.

## Security notes

- Extension talks only to the user-set ComfyUI (`http://<page host>:8188` default, README says start ComfyUI with `--listen` and not
  use 127.0.0.1): browser → ComfyUI directly on the LAN. SO goes through the loopback media plugin; keep it that way.
- `ai_bot.py` (pyTelegramBotAPI) runs `start_all.bat`/`stop_all.bat` through `cmd.exe /c` for allowed Telegram users;
  `start_bot.vbs` launches it hidden. Not loaded by the extension; never run.
- AGPL at root now: ideas only. Tagger models are downloads (owner's OK).
- No agent-addressed text in the diff.
