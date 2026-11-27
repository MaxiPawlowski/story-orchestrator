# ST Memory Books — 2026-11-27 harvest

meta: https://github.com/aikohanasaki/SillyTavern-MemoryBooks · `pre-refresh-2026-11-27..HEAD` = 2 commits (`bc050cc`, `31c10e7`, "profile
stickiness"), v9.4.0 → v9.5.0 · **AGPL-3.0-only: ideas only** · read: new `profileSelection.js`, diffs of `arcanalysis.js`, `index.js`,
`confirmationPopup.js`, `consolidationRecovery.js`, `sidePrompts.js`, `templates.js`, changelog, user-guide additions · skipped:
`index.build.js` (rebuild), locales, test bodies · prior: `docs/plans/v3.0/extension-research-2026-11-08/st-memory-books.md` · SECURITY: CLEAR.

## What changed

- **Per-chat profile** (`profileSelection.js:4-42`): the chat stores a stable profile key (`memoryProfileKey`) in its scene markers, not a
  list index; "inherit" clears it; a key whose profile was deleted shows as **missing** and falls back to the global default without picking
  another profile by position.
- **Consolidation connection override**: one install-wide key that wins over the chat profile for every consolidation and regeneration call.
- **Profile snapshot at enqueue** (`arcanalysis.js` `snapshotConsolidationProfile`): direct runs, queued jobs and preview retries capture the
  resolved profile before generation; keyword generation during commit uses the same snapshot. A later chat or setting change does not
  re-route a job already queued.

## Patterns for SO

### P1. Route captured when a job is queued — pattern · model routes · our state: absent (by design) · value 1 · effort S
SO resolves the route per call (`runtime/modelCallCore.ts:84`, `runtime/passProfiles.ts:122-143`), so a read queued before a Models-page
change runs on the new route. With one user and install-wide routes that is the intended behaviour, and RunOwnership already drops work whose
chat moved. Nothing to take unless a long queued job (chapter seal map-reduce, `runtime/chapterSeal.ts`) should finish on one model across its
calls; note only.

### P2. Missing reference stays visibly missing, no positional fallback — confirmation · present
SO refuses a routed profile or harness that no longer exists rather than replacing it (`runtime/passProfiles.ts:128`, `:143`) and surfaces it
as the `model-role-outage` check. Same rule.

### P3. Per-chat route override — feature · absent · value 1 · effort M
SO routes are install-wide. A per-chat memory model is not something the owner has asked for; not proposed.

## Host facts

None new.

## Not worth taking

- Profile list UI changes (inherit/missing options): no equivalent list in SO.

## Suspected SO defects

None from this diff.

## Security notes

- CLEAR per SECURITY.md: bundle host and `/api` sets unchanged; same-origin ST endpoints only. No agent-addressed text in the diff. AGPL:
  ideas only.
