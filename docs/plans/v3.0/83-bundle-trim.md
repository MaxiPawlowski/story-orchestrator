# v3.0 plan 83: bundle trim (2026-12-05)

Decision: owner 2026-12-05, `75-playtest-review.md` §Owner decisions item 15: the 1,300,000 B main-bundle budget is not
raised; first lazy-load code not needed at startup. Pending branches need ~2-3 KB each. Target: free at least 25 KB from
the main chunk, no behaviour change. Built by Claude on branch `v3.0-bundle-trim` (worktree `C:\dev\so-bundle-trim`),
not merged (coordinator merges it first, before the other pending branches).

## Method

- `webpack --mode production --json` on master, main-chunk modules ranked by size with their importers (stats `reasons`).
- The main chunk is mostly host access (`stHost/*`), React and the runtime core the page needs before the first boundary.
  The largest block reached only through `runtime/index.ts` at `startRuntime()` is the runtime wiring: scheduler,
  judge + scene, talk, generation observers, trace, feedback.
- Moved it behind a kit `index.tsx` preloads before `startRuntime()`, the lore kit pattern (plan 71): the call sites in
  `startRuntime()` stay synchronous.

## Change

- `runtime/wiring/kit.ts` re-exports `startScheduler`, `startJudge`, `startScene`, `startTalk`, `startKeepLastQuestion`,
  `startPromptTrials`, `attachGenerationObservers`, `subscribeGenerationEvents`, `subscribeTraceEvents`, `startFeedback`.
- `runtime/wiringPort.ts`: `loadWiringKit()` (cached), `wiringKit()`, `wired()` (throws when not loaded).
- `index.tsx` starts the load with the other kits and awaits it **without a catch**: unlike the optional kits, the runtime
  cannot run without it, so a failed chunk fails the extension load the same way a failed main bundle does.
  `startRuntime()` reads `wired()` before setting `started`.
- `runtime/macros.ts` is not part of this: plan 79.7 (`v3.0-79-load`, merged as `a5738d486`) already made it a lazy chunk;
  master was merged into the branch before measuring.
- Guards: `lazyHarness.guard.test.ts` `LAZY_RUNTIME_WIRING` (kit + the six wiring modules not statically reachable from
  `src/index.tsx`). Tests that call the real `startRuntime` preload the kit next to the lore kit (generationWiring,
  lifecycleDispose, loreForceWiring, startupWiring, stopRuntime, shippedSurface). `.claude/rules/architecture.md` bundle line
  names the kit.

## Before / after (dist/index.js)

- master `d52438731`: 1,299,799 B; master `a5738d486` (79.7 macros lazy): 1,296,657 B.
- branch after merging `a5738d486`: **1,226,633 B** (-70,024 B; headroom 73,367 B).

Modules leaving the main chunk (source bytes before minify, 147,864 B total incl. `macros.ts`/`qualityMacros.ts` from 79.7):
`extraction/scheduler.ts` 27,495; `runtime/judge.ts` 15,613; `runtime/boundaryWork.ts` 13,134; `wiring/talk.ts` 12,771;
`coordinators/sceneCoordinator.ts` 11,354; `wiring/generation.ts` 10,693; `wiring/scheduler.ts` 7,967; `talk/rules.ts` 7,474;
`runtime/feedbackPort.ts` 6,218; `wiring/judgeScene.ts` 4,363; `wiring/trace.ts` 3,300; `talk/aliases.ts` 3,221;
`awayNotice.ts`, `extraction/failover.ts`, `wiring/feedback.ts`, `extraction/cues.ts`, `prefixDriftHost.ts`,
`extraction/cadenceWindow.ts`, `breakerWatch.ts`, `judge/directorEligible.ts`, `wiring/tracedScheduler.ts`,
`promptWindowHost.ts`, `speechConsequence.ts`, `judgeDriftHost.ts`, `promptBucketsHost.ts`, `whereabouts.ts`, `spikeSeams.ts`.

## Gate record

- Branch tip: wiring kit cfdec3ed5, merge of master a5738d486 1a1c6b1aa, architecture doc line.
- Affected jest (lazyHarness, generationWiring, lifecycleDispose, loreForceWiring, startupWiring, stopRuntime, shippedSurface, promptCost, macros): green; startupWiring had one failure under a concurrent build, 13/13 green alone.
- `npx tsc --noEmit`: green after the merge.
- `npm run gates:quick`: typecheck, typecheck:test, lint, jest related ok; defect replay --cached FAIL on ENOSPC (C: had ~0.3-0.6 GB free, other worktrees running gates), not a code failure.
- Full `npm run gates`: NOT RUN yet (C: full, 2 other gates.mjs runs active). Owed before merge.

## Unresolved questions

- None.
