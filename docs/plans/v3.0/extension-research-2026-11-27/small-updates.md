# Small updates — 2026-11-27 harvest

Tiny diffs since `pre-refresh-2026-11-27`. Read by `git diff` from outside each clone; nothing run. Licences per SECURITY.md.

- **js-slash-runner** (PolyForm Noncommercial: ideas only; CAUTION stands) — `src/function/generate/generateRaw.ts:439` now filters
  depth-WI extension prompts by `^customDepthWI(?:-\d+-\d+|_\d+_\d+)$`: ST's key is `customDepthWI_<depth>_<role>`
  (`public/scripts/constants.js:54`), so their old dash pattern let depth WI into `generateRaw` twice. SO does not key on that name
  (grep `src/`: none); no action. Plus a folder-export option fix and dep bumps.
- **languagetool** (MIT) — one-time input-selector migration flag and a 250 ms debounced save while typing. Nothing for SO.
- **stat-us-maximus** (AGPL: ideas only) — when a message has no `force_avatar`/`original_avatar`, it looks the speaker up by
  `name`. SO's own system rows (`extra.so_row`) and `/sendas` NPC replies may now get a portrait by name; cosmetic, no conflict.
- **dynamic-response** — licence only: AGPL-3.0 + `NOTICE.md` added (was none). Still ideas only.
- **improved-memory-and-summarization** (AGPL) — README troubleshooting: save the response preset into the connection profile so
  its requests use it. Matches SO's model-route practice; nothing to take.
- **autoexpress** (MIT; CAUTION stands for the Emotica app) — README gains two Live2D demo recordings. Nothing to take.

No suspected SO defects. No agent-addressed text in these diffs.
