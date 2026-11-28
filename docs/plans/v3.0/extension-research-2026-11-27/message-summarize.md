# MessageSummarize (qvink) — 2026-11-27 harvest

meta: github.com/qvink/SillyTavern-MessageSummarize · head `1b591b1` (2026-11-16, README only) · **AGPL-3.0** (ideas only, never
code) · read: `git log`, a content diff against the old corpus clone, README diff, manifest · skipped: a second full code read (see
below) · prior review: `docs/plans/v2.4/extension-research/improved-memory-and-summarization.md` (same code) · SECURITY-new.md: CLEAR.

## What it is / what changed

- **Same extension as the v2.4 "Improved memory and summarization (qvink_memory)" review.** The repo was renamed (old remote
  `qvink/qvink_memory`, clone `C:/dev/st-extensions-research/improved-memory-and-summarization/source`). Manifest still says
  `qvink_memory` 1.3.29.
- The new clone matches the old clone byte for byte apart from line endings (`diff -r --strip-trailing-cr`: no differences).
  Last code commit is still `81b3326` (2026-05-25), the one the v2.4 review read.
- The only change since: `1b591b1` adds a README troubleshooting item: a Connection Profile request uses the profile's response
  preset (temperature, max tokens) only when "Settings Preset" is ticked on that profile.
- So nothing changed in its approach. This report re-checks the v2.4 list against SO today.

## How it works

Unchanged; see the v2.4 review §How it works. One summary per message, stored on `message.extra` and mirrored into
`swipe_info[swipe_id].extra`. A short-term tier rotates by budget, and the long tier holds only what the user marks "remember". An
interceptor hides summarized raw messages through `symbols.ignore`, with a frozen or stepped threshold so the prompt cache holds.

## v2.4 ideas against SO today

1. Append-only short_term (4/M). Still absent: `runtime/coordinators/extractionCoordinator.ts:438-461` feeds `previous?.text` into
   `buildShortTermSummaryPrompt` and calls `replaceShortTerm`. **Triaged SKIP** as v2.8 61 V9 ("chapters + compaction cover the
   window"). Spikes: v2.5 SP4, v2.6 03. No new code argues for reopening it.
2. Context trimming with a stepped threshold. **Present** as plan 40 compaction: `memory/historyCompaction.ts:1-3`, 0.75/0.5
   hysteresis, keep 12.
3. Per-tier `scan`. **Present**: `services/stHost/extensionPrompts.ts:44-51` passes `scan` only for keys the registry marks
   scannable. 56 C8 (lore keyed on public story state) is the planned extension.
4. Per-row injection state. **Present** in the store: `memory/inject.ts:89-99` records a fate per row (`near-duplicate`, filtered).
   Whether the Memory tab shows it to the player was not re-checked.
6. Abort in-flight memory calls. **Present**: `extractionCoordinator.ts:449` passes `signal: run.signal`.
7. Real tokenizer budgets. **Present**: `extractionCoordinator.ts:452` counts with `budget("synthesis").meter`.
9. `itemizedPrompts` as per-message evidence. **Absent** (no `itemizedPrompts` in `src/`). Harness-only value; SO has
   `st-payload` and `GENERATE_AFTER_DATA` capture. Still 2/S; nothing new.
10. Swipe-return read cache. **Spiked** as v2.5 SP1: S1 and S2 passed, but the verdict waits on S3 and S4
    (`docs/plans/v2.5/09-sp1-spike-report.md:3`). Same state as before.

## Patterns for SO

### P1. Profile preset vs. sampler for side calls — host-fact · model routes · our state: present · value 1 · effort S
The README fix says ST Connection Manager requests take sampler settings from the profile's saved preset only when "Settings
Preset" is part of the profile. SO's side calls send `includePreset: true` (`services/stHost/modelReply.ts:177`). So a profile saved
without its preset runs memory/extraction passes on whatever sampler the request carries.
- Test-idea: `so-run-header` could record, per routed profile, whether it carries a preset. A row would only show up when a
  difference is seen. No product change.

Nothing else. The approach SO did not take (append-only per-message summaries, storage on the message) was weighed and skipped
on the record (V9; cairn-memory 11-15 P6, "keep rollback ≡ replay").

## Host facts

- Unchanged from the v2.4 review. The README states that a CM profile's response settings apply only when the profile stores its
  preset. This is an author claim, not re-verified in ST source here.

## Not worth taking

- Everything in the v2.4 list not named above: already built, triaged, or spiked.

## Security notes

- CLEAR (SECURITY-new.md). The only `fetch` reads its own `manifest.json` (`index.js:689`). Its prompts are user-editable
  STscript/macro templates, but nothing reaches SO.
- Nothing in the repo is addressed to an AI agent. README line 183 is user advice about summary prompts.
- AGPL: ideas only.
