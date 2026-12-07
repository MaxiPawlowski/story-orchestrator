# v3.0 plan 82: CPU owed runs (2026-12-05)

Owner 2026-12-05: continue with the CPU rows of `docs/plans/INVENTORY.md` §Owed runs › CPU (37) while the Vast box is
down. Triage and runs by Claude. Each row's outcome is also written to its source plan doc (section "CPU owed runs
2026-12-05 (v3.0 82, Claude)"). INVENTORY is not edited here.

Classes: A run now (no-model lane, offline, harness); B allowed remote (TypeSafe), only if cheap; C needs DeepSeek or
another pay-per-token cloud (not approved): blocked; D needs the GPU/model: waits for Vast; E stale or superseded:
proposed drop.

## Setup

- Lanes 30, 31 (never 0, never :8000). Prepared with `npm run suite:nomodel -- --prepare-only --lanes 30,31` (offline
  seed, keys removed, judge/images/sprites/plugins off), then `st-lanes.mts no-model 30` and `31` (see finding H1).
- Bundle frozen from a copy of the staged slot taken at start: `C:\dev\so-lanes\cpu-owed-2026-12-05\slot`, bundle
  `38797d9c` (staged build of master `6f89edde`, docs-only behind master then). Every lane row ran on it
  (`--bundle <slot>`), so restages by other agents during the run did not reach the lanes.
- The PC was at ~100 % CPU the whole time (other agents and the owner's apps), so rows ran one lane at a time per job,
  and harness timeouts under load are called out as environment.
- Evidence: `C:\dev\so-lanes\30\debug\batch\<stamp>\`, `C:\dev\so-lanes\31\debug\` (runs, payload captures, C2
  records), logs in `C:\dev\so-lanes\cpu-owed-2026-12-05\`; archived with `so-evidence.mts archive --label
  cpu-owed-2026-12-05` and `cpu-owed-2026-12-05b` (`--records-only`, into `test/sessions/evidence/phase-c/`). `npm run sessions:archive` refused on another session's oversized file (`owner-playtest-2026-11-29/payloads.jsonl.gz`, 160 MB > 99.6 MB cap), so the private repo commit is not made; not touched.

## Rows

Each row: INVENTORY text (short) - class - outcome. Source doc in brackets.

1. v2.5 01/G7 sticky across switch + clean host per ST version - E - not run; lane half green x2 (2026-09-26), the clean-host half is release portability; propose drop. [v2.5 01]
2. v2.5 02/C2 guard + control on a fresh lane - A - run x2 (lane 31): script fixed first (story lacked `roster`, branch); RED x2 by its predeclared rule: guard refused every late-bound save and the solo chat kept its rows in all 4 guard attempts, controls 4/4 pass, but 3 of 4 refused saves carried 0 rows (old empty case); the populated case appeared once and was refused; one guard attempt reported the next sandbox persist lost (new). [v2.5 02]
3. v2.5 12 live rows FR/UN/BR/EG/E3/PS-J - E - release packaging; propose drop. [v2.5 12]
4. v2.6 06/K intent lapse from D1 median - A (proxy) + D (real corpus) - no D1 corpus exists; proxy over 7 recorded lane chats: 51 scene gaps, median 3, K 9 (provisional 24); not written. [v2.6 06]
5. v2.6 04/J3 house rules judge-on arm x2 - D - J13 plays 22 real-model turns per arm (+ TypeSafe); the use is off since 2026-10-01, consider drop. [v2.6 04]
6. v2.6 04/A4 CC prompt-bucket live check - D - needs a generating Chat Completion route. [v2.6 04]
7. v2.7 16/C2 tier-D scenarios plans 01-10 - A - run (lane 30 x2, re-runs on 31): GREEN 01, C13, C14, 05 (x2 or more); GREEN 09, 10 (x1, the other runs env); C11-F1a GREEN x1 only with the `open-drawer` fix (RED x2 before: launcher resumes the last page); RED 04 and C2-K1 (they expect ST Summarize/Vector Storage in `secretLeaks`; under `memory.copierFilter` both are filtered: fixture drift), 06 (wand launcher resumes the last page: fixture drift), 08 x3 (Show me / harvest line, undiagnosed). [v2.7 39]
8. v2.7 39/S-17 + 37-S17 scope budget CL - C - DeepSeek; blocked. [v2.7 39]
9. v2.7 39/S-04..S-13 - A for the D parts: S-05 GREEN x2, S-09 GREEN x2, S-11d GREEN x2, S-12d GREEN x2, S-04 GREEN x1 + RED x1 (step 18, persona-lock row not found in time; unstable); S-06 D, S-07/08/10/11/12 CL legs C, S-13 D + C. [v2.7 39]
10. v2.7 39 manifest evidence lag - E - v2.7 release manifest, v2.7 closed unaccepted; propose drop. [v2.7 39]
11. v2.8 04/C5 suggestions CL rows - C. [v2.8 04]
12. v2.8 01/C13-b curator calibration + C12 CL - C (cloud curator; TypeSafe part alone is not the row). [v2.8 01]
13. v2.8 31/F22 so-judge timeouts x2 - D - needs real-play C3 runs (TypeSafe on real replies). [v2.8 31]
14. v2.8 13/B4 live real-judge browser checks per consumer - D - consumers judge real replies. [v2.8 13]
15. v2.8 13 independent J7.4/J7.5 rows, N7 levels - B, not run - cheap in TypeSafe calls but the non-template fixtures were never written (authoring is the blocker). [v2.8 13]
16. v2.8 15 cue + scene read A/B - C. [v2.8 15]
17. v2.8 35 G3/G4/G4r/G9/G10 CL - C. [v2.8 35]
18. v2.8 34 real lore-select TypeSafe leg - B, not run - cheap, but the only fixture scripts the judge; a judge-on variant is owed first. [v2.8 34]
19. v2.8 52/C5 payload goldens - E - already PASS 2026-10-15 (31/31 same); stale row. [v2.8 52]
20. v2.8 69/K10 live CC fixture - D. [v2.8 69]
21. v2.8 70 payload golden B vs F diff - E - v2.8 closed/superseded; fresh master capture taken instead (row 23). [v2.8 70]
22. v2.9 13/C11 freeze - E - v2.9 closed unaccepted (plan 70 D5); full gates also not run on the PC. [v2.9 13]
23. v3.0 cpu-memory group-story-read payload capture - A - done: 9 cases, 47 captures (group-story-read 4), `C:\dev\so-lanes\31\debug\payload-cpu-owed-2026-12-05b\`. [cpu-memory]
24. v3.0 cpu-harness C-H1 repro - A - J6 x3 with `SO_EVAL_JOBS=off DEBUG=pw:protocol`: GREEN 3/3, 0 "Promise was collected"; not reproduced. [cpu-harness]
25. v3.0 cpu-harness C-H4 replay R1 - D - no recorded store. [cpu-harness]
26. v3.0 HF-RECALL latency harness - D (+ harness code owed). [gpu-queue]
27. v3.0 30/small 1 parse-stage refusals - A - done offline: 213 recorded chats, parse 0, ops 39. [30]
28. v3.0 30/small 2 payload defaults vs master - E - branch merged and its features default on; no second side. [30]
29. v3.0 31/S0 baselines - E - S1/S2 already built and rated (S1 on, S2 off); half needs Sol labels. [31]
30. v3.0 32 neutral fixture title - E - rating ran on a neutral copy; renaming drops the `SO-` cleanup marker. [32]
31. v3.0 33 read-prompt payload golden - A - in the row 23 capture. [33]
32. v3.0 33/S4 corpus row - D - fixture authoring + live suite on a model lane. [33]
33. v3.0 34/S0 baselines - E - S1 built, rated PASS, on by default. [34]
34. v3.0 42/M42-F3 live replay tool - D - tool is code work, live arm needs a model. [gpu-queue]
35. v3.0 45 live ST check (cinemagraph, MP4 base swap) - D - needs images on (lanes keep them off). [45]
36. v3.0 59/D2 Sol rating record - E - already on master (43a7eca33 merged). [59]
37. v3.0 68 remote gates parity - D - Vast down; local half is a full gates run (not on the PC). [68]

## Counts

- A (run): 8 rows (2, 4 proxy, 7, 9 D parts, 23, 24, 27, 31; 4 also has a D remainder). Finished: 23, 24, 27, 31, 4 (proxy). With reds/incompletes: 2, 7, 9.
- B (TypeSafe, cheap): 2 rows (15, 18), both not run: fixture work comes first.
- C (pay-per-token cloud, blocked): 5 rows (8, 11, 12, 16, 17; also the CL legs of 9).
- D (GPU/model, waits for Vast): 11 rows (5, 6, 13, 14, 20, 25, 26, 32, 34, 35, 37; also 4's real D1 corpus).
- E (stale, propose drop): 11 rows (1, 3, 10, 19, 21, 22, 28, 29, 30, 33, 36).
(9 is split: D parts in A, CL legs in C.)

## Findings

- H1 `suite:nomodel --prepare` leaves remote authoring paths on (living, branching, prefetch, create, briefing draft, polish), so every `requires.lane: "no-model"` row is NOT-RUNNABLE until `st-lanes no-model <n>` runs, and a payload capture trips on a remote chat-completions call. A full `suite:nomodel` today would report these as not-runnable. Fix candidate: prepare calls the no-model step. Not changed here.
- H2 Launchers resume the last workspace page: fixtures that open the drawer or the wand and expect Play fail after any row that left another page (v27-d-02-c11-f1a, v27-d-06, maybe v27-34-lock-refused step 18). `so-ui open-drawer` fix on the branch turned C11-F1a GREEN; the wand step in d-06 still needs its fixture changed.
- H3 v27-d-04 and v27-d-02-c2-k1 expect ST Summarize (and Vector Storage) in `secretLeaks`; under `memory.copierFilter` (default on) it is filtered, so the fixture asserts superseded behaviour.
- H4 v27-d-08 step 20 (Show me -> inner voice page with the harvest line) failed 2 of 3, step 17 once: undiagnosed; may be the FeatureList move or a regression of the v2.9 13 fix.
- H5 C2 save race: guard holds in every attempt (no row loss), but the populated shape the rule wants appears 1 time in 4; one attempt reports a later sandbox persist lost.
- H6 The PC ran at ~100 % CPU (other agents, owner apps) all session; page reloads over 30 s gave INCOMPLETE/NOT-RUNNABLE rows. Those rows are owed again on a quiet machine or on Vast CPU.
- H7 C: filled during the session (coordinator pause); lanes 30, 31 stopped then.

## Proposed drops (owner to accept in INVENTORY)

- 1 v2.5 01 G7 clean host (release portability).
- 3 v2.5 12 live release rows.
- 10 v2.7 39 Phase C manifest evidence lag (v2.7 release verdict).
- 19 v2.8 52 C5 payload goldens (already PASS 2026-10-15).
- 21 v2.8 70 B vs F payload diff (v2.8 superseded; new baseline captured).
- 22 v2.9 13 C11 freeze (v2.9 closed unaccepted).
- 28 v3.0 30 small 2 (branch merged, defaults flipped).
- 29 v3.0 31 S0 and 33 v3.0 34 S0 (decisions they gated were made by rating).
- 30 v3.0 32 neutral fixture title (rating done on a copy; marker needed).
- 36 v3.0 59 D2 record (already on master).
- Consider: 5 v2.6 04 J3 (house rules use is off since 2026-10-01).

## Branch (not merged)

- `v3.0-82-c2-roster` (worktree `C:\dev\so-82-c2`): `204cfe856` C2 save-race story gets `roster: []` (validation now
  requires the array; the script could not import its own story); `628e1232a` `so-ui open-drawer` clicks Play in player
  view (the launcher now resumes the last page, so fixtures that open the drawer and read `#so-player-overview` failed;
  after any row that left another page open; C11-F1a GREEN with it). Tests: `node --test scripts/debug/lib/c2SaveRace.test.mts` 8/8. Full
  gates owed (Vast).

## Unresolved questions

- K for the intent lapse: write the proxy K (9) or keep 24 until a scripted D1 corpus exists?
- C2 save race: accept "the guard refuses the late save and the solo chat keeps its rows" as green, or keep the
  populated-shape rule (red until the refused save carries rows in every guard attempt)?

## Decisions 2026-12-05 (v3.0 82)

- Proposed drops accepted (Claude, coordinator), J3 included: rows 1, 3, 5, 10, 19, 21, 22, 28, 29, 30, 33, 36; decision line in each source plan and INVENTORY.
- K stays 24; the proxy 9 is a note (v2.6 06).
- C2 keeps the strict rule. H5 "next persist lost" was a harness artefact (health read before the save settled); fixed on `v3.0-82-c2-roster` `88446c201`; run 3 GREEN (v2.5 02).
- Merged 2026-12-06 (Claude, coordinator go): `v3.0-82-c2-roster` (C2 story `roster`, `so-ui open-drawer` lands on Play, C2 next-persist settle wait) merged with origin/master 86a034867 as f92b9cc33, pushed to master. Gates in `C:\dev\so-82-c2`, default TEMP: `npm run gates:quick` green (183.4 s, defect replay 32/32 killed); `npm run gates` (no --resume) all green in 521.0 s (typecheck, build, typecheck:test, test:replay, test:debug, debug:typecheck, test:release, test:plugin, lint, test, test-storybook:ci 212 suites / 1232 tests). Not staged into the owner ST (not asked).
- C2 second strict green after the merge: lane 31 (no-model), bundle 0b74b74d frozen from the f92b9cc33 build, `so-c2-save-race.mts run --group 1759606632088 --attempts 2`: GREEN, guard 2/2 refused a 2-row late save, controls 2/2 pass, `nextSettled` true in all 4, solo rows 2 -> 2, cleanup clean (`C:\dev\so-lanes\31\debug\c2-save-race-merged-run4.json`). With run 3 that is two strict greens; C2 is done. A first try died on `ChunkLoadError` (the lane page still ran the old bundle when the route switched; reload after freeze fixed it) and left one empty sandbox chat and the C2 story in the lane 31 copy only.
