# v3.0 74 — Feature quality: refine inner, living, scene; evaluate for quality

Opened 2026-11-30 by the owner: "a mi me preocupa la calidad ... Solo me interesa lo que suma calidad, no tener features
porque si, pero tampoco descartarlas tan rapido. Podemos refinarlas un poco? Quizas incluso reevaluar como estamos haciendo
las evaluaciones. Y cuando pidas a sol que evalue, tambien es valido que otra instancia de opus haga la evaluacion en paralelo."

## Decisions
- D1 (owner 2026-11-30): quality is the criterion, not time. A feature stays only if it adds quality; none is dropped on one weak
  measurement. Refine first, then measure with an evaluation that can see the feature's promise.
- D2 (owner 2026-11-30): a second blind rater, a Claude Opus instance, rates in parallel with Sol; agreement is reported.
- D3 (Claude 2026-11-30): plan 70 D2 feature freeze does not block this: it is triage of the owner playtest's findings.

- D4 (owner 2026-11-30): "Usa opencode claude". The Opus rater runs through opencode, model `anthropic/claude-opus-5-5` (probe answered PONG), same runner as Sol; the `claude -p` path stays for a future login but is not used.

## Why the W-G verdict (plan 73) is not enough
- One reply at lead 0, rated on one overall score: scene and living pay off over several turns (continuity after a location
  change, a road that answers the player's divergence); inner pays off in character coherence and initiative, not in one line.
- 20 pairs: every split was within chance (sign test p 0.5-0.8).
- One rater (Sol), no agreement measure, no "no difference" calibration.
- The owner playtest shows failures in exactly these areas (counts only, details in the private evidence): stale location in
  2 replies, a used device offered again (1), a direction contradicting an earlier line (1), the narrator writing the player's
  action (1), a CJK token (1, fixed by C47).

## Work
- A. Audit (per feature, from the owner playtest evidence `test/sessions/evidence/owner-playtest-2026-11-29`, private):
  what the feature produced, sampled with the reply it fed; failure modes with counts; concrete refinements. Inner, scene,
  living each audited separately. Reports carry counts and patterns, never campaign text, in this public repo.
- B. Evaluation v2 (W-G2): per-feature rubric (inner: in-character intent, initiative, consistency with what the member knows;
  scene: location/fact continuity across the change, no repeats; living: the road answers the player's choices, no dead ends),
  multi-turn windows (`--lead` k turns), predeclared floors and N from a power estimate, position-randomized pairs with a
  "same" option and planted identical controls, two raters (Sol via opencode, Opus via the claude harness) in parallel,
  agreement (Cohen's kappa) reported; a split verdict is "unclear", not a loss.
- C. Refine per audit (one branch per feature, gates on Vast), then W-G2 on the refined builds against the current master.
- The owner decides any default change from W-G2 results.

## Status
- 2026-11-30: opened; A (3 audits) and B (method + Opus rater path) started by Claude with Opus agents.

## D. Evaluation coverage (all features) (Claude 2026-11-30, read-only audit)

Scope: every id in `src/features/registry.ts` (`SOURCE_FEATURES` incl. the per-use judge features). Inner (`inner-voice`,
`thought-carry`), living (`living-story`, `story-branching`, `living-leads`, `director-candidates`, `scene-test`) and scene
(judge `sceneTrigger`/`sceneTracker`) are audited in A/B and only listed. Rows with the same evidence and the same gap are grouped.
Sources: INVENTORY §Owed runs (230 owed, SOL 46, OWNER 55), plan 72 G1-G10, plan 73 W-A..W-J, plan 71 C-rows, the plan records cited.

Verdicts:
- **measured**: a real-model output was rated or scored against the feature's player promise, with a predeclared floor.
- **proxy**: real-model evidence exists, but it measures a component (classifier accuracy, extraction tier, code rule over real
  replies), not whether play gets better.
- **plumbing-only**: jest, goldens, no-model scenarios, payload goldens: correctness, not quality.
- **none**: nothing beyond existence/Storybook.

Proposed tests use the W-G2 protocol (B above): position-randomized on/off pairs from the same cell, a "same" option, planted
identical pairs as control, Sol (opencode `openai/gpt-6.2-sol`) and Opus (claude harness) blind in parallel, Cohen's kappa
reported, split = unclear. N: 40 pairs detects a 0.70 preference (one-sided 0.05, power ~0.8); 80 pairs detects 0.65. Windows
are `--lead k` turns before the rated reply plus the number of replies rated after the switch.

### Table

| Feature | Promise to the player | Quality evidence today | Verdict | Gap | Proposed quality test (rubric; window; N) |
|---|---|---|---|---|---|
| `stories`, `group-binding`, `road-ahead`, `branches`, `story-scenario`, typed gates (judge `typedExtraction`, `lookahead`) | The story moves on when the player earned it, not before | Engine jest, journeys j1/j3/gs1-gs4 (code checks on real replies), judge typed calibration 0.83 (answered 53/54), 73 W-D early-fire audit (offline, playtest), 71 C13/C36 early fires found by play | proxy | No rating of "was this transition earned" with a real model; W-D flags, nobody labels | Fired transitions sampled (all early-flag ones + random): earned / early / late + evidence named; window 4 turns before, 1 after; N 40 transitions |
| `pacing`, `path-arc`, `stuck-ladder`, `pacing-engagement`, `open-stretches`, judge `stallCheck`, `adversityTrend`, `idleCheck`, `toneCheck`, `attentionCheck` | Scenes neither stall nor get pushed; a stuck player gets a lead | 52: window agreement 14/40 MISS, blind pushed-flags MISS (14 vs 12); stall calibration 84/84; stuck-ladder hard floors deterministic (43 P1); open-stretch A/B owed (v2.8 19 M2); 4 judge uses ~90 calls each a playtest at p95 8-10 s (73 W-B) | measured, missed (52); rest proxy | High judge cost, the only quality reading missed; stuck-ladder effect never rated | Pacing rubric (pushes / stalls / natural invitation, stuck player unstuck within k turns); window lead 6, rate the next 3 replies; arms all-on vs all-off; N 40 |
| `speaker-direction`, `talk-chain`, `keep-last-question`, judge `director`, `directorCritic` | The right character answers; nobody dominates or vanishes; one question at a time | Director calibration 0.88 (22/25); nightly rows c34/c37/c6/talk-retry (code verdicts on real replies, c37 RED 1 of 2 on 11-29); j5 x2; 73 participation KPI (shares 0.36/0.32/0.30); 71 C6, C20, C28, C34, C37, C43, C44 (7 playtest findings); 19 blind quality floor never run | proxy | Every turn, most playtest findings, no blind rating of the choice of voice | Round rubric (addressed member answered, owed lead spoke, voices fit the scene, no dominance); window one player round; arms judge+director vs rules-only; N 40 rounds |
| `cross-voice-trim`, `stray-script-repair`, `prose-repairs`, `dry-names`, own-name repair | No lines written for others, no stray script, fewer tics, names intact | so-kpi guardrail rates (trims 0 to 20 per 100 by arm, own-name 7.2 per 100); 59 D2 Sol 12 pairs PASS on the bar but raw preferred 7-4; 42 hard floors (jest); C47 fix; C41 (a stranger's line cut) | measured (prose repairs, weak N); rest proxy | Trim false cuts and reply damage never rated; prose repair N 12 | Before/after pairs of the same reply (exact pairs, like 59 D2): rubric coherence, voice, broken text; window 1 reply; N 40 changed replies per repair |
| `character-delivery` | Each character sounds like itself | v2.9 02 S6: blind attribution gain 0 at ceiling (first set), +100 points on the harder set (met); jest leak floor | measured (attribution only) | No on/off rating of play quality; private block every member turn | Voice rubric (distinct, consistent, no bleed) on/off; window lead 3, 3 replies; N 40 |
| `reply-polish` (shadow) | Off-voice words removed without harm | v2.9 03 shadow pilot 24/24 untouched; rating floors (zero change, preference >= 60 %) never run; owner switched it off for the playtest | plumbing-only | Owed since v2.9 | Shadow output vs raw, exact pairs; window 1 reply; N 40 changed |
| `outward-narration`, `history-notes`, `swipe-contrast` | Only what can be seen is narrated; place and time stay right; a swipe differs | 31/34 Sol 25 pairs: outward PASS (13/12, near null), notes PASS (25/0, contradictions 2 vs 20), swipe FAIL (2/25, off) | measured | Single rater, 25 pairs, outward near chance | Re-rate outward with Sol+Opus, N 40; notes settled |
| `skip-ahead` | Skip routine and land where needed | 32: Sol preferred 20/5, `landsAtThreshold` 14/25 MISS (floor 20); off | measured, missed | Off by default; landing miss | After a refinement: same capture, N 40 |
| `memory`, `memory-tab`, `memory-lore`, `compaction-tokens`, `summary-guard`, `shorter-retry`, `supersede-verdicts`, `place-fold`, `cited-canon`, `removal-evidence` | The story remembers what happened and the replies use it | Live suite facts 14/20 = 0.70 (floor 0.68), rejected 36/36; 73 W-F needles: memory-arm retrieval 5/12 NF2 MISS, answer 6/12 at floor, facts tier held 0/12 needles, block precision estimate ~0 (guidance 0.08, facts 0.03); 41 offline floors (A1 met, A2 0.13 met, A3 0.375 miss); 61 probes met, E1 real rows owed; 71 C40 (harness), C42; read p50 19.6 s, 147 reads a playtest | proxy (recall measured, missed) | Read path costs ~5.7 side calls a boundary; no rating of replies with memory vs without once the history is out of the window | Needles x2 (second run owed), plus blind continuity rubric (consistent with earlier facts, no invention, no stale) with history hidden past 16 messages; window lead 10, 3 replies; arms memory blocks on/off; N 40 |
| `neighbour-read`, `read-keys`, `permanent-facts`, `constraint-recall`, `clean-contract`, `focused-passes`, `durable-field`, `relation-rows`, `social-acts` | Reads file better memories | Live suite memwave arms (43 H2), token cost floors met (43 M1-M4), 66 spike K1/K3/K2 FAIL, K4 floors met (+0.14 headline), 69 arms owed | proxy | Extraction tiers only; no play effect | Fold into the memory row's continuity test as arms once 66/69 decide |
| `mention-ledger`, `strength-retention`, `retrieval-query`, `recap-outside-window` | Characters do not repeat what was just said; the right memories are injected | MW1-B2 restatement 0/47 vs 5/70, off-on 0.071 MISS (floor 0.10, direction holds); MW1-B1 detector precision 0.65 MISS; B3/B4 INCOMPLETE (41) | measured, missed | B3/B4 never completed | Restatement count + blind repetition rubric; window 30-turn session per arm; N 2 sessions per arm, 40 rated replies |
| `chapters`, `recap`, `consequences-recap`, `chapter-cards`, `story-record`, judge `canonVerify`, `canonDraft` | A faithful "story so far" and a welcome back | Chapter-seal goldens, no-model scenarios, v2.8 46 RP of recap value owed, canon verify 10 calls a playtest, synthesis/canon p95 81 s | plumbing-only | Player-visible text never rated | Recap rubric (faithful, complete, no spoiler, no held secret); window a chapter; Sol+Opus with the transcript; N 30 recaps |
| `continuity-warden`, judge `wardenLore`, `wardenVoice` | Replies do not contradict established facts or lore | Continuity calibration 0.97, warden-lore 60/60; 43 C2 contradiction checker baseline 0-1 per 100 replies; 180 + 84 judge calls a playtest | proxy | Classifier is accurate; nobody measured whether the note changes replies | Contradiction rate (43 C2 checker) + blind continuity rubric on/off; window lead 8, 3 replies; N 40 |
| `private-knowledge`, `row-audience`, `copier-filter`, `witness-record`, `rumors`, `promises-remembered`, `npc-commitments` | Secrets stay with who knows them; promises and gossip are remembered | `secret*.review` tests, payload goldens, 66 K2 leak FAIL (summary gating spike only); witness W2 owed (v3.0 12), rumors G7/G8 voicing owed (v2.8 44), promises labelled sets owed (v2.8 47) | measured for leaks (deterministic); rest plumbing-only | Leak promise is binary and covered; "acts on what it knows" and promise recall never rated | Promise/rumor recall rubric (kept, mentioned when relevant, not leaked); window from promise to 10 turns later; N 30 promises |
| Lore: `lorebook-switching`, `story-lorebooks`, `late-lore`, `lore-pins`, `seeded-lore-chance`, `lore-budget-evidence`, `lore-lexical`, `lore-hold-round`, `lore-prefer-known`, `lore-lifetime`, `lore-while`, `lore-state`, `lore-editor-merge`, judge `loreSelect`, `loreExclusive` | The reply has the lore for where you are, not stale or wrong lore | Lore calibration 0.897 (recall 26/30, precision 26/28), 73 W-H drift 192/196; 34 S2 pins PASS x1; nightly lore-while; 42 F1 hard floors; lore judge 166 calls a playtest, 26 timeouts | proxy | No measure of lore use in replies (W-F precision covers story blocks, not `wi:story`) | Lore grounding rubric (uses the right place lore, no stale lore, no invention) + W-F `wi:story` precision; window lead 5, 2 replies; arms selector on/off; N 40 |
| `curator`, `curator-create`, `curator-markers`, judge `curatorFilter` | The world book keeps up with the story | Curator-create goldens, filter calibration 0.889, v2.1 07 curator rubric never scored, v2.8 61b real rows owed; 25 calls a playtest, p95 34 s; W-G owed `--lead` | plumbing-only | Value lands turns later; never measured | Entry accuracy (labelled) + later-reply consistency rubric; window lead 10, 3 replies; N 30 |
| `meanwhile-proposals`, `adaptive-agendas`, `character-life`, `story-calendar`, `reactive-cues`, `delayed-echoes`, `threads-put-off`, `story-patterns`, `factions`, `relationship-labels` | The world and characters act on their own and remember | v2.9 04 cues C2 30/30 but cue-off arm also 30/30 (effect 0); v2.9 07 echoes 18/20 acknowledged (pilot, met); 50 agendas G9 FAIL; v2.9 05 patterns synthetic met; 33 deferrals live suite facts -0.05 MISS, RP owed; 51/53 labels/factions RP owed; 57 B4 flashback MISS x2 | proxy, mostly missed or owed | Private lines every member turn; no on/off play rating for any | One shared "living world" rubric (initiative fits, remembers, not repetitive, no contradiction) on/off per feature; window lead 8, 3 replies; N 40 per feature, cheapest first: cues, echoes, life |
| `quests`, `quest-resolutions`, `situations`, `situation-pressures`, `check-push`, `check-pending`, `roll-chips`, `codex`, `observations`, `public-sheet-narration`, `in-chat-quest-accept` | Quests close right; checks feel fair; the sheet matches the story | 48 journey x2 PASS then a later run MISS (5/6); 49 floor 1 MISS, Sol commitment owed; 60 C1 Sol rating owed (quota); 47 B2 roll blind owed; v2.9 08 O1-O3 met, O4 waits the owner; nightly C1 check turn (code) | measured partly (48); rest owed | Player-felt fairness never rated | Check/quest rubric (outcome fits the act, cost/twist lines land, no player action written); window the check turn + 2; N 30 |
| `story-briefing`, `briefing-draft`, `player-setup`, `new-game-plus` | Start knowing who you are, without spoilers | v2.8 10 CL floors not run (30 drafts, 0 spoilers, >= 70 %), 45 sequel play owed | plumbing-only | Owed | 30 drafts rated spoiler / useful by Sol+Opus; N 30 |
| `suggestions`, `in-chat-chips`, `your-move-chip`, `ask`, `ask-starters` | Useful next-move ideas and answers, no spoilers | v2.9 06 F1-F3, F5 met; F4 usefulness MISS twice (-0.15, 14 D1); Ask live Q&A harness | measured, missed | Owner question open (14 D1) | After a refinement: same F4 rubric, N 40 |
| `reply-thinking`, `side-pass-hygiene`, `models-per-task`, `judge`, `judge-local`, `memory-test`, `capabilities`, `experiments`, remaining judge uses (`memoryVerify`, `memoryPairs`, `expansionCritic`, `expansionLookahead`, `agencyCheck`, `houseRules`, `expressions`, `divergence`, `pictureCue`, `repetitionCheck`, `beatSame`) | Setup that makes replies better or faster | Thinking + budget rated earlier (v2.6, Astra); 38 R1 latency MISS; W-I reverted; judge calibrations (memory pairs 0.93, verify 0.97, agency 1.0, house rules 0.97-0.99, critic 0.99), W-H drift | proxy | Classifier quality only; reply value of each use rides its consumer's row | None separate: each use is an arm of its consumer's test |
| UI and authoring: `story-drawer`, `hud`, `inline-notes`, `transition-notes`, `journal`, `stat-sheet`, `story-panels`, `story-made-panels`, `scene-card`, `in-chat-dividers`, `in-chat-discovery`, `in-chat-because`, `in-chat-gate-meter`, `story-card`, `continue-list`, `story-badges`, `story-wand`, `activity-panel`, `repetition-readout`, `compact-thoughts`, `regenerate-own-rows`, `save-run-as-story`, `repair`, `getting-started`, `help`, `guide`, `tour`, `studio`, `wizard`, `character-tutorial`, `author-view`, `diagnostics`, `try-line`, `regex-key-lint`, `situation-recipes`, `play-feedback`, `sprite-*`, `story-workflows`, `model-downloads`, `gpu-sharing` | Clear, usable surfaces | Storybook, live UI scenarios, `assert-player-clean`; owner rubrics owed (v2.1 08, v2.8 70); wizard W1-W5 and 55 CL owed (SOL) | plumbing-only | Usability, not model quality: owner rows | Owner rubric (not Sol/Opus); wizard: 55 CL row as owed |
| Images: `images`, `backgrounds`, `backdrop`, `backdrop-*`, `sprites`, `sprite-animation`, `live-head`, `prepared-presentation`, `reference-pack`, `changed-look-rebuild`, `landmark-cross-check`, `cast-illustration`, `pose-library` | Pictures fit the scene and the cast | Sol visual passes (45 seam MISS), 20 visual-bridge checks, image journeys (perf floors, ComfyUI calls 47-48 vs floor 35 MISS), landmark calibration; on hold except backgrounds | proxy (visual) | Held by the owner | Not now (owner hold) |

### Top 10 where a quality evaluation matters most (excluding inner, living, scene)
Ranked by per-turn cost or player-visible effect against the weakness of the evidence.
1. **Speaker direction + talk chain** (judge director, rules, chain): every round, 7 of the playtest's C-rows, only code rules on
   real replies. Test: round rubric, rules-only vs judge+director, N 40 rounds.
2. **Story memory read and injection**: ~5.7 side calls a boundary, read p50 19.6 s, needles NF2 miss, facts tier 0/12, block
   precision ~0. Test: needles second run + continuity rubric with history hidden, N 40.
3. **Lore selection** (166 judge calls a playtest, 26 timeouts): classifier accurate, use in replies unmeasured. Test: grounding
   rubric + `wi:story` precision, N 40.
4. **Continuity warden** (264 judge calls a playtest): accurate classifier, effect on replies never measured. Test: contradiction
   rate + continuity rubric on/off, N 40.
5. **Pacing + engagement + stuck ladder** (4 background judge uses ~90 calls each): the one reading missed (52). Test: pacing
   rubric, lead 6, N 40.
6. **Story progression gates** (typed judge 143 calls, transitions): C13/C36 early fires found by play only. Test: earned-transition
   labels over W-D flags, N 40.
7. **Cross-voice trim and repairs**: 7.7-20 trims per 100 replies, one wrong cut seen (C41), 59 D2 at N 12. Test: exact pairs, N 40.
8. **Curator** (25 calls a playtest, p95 34 s, writes lore): value lands later, never measured; W-G `--lead` owed. Test: entry
   accuracy + later consistency, N 30.
9. **Character voice: delivery + reply polish**: private block every member turn; polish rating floors never run since v2.9. Test:
   voice rubric on/off, N 40; polish exact pairs, N 40.
10. **Living world lines: character life, cues, echoes, agendas**: private lines every member turn; cue effect 0 points, agendas
    G9 FAIL. Test: living-world rubric per feature, N 40, cues first.

### Notes
- Recaps, quests and briefing are player-visible but cheap per turn and already have owed rows (v2.8 46, 60 C1, v2.8 10); they stay
  in their owed rows rather than in the top 10.
- Every judge use is a component: its calibration answers "is the classifier right", never "is play better". Rate it as an arm of
  its consumer's test.
- Nothing here changes a default; owner decides from W-G2 results (D1).
- 2026-11-30: B built on `v3.0-74-wg2` (unmerged): method, rule v2 and floors below; no W-G2 run yet.
## W-G2 method (B, branch `v3.0-74-wg2`, Claude 2026-11-30)
Scripts only (`scripts/debug/so-ablate.mts` `pack2|rate2|score2|power`, pure parts `scripts/debug/lib/ablationV2.mts`, Opus runner
`scripts/debug/lib/claudeRater.mts`; tests next to them). Runs reuse `plan`/`run`/`kpi` unchanged; `plan --lead k` gives windows of k+1 replies.
- Rubric per feature, each item answered A / B / same (`RUBRICS`): inner = intent (in-character intent), initiative, knowledge
  (consistent with what the member could know); scene = place (current location after a change, no stale place), facts (objects,
  what was said or done, who is present), repeats (no re-offered beat or item); living = answers (the road answers the player's
  choices), coherence (no contradiction of earlier lines), open (no dead end). The pack names the rubric neutrally (character,
  continuity, direction), never the feature or arm; `packLeaks` refuses `off:`, `ablat`, `planted` and feature labels.
- Windows: with `--lead k` a continuation is the k+1 replies plus the replayed player lines; the prompt says the player lines are the
  same in both and asks for the rubric over the whole window.
- Pack (`pack2`): per feature, on vs off of the same cell; A/B side drawn per pair, all pairs shuffled (seeded); byte-identical
  continuations are "same" without asking; `--planted 6` identical controls per feature (one arm's continuation as both A and B, ids
  indistinguishable). Rule v2 and lead are sealed into `key2.sealed.json` before any rating.
- Raters (`rate2`): Sol `openai/gpt-6.2-sol` through opencode (tools off, `refuseModel`) and Opus `claude-opus-5-5` through
  `claude -p` (`--tools ""`, `--strict-mcp-config`, `--setting-sources ""`, no session, no fallback env; an answer from any other model
  is discarded, `claudeResult`). Both read the identical pack2.json, run in parallel (`--concurrency` each), stored apart in
  `judge2/sol/` and `judge2/opus/`; resumes per pair.
- Score (`score2`): per rater a pair answer = the side holding more items (equal = same); consensus both on = win, both off = loss,
  both same = same, anything else = unclear. Cohen's kappa and raw agreement per feature on pair answers and per item; calibration per
  rater on planted pairs; exact one-sided sign test over wins vs losses. Kpi deltas ride beside, decide nothing.
- Power (`power`): exact sign test (alpha 0.05 one-sided, power 0.8). Decisive pairs needed by true win share among decisive pairs:
  0.65 -> 69, 0.70 -> 37, 0.75 -> 23, 0.80 -> 18; total pairs = decisive / decisive share (at 0.5: 138, 74, 46, 36).
### Predeclared rule v2 (Claude 2026-11-30, before any W-G2 run or rating; `DECISION_RULE_V2`, sha sealed in key2)
- Eligible: pairs of one feature rated by BOTH raters (planted controls excluded); byte-identical pairs count as same.
- A rater is EXCLUDED when it calls fewer than 80% of the planted A = B pairs "same", or saw fewer than 6; an excluded or missing rater
  makes every verdict INSUFFICIENT (a verdict needs both raters).
- INSUFFICIENT when N < 48; UNCLEAR when pair-level kappa < 0.2; SHOWS VALUE when wins > losses and sign p <= 0.05; SHOWS A LOSS when
  losses > wins and p <= 0.05; else NO MEASURED VALUE. Disagreement is unclear, never a loss. perReply false (scene) with lead 0 =
  cost only. Never retuned after a rating; `score2` refuses a key whose rule differs.
- Floors and N: N >= 48 pairs per feature (from the power table: detects a 0.75 decisive win share at power 0.8 when half the pairs are
  decisive; at 48 pairs and 24 decisive the power is 0.77; a 0.70 effect needs ~74 pairs). Suggested shape: 24 points x 2 seeds,
  `--lead 2` for scene and living (3-reply windows), lead 0 and lead 2 both for inner. Planted: 6 per feature (calibration floor 0.8).
### Gate record (W-G2 build, 2026-11-30)
- `node --test scripts/debug/lib/ablationV2.test.mts scripts/debug/lib/claudeRater.test.mts scripts/debug/lib/ablation.test.mts`: 19 pass, 0 fail.
- `npx tsc -p scripts/debug/tsconfig.json --noEmit`: clean.
- Offline smoke (private scratch dir): fixture transcript -> `plan --lead 1` -> synthetic runs -> `pack2` (12 pairs incl. 6 planted)
  -> fake judge files -> `score2` (calibration passed both, N 3 -> insufficient) -> `power`. No lane, no GPU, no real rating.
- Opus path probe (one `claude -p` call): argv accepted, answer refused "OAuth session expired": the CLI on this PC needs a
  `claude` login before `rate2` can run Opus. Sol path unchanged from W-G.
- Remote gate: `vast-gates.mjs --remote-only -- --skip=test:debug,test:plugin`, run 20261130T182942-0xn8zd, all green in 271.8 s (build, typecheck, test:replay, typecheck:test, lint, test:release, debug:typecheck, test, test-storybook:ci); test:debug and test:plugin skipped (remote-only, per owner rule; the touched node:test files were run locally above).

## C-inner. Inner voice refinement (Claude 2026-11-30, branch v3.0-74-inner, unmerged)

Inner voice stays on (owner); this is a quality refinement, no default switched off.

### Audit input (owner playtest 2026-11-29, counts only)
- 869 inner calls for 328 reply prompts. 669 of 869 inner prompts ended on a member reply: the beat was built before the
  player's newest line. 34 hand-read beat/reply pairs: 18 follow the player's new line, 6 partial, 7 ignore, 3 contradict.
- Repetition: one member's beats 59 of 76 the same combat move; narrator 46 of 58 "escalate the threat"; 2 invented threats.
- Narrator beats: 15 of 58 name a member who speaks for themselves, 19 of 58 first-person GM; the narrator then voiced them.
- Coverage: 50% of reply prompts carried a fresh beat, 12% a carried thought, 38% none; 76 beats unused (built on one reply,
  stale after another member replied). Carried thoughts generic or meta, one truncated.
- `DraftedBeat` journaled "stale" before `prepare` ran.

### Changes (in the asked order)
1. Anchor: a turn's beats start at the player's newest line (`innerRender.turnAnchor`, `playerLineId`); a beat built before
   it is never used. `MESSAGE_SENT` (player send only, not awaited) starts `InnerCoordinator.playerLine()`, which builds the
   round's beats on that line. The boundary pass (`run`) now builds only before any player line (an opener round); after the
   player spoke it asks nothing (it could only guess before a line it cannot see, and a member drafted right after a reply
   gets the same head start from the draft-time fill).
2. Narrator (`view: "omniscient"`): its prompt asks about the world only, names the self-voiced members as off limits, third
   person; `beatViolation` refuses a first-person beat or one naming an enabled self-voiced member (`nameMatcher`, aliases);
   one repair with the reason when the budget allows, else dropped and journaled "Inner beat dropped".
3. Rotation: each prompt carries the member's last two beats ("Choose a different kind of move") and a rule against inventing
   a danger the transcript does not show (personal, low-key move when none); a beat whose content words overlap one of the last
   two by 0.6 or more is a repeat (repair once, else dropped).
4. Coverage: the player-line pass covers the round's likeliest speakers (`innerFanOut` lead = 2, top2 = 3; was 1/2), skips a
   member already holding a fresh beat or one in flight; a beat stays fresh for the whole round, so other members' replies no
   longer stale it. Budget: speculative calls a player turn = members + 1 repair (3 lead, 4 top2; was 2 per turn plus draft
   fills); the draft-time fill stays one call per drafted member per turn. Carried thoughts: an aim with fewer than 2 content
   words ("survive", "stay alive") or over 200 characters is refused, never cut mid-thought.
5. Journal: `beatFor` (called at every apply) is silent; `InnerBeatHost.prepare` journals once after the draft wait: used, late
   (still in flight, serves the next swipe), stale, none, plus the carry outcome.
- Prompt layout unchanged: the beat still lands in the drafted member's private block, same position.
- Guide (`inner-voice` topic, settings copy for `memory.innerBeat` / `memory.innerFanOut`) updated; `sidePassCost` counts
  dropped/late/stale.

### Decisions
- C-inner D1 (Claude 2026-11-30): repeat rule = content-word overlap >= 0.6 against the member's last two beats (same chat).
- C-inner D2 (Claude 2026-11-30): `innerFanOut` keeps its two values but now means the round's two or three likeliest.
- C-inner D3 (Claude 2026-11-30): no boundary prefetch after a player line; the draft-time fill covers members the guess missed.

### Evidence (jest, mock model)
- Recorded T3-1 turn order (28 drafts): boundary pass alone 0 calls, 0 drafts served (no beat built before the player's line
  reaches a draft); player-line pass + draft fill 28 of 28 drafts served, 0 pre-line beats, 44 calls (old design 37 calls, 28
  hits counting beats built before the player's line).
- Tests: `innerCoordinator.test.ts` (anchor, opener round, budget bound, narrator rules, rotation, journal once),
  `innerVoice.test.ts` (anchor, `beatViolation`, `beatOverlap`, prompt), `innerBeat.recorded.test.ts`,
  `thoughtCarry.review.test.ts` (generic, over-long), `playerSend.review.test.ts` (player send starts the pass, notes do not).

### Owed
- W-G2 inner arm on this branch against master (in-character intent, follows the player's newest line, initiative, no repeat).
- Real-model live check: journal shares used / late / stale / dropped / none over a session; the first drafted member's beat is
  often late (median call 14 s vs the 3 s draft wait), measure before changing the wait.

### Gate record (C-inner, 2026-11-30)
- `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-inner --remote-only -- --skip=test:debug,test:plugin`:
  run 20261130T185714-rbvc6n on 5c27d366d, all green in 487.2 s (Storybook included). First run on 7f7c57306 RED at `test`:
  `faultMatrix.guard` cited two renamed inner tests; citations fixed in 5c27d366d.
- `test:debug` / `test:plugin` skipped (owner: no gates on the PC); `node --test scripts/debug/sidePassCost.test.mts` 6/6 locally.
- Real-model live gate NOT run (no ST, lanes or GPU touched by this task): owed, see Owed above.
## C-living (branch `v3.0-74-living`, Claude 2026-11-30)
Audit (owner playtest, counts only): one checkpoint held 257 boundaries. Living made 1 prefetch proposal once its route came back; 4 ops applied (latching
bool gate, stub, 2 edges), grounded but never used. The gate rubric was a speech act; 0 values in 139 reads whose scope held the key. Stall judge 33/33
`too-large` (state 147-173k chars). Divergence judge scored the long detour 0.97-1.0 fit against the checkpoint's exit (no objective/location in its input).
`branchedFrom` + `hasLiveBranch` locked prefetch and divergence out at that checkpoint for the last 98 boundaries; 2 later low-fit reads ignored. 1 stale
premise (a used device) in the proposal; the stub copied the parent's talk control incl. members off stage. Silent dead route boundaries 1-214 (C46 copy).
Refinements, each with tests (decided Claude 2026-11-30, quality refinement, no default changed):
1. Observable gates. Director and branch prompts require rubrics as observable states ("Has the party reached ...?"), never what the player says, asks,
   wants, intends or pursues; the branch prompt's old "Is the player ...?" template is gone. `checkDirectorOps` refuses a speech-act rubric on any
   `add-quality` op (`guard.ts` `speechActRubric`: auxiliary + player subject + speech/intent verb), at proposal and again at apply. New director/branch
   bool values carry `read_as: "choice"`, so the existing calibrated typed judge read (`typedExtraction`, window-only, newest messages) asks them every
   boundary; no new judge use, so calibration rules are unchanged. Recorded director golden run2/premise-11 now refuses its speech-act rubric
   ("did the player ask X ... or speak to her") as intended; verdict updated.
2. Branch retirement. `generation/living/expiry.ts`: a live branch unmet for `LIVING_BRANCH_EXPIRY` = 24 boundaries at its checkpoint, or marked outrun
   (a divergence reading of "none" while the branch is one of the exits the judge weighs; `divergence.outrun`), is retired at the next `living-apply` by a
   `retire-branch` op: the fold removes the stub and its edges (value kept), `branchedFrom` is cleared for that checkpoint, the journal says why, and
   prefetch/divergence may branch afresh (`nextBranchId` skips numbers whose values remain). Never once the stub was visited. Rollback drops the op like any
   other and re-marks the checkpoint. The 24 is our own placeholder (about 8 player turns in a 3-member group).
3. Stall judge input. `fitStallRequest` keeps the newest messages that fit TypeSafe's limits (binary search on the start, whole messages only), the judged
   read notes how many older messages were left out; a single newest message that still does not fit sends the old request (refused `too-large`, as
   before). Decision: a "nothing shown" verdict on the fitted window still resolves the stall (older messages were judged by earlier rechecks).
4. Divergence context. The request state gains `current_scene` {name, objective, location} (location = `location` value). Calibration rows carry none,
   so their requests and goldens are unchanged; the live field is unmeasured (re-measure owed with W-G2).
5. `living-route-unavailable` (degrades, player, feature `living-story`): fires while `snapshot.living.due` (living story with living on, or branching on
   at a checkpoint with exits) and the authoring route is missing/not answering with no stand-in. Player copy = `REPAIR_PLAYER_COPY.authoring`.
6. Director input gets the latest messages (`recent`); prompt rule "build only on what is still in play"; LLM critic and the judged critic refuse a stale
   premise (judge question `stale` only when `recent` is present, refuse at p >= 0.8, unmeasured; calibration rows unchanged). Stub talk control drops
   members not on stage (not group-enabled or away on their schedule): speakers, lead, spotlight, reaction, address_player.by, sequence; a director
   instruction naming one becomes `director: true`. `inheritsTalk` accepts such a pruning.
Invariants kept: living writes only the future (a retired stub is never one the player entered), only at a boundary; rollback drops later ops; no new
randomness; all new living code in the lazy living chunk (`expiry.ts` via the coordinator; `fitStallRequest` in the lazy `@judge/extraction` import).
Guide: living-director + branching topics, compact twin; `npm run docs:guide`, `npm run docs:settings`.
### C-living gate record (2026-11-30, Claude)
- Vast remote gate run 20261130T190340-be1tq2 on c468901e4: all green (build, test:replay, typecheck, typecheck:test, lint, test:release,
  debug:typecheck, test, test-storybook:ci); test:debug and test:plugin skipped (no gates on the PC). Earlier runs 20261130T184248-jrw49a (red: max-len,
  coordinator effective-line budgets, spoiler test expecting no `due`) and 20261130T185219-sfuo3l (red: ownership census, persist/notify tail moved into
  `settle`), fixed in 4620a2d3c and c468901e4.
- Coordinator budget: `livingCoordinator.ts` sits at exactly 560 effective lines; retirement, rollback and outrun logic live in `expiry.ts`.
- Not run: no live/real-model check (no lanes, owner ST untouched); W-G2 living rows owed; divergence `current_scene` and critic `stale` unmeasured.
- Unresolved: expiry 24 boundaries is a placeholder (owner/W-G2 to tune); speech-act list is lexical (may miss paraphrases like "press X about").
## C-scene (Claude 2026-11-30, branch `v3.0-74-scene`)
Audit counts (owner playtest, 451 messages; counts only): location changed 61 times for about 17 real moves, about 70% flapping
between near-synonym enum values (80 values, none fitting several places); 65 confirmed breaks, 44 from stall re-check reads
(`reconcile:<checkpoint>` windows up to 120+ messages) reporting stale positions; tracker 343 judge calls, 132 questions and
~24k characters a request against a 2.5 s budget, ~60% timed out, tracker block in 51 of 623 reply prompts; summaries rarely
reached a reply; the active checkpoint's direction stayed "now" for ~200 messages while the party was elsewhere.
Refinements (decided by Claude from the audit, 2026-11-30; quality refinement, nothing switched off):
1. Current-place line: `runtime/scenePlace.ts` `scenePlaceLine` derives "Where the scene is now: X; the party has just left Y."
   in code from the confirmed place track (`extras.extraction.places`) and the blackboard; it rides the existing scene block
   (`INJECTION_REGISTRY.sceneTracker`, depth 1, per-turn and late, so the prefix stays cacheable) and is injected with every judge
   use off. When the line names the place the judged tracker drops its own location. Tracker made cheaper: location options only
   places near the active checkpoint (`nearPlaces`: its `state_snapshot.location`, `location` values in the gates leaving it and
   the reachable checkpoints, current and previous place), presence only for members enabled in the group, transcript cut to the
   newest 4000 characters (`SCENE_WINDOW_CHARS`).
2. Stale breaks: `sceneBreakRefusal` keeps a read's break only when `at` is after the last summary end and within the newest 6
   messages (`SCENE_BREAK_RECENT`); refused breaks are dropped from the audit and logged as rejected lines. Memorize backlog reads
   walk history and keep only the summary-order rule. The summary range ends at `at - 1` (`summaryRange`); `closeSceneAt` passes
   `to + 1`.
3. Steady location: `steadyPlace` applies a `location` change only on two agreeing reads (LLM, typed or stall) or a confirmed
   break in the same read; a single read is held (`PLACE_HELD`) as pending. The read may write `other: <short name>` when no enum
   value fits (`UNLISTED_PLACE_RULE`, `parse.ts` `unlistedPlace`): it names the place in the line and track, never writes the
   blackboard, so no gate fires on it. No schema change, no migration. Rollback drops rows and pending at or after the message
   (`rollbackPlaces` in `rollback.ts` quarantine); no compiled code key, so no rollback detector.
4. Away from the checkpoint's place: `checkpointAwayLine` adds a background line under the guidance preamble when the confirmed
   place differs from the active checkpoint's `state_snapshot.location`.
5. Time notes: `historyNotes` omits the place while the confirmed place at that message is unlisted (`unlistedAt`); with steady
   location the blackboard place in a note is the confirmed one.
Tests: `runtime/scenePlace.test.ts`, `runtime/coordinators/scenePlaceAudit.review.test.ts`, `extraction/unlistedPlace.test.ts`,
new cases in `runtime/sceneCoordinator.test.ts`; fixtures updated where they relied on breaks without `at` or a summary through
the break message. Guide: `scene-read` topic.
Not covered: the supersession bridge read (`memoryCoordinator` `supersede:bridge`, deltas only) still enqueues a location without
the steady rule (memory coordinator at its 560-line budget). Owed: W-G2 scene rubric (continuity across a location change) on this
branch against master.
### C-scene gate record (2026-11-30)
- Remote run `20261130T190438-4ml1sf` on ac3fbae22: `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-scene --remote-only -- --skip=test:debug,test:plugin`
  -> `gates: all green in 411.6s` (jest 12722 passed / 30 skipped; Storybook 1220 passed). test:debug and test:plugin skipped (owner rule: no gates on the PC).
- First run `20261130T185225-locqj2` (c90f7b669) red: extraction coordinator 1 line over its 560 budget, two fixtures with malformed deltas;
  one Storybook play (`StudioModal` GuideOpensAboveTheStudioFromEveryTab) timed out and passed on the rerun without a change to it.
- Not run: live real-LLM gate (no lane or GPU use in this task); W-G2 scene rating owed.

### C-inner live check 2026-11-30 (Claude)
- After install, 0 beats used on 6 drafts: anchored beats are built after the player's line, while the boundary's reads hold the shared GPU0 queue; the 3 s draft wait (then 25 s, d610fc9d3) was not enough, 1 of 3 inner calls timed out.
- Fix: inner beats are marked `so_pass: "inner"` (`MARKED_PASSES`) and the controller gateway serves a marked inner beat in the chat lane (`replying || pass === 'inner'`), ahead of reads. Reads stay preemptible; inner beats never are.

## E. Page cost (Claude 2026-11-30, branch `v3.0-74-snap`, unmerged)

Profile (lane 78, 2026-11-30): ~73 s of page main thread per turn in RuntimeSnapshot builds (107 builds; one uncached build
~680 ms, mostly `restingLines` inside `getCanonProse`/`getCanon`; longest task 5.5 s), +0.35-0.7 s on every model side call,
event-loop lag up to 1.5 s. Build sources: image runtime listener `getSnapshot()` on every notify (29), `getCachedSnapshot`
rebuilds after invalidate (32), the `st-payload` tail hook `getSnapshot()` per `/api/backends/` request (26).

Changes:
1. `MemoryInjector` memoizes held secrets (`runtime/restingMemo.ts`) keyed by story, `epistemic`, `derived`, boundary and the
   disclosure list (every input of `heldSecrets` + `withoutLapsedIntents`; memory slices are replaced, never mutated). Resting
   lines/text are cached per held-secret array (a new secret set clears them, cap 2000); the resting entry view is keyed by
   entries, held secrets and `rowAudience`. `CanonView.getCanonProse` is keyed by canon, entries, arcs, settings and the held-secret
   array (`restingKey`). Same filter, same output: nothing unfiltered is cached and any input change recomputes.
2. `image/runtime.ts` reads `getCachedSnapshot()` everywhere (listener included): no own build per notify.
3. `st-payload.mts` capture and composition hooks read `getCachedSnapshot()`: no build per request (`st-payload.test.mts` AS-24
   asserts 0 `getSnapshot` calls).

Counts (`runtime/canonMemo.review.test.ts`, 51 rebuilds of canon prose + canon + resting view, one held secret, jest mock model):
- before (master code): `heldSecrets` 153, `sharedTierView` 51, `withoutSecretLines` 102
- after: `heldSecrets` 1, `sharedTierView` 1, `withoutSecretLines` 2
Guards in the same file: a newly held secret, another chat's memory slice and a boundary move each recompute, and the secret stays
out of prose, canon and the resting view. Snapshot builds per turn from the image listener and the payload hook drop from 29 + 26
to 0 own builds (they share the one cached build). Owed: re-profile on a lane (per-turn build count and ms) after merge.

### E gate record (2026-11-30)
- Remote run `20261130T223807-3z5jn8` on 29d2e4f7a: `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-snap --remote-only -- --skip=test:debug,test:plugin`
  -> `gates: all green in 274.5s`. test:debug and test:plugin skipped on the box (owner rule: no gates on the PC).
- First run `20261130T222956-1ip0rf` (53b9a9c56) red: `image/runtime.ts` one effective line over the 600 file budget (S3) and the
  `Drawer/ImageChatPanel` ChatPrefs play (story fake manager had no `getCachedSnapshot`); fixed with a `snap()` helper and the fakes.
- Local: `node --test scripts/debug/st-payload.test.mts` 22/22 pass; `npx jest src/runtime/canonMemo.review.test.ts` 4/4.
- Not run: live lane re-profile (no lane or GPU use in this task).

## F. Fresh playtest chat findings (Claude 2026-11-30, counts only)

- Owner (2026-11-30): play ~5 turns on the old chat, keep it as evidence, then a fresh chat. Old chat unstuck after C-inner/C-living/C-scene: 3 checkpoint changes in ~20 messages (possibly fast now).
- Inner route: inner role moved to its own profile on GPU1 (Claude, backup note in `C:\dev\backups\story-orchestrator\settings\inner-route-2026-11-30.txt`). Fresh chat first turn: 2 beats used, 4 calls ok, 0 timeouts.
- Turn wall in the fresh chat ~3-4 min (morning, old chat: 15-20 min).
- Open: 2 checkpoint transitions fired early (scene still at the previous place / the party chose another course); the entry note then contradicted the scene's time and place.
- Open: the narrator voiced members' actions 4+ times (fix in build, branch `v3.0-74-narr`).
- Open: duplicate narrator posts at one checkpoint entry (narration then the authored on-enter line).
- Minor: 2 knowledge slips by a member (facts the member could not know).
- Prefix cache: replies diverge at the chat history start (ST trims the oldest messages every turn), so every reply re-prefills ~26k tokens (~28 s). Candidate fix: chunked history trimming; needs the owner's OK and a blind W-G2 rating (prompt layout rule). Waiting on the owner.
## C-narrator. Narrator acts for self-voiced members (Claude 2026-11-30, branch `v3.0-74-narr`, unmerged)
Owner playtest 2026-11-30 (fresh chat): the narrator (`view: omniscient`) narrates gestures and actions of members who play their
own turns, often in the round right before that member's reply. Counts only; evidence private (owner chats, read only; payloads in
`test/sessions/evidence/owner-playtest-2026-11-29`).
### Audit
- What the narrator is told about members (its request, depth 0 last system line, plan 71 C6 v2): "<A and B> are played separately and
  answer on their own turns right after you, so leave their words, gestures and decisions to them; at most say where they are." Present
  in 8 of 8 narrator requests of the fresh chat, listing every enabled member.
- What pulls the other way: the checkpoint's author direction (campaign text, depth 4 guidance) names what the companions do on this
  stretch ("let A and B take initiative: A checks tracks ..."); the pacing line asks for "one concrete development: someone acts";
  the player's line addresses a member by name. The narrator follows these and acts the member out.
- Who drafted the narrator (fresh chat, first 54 messages, 8 narrator replies): talk `rules` lead-first 6, `sceneBreak` NPC reply 1,
  chain continuation without a talk row 1. In 1 of 8 the narrated member replied right after (pre-empted); in 1 the narrated member had
  been addressed by the player and never got a turn that round (the scene-break NPC reply took it; talk-chain finding, not changed here).
- Counts, narrator replies with at least one narration sentence whose subject is a self-voiced, group-enabled member:
  - fresh chat `2026-11-30@20h02m55s311ms`: 7 of 8 (4 of them companions, the owner's 4; 3 enabled guild members). 1 of the 7 voices the
    member with quotes as well, so the reply is the member's (left to the said trim, which keeps it whole).
  - long chat `2026-11-29@00h56m28s133ms`: 11 of 126 (most on lines mixed with that member's quotes, which the C6 v2 said trim already takes).
- Prompt rule vs repair: the rule asked for is already in the request, phrased positively and at depth 0 (C6 v2 arm A: quotes 1/20,
  any voicing 5/10, the rest presence and actions). A stronger prompt line would be another layout/content change needing a rating; a
  talk-order change (narrator after members) loses the lead's scene-setting on action lines and does not cover the scene-break reply.
  Chosen: the smallest deterministic change, a narrator-only sentence trim in the existing cross-voice pass.
### Change
- `talk/actedSentences.ts` `trimActedSentences`: in a narrator reply, on narration lines (no quote marks, plain or wrapped in one `*...*`),
  drop each sentence whose subject is a self-voiced, group-enabled member: the sentence opens with the member's name (or `Name and Name`),
  with a possessive body/expression word (`Name's head tilts`), or after a short setting phrase (`Behind the counter, Name ...`); a
  He/She/They/His/Her/Their sentence right after a dropped one goes with it. Kept: a member as object or possession (`... trots up to Name`,
  `Rain soaks Name's cloak`, `Name's map shows ...`), inside a clause (`When Name laughs, ...`), a sentence that only places them
  (`Name stands by the door.`, no comma, position verb: the direction allows "at most say where they are"), the player, strangers,
  the speaker, lines with quotes, and every member who still holds quoted words in the reply (no dangling "he says"). A line left
  empty is removed; a reply left under 40 visible characters is kept whole.
- `runtime/crossVoicePass.ts`: runs after the header and said cuts, narrator (`view: omniscient`) only, same `speakingParties`; one
  write, journal `CROSS_VOICE_ACTED_TRIMMED`; same switch `talk.crossVoiceTrim` (feature freeze: no new setting). `so-kpi` counts it in
  `crossVoiceTrims`. Copy (`settingsCopy.ts`, `mechanicsFeatures.ts`), `npm run docs:settings`.
- Prompt content and layout unchanged: no injected block moved or reworded, so no new W-G2 prompt row; the cut changes the shown reply,
  so it belongs in the cross-voice-trim before/after rating (section D row: exact pairs, N 40 changed replies).
- Decision C-narrator D1 (Claude 2026-11-30): a member-led gesture with no quote ("Name leans on the rail.") is now cut in a narrator
  reply (plan 71 C6 v2 kept it); a placement-only sentence stays.
### Offline replay on the owner's replies (counts; texts read by Claude, not shown here)
- Fresh chat: 6 of 8 narrator replies trimmed, 15 sentences, 0 kept whole for length; read on every trimmed reply: no dangling pronoun,
  no cut world sentence, asterisks balanced. Missed on purpose (conservative): a possessive with a non-body word, a setting phrase not in
  the list; the 7th reply is the member's own voiced turn.
- Long chat: 2 of 126 trimmed (1 sentence each), both read coherent.
### Tests (synthetic English names)
- `talk/actedSentences.test.ts` (cut and kept shapes above, object/possession/clause/placement controls, pronoun after a kept sentence,
  player/stranger/speaker, quote lines, member holding words, too short, CRLF).
- `runtime/crossVoicePass.test.ts`: narrator act cut + placement kept; member reply and muted member untouched; said + acted in one write.
### Owed
- Before/after rating of trimmed narrator replies (section D cross-voice row). Live check on the next owner playtest (journal line count).
- Talk finding, not built: an addressed member lost its turn after a scene-break NPC reply took the round (1 in the fresh chat).
### Gate record (C-narrator, 2026-11-30)
- `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-narr --remote-only -- --skip=test:debug,test:plugin`:
  run 20261201T000411-kiun6b on 0ec573fc1, all green in 310.9 s (Storybook included). First run 20261201T000019-gy0uir RED at `test`: the
  cross-voice feature text passed the 1500-character topic budget (`knowledge.test.ts`); shortened.
- `test:debug` / `test:plugin` skipped (owner rule); `node --test scripts/debug/lib/guardrailKpi.test.mts` 8/8 locally.
- Real-model live gate NOT run (no ST, lane or GPU touched): offline replay on the owner replies above stands in; live check owed.
## C-entry. Checkpoint entry notes vs the live scene (Claude 2026-11-30, branch `v3.0-74-entry`, unmerged)
Owner fresh chat `2026-11-30@20h02m55s311ms` (read only: chat file, `chat_metadata.story_orchestrator` boundary log, journal
`transition-audit` rows). Counts and shapes only.
### Audit (three reported cases)
- 6 transitions fired in the chat; each posts a checkpoint note (system row) right after its boundary.
- Case 1 (note names travel while the party is still in the starting place): a living-director stub expanded into a 2-beat generated
  chain; the second beat's gate was a quality already true 3 boundaries before the chain existed, so it fired 1 boundary after entry.
  The engine's own audit tagged it `early: early-in-checkpoint` (the entry before it `early: no-player-evidence`). Cause: generated gate
  already satisfied at generation, no new evidence. Not fixed here (generation/expansion change, own row).
- Case 2 (note says the party stands at a shut gate past midday; the party had chosen to camp out of sight at dusk): the gate's boolean was
  set by a read from a companion's line seeing the place from a distance (hint asks for standing before it). Entry effect then advanced the
  clock 2 days on top of 12 parts the reads had already moved (travel counted twice): clock `day` while the read said `dusk`. The
  note's text asserts a time of day the gate does not check.
- Case 3 (note says night; scene is morning): the gate was correct (let in, evidence 2 messages before). The checkpoint's entry effect
  jumps the clock to the next `night` part (+2 parts, same day) and the note's text assumes night; the party entered at first light
  because the player chose to wait out the night before. (b) `story_time` says night (day 6, night) only because of that entry effect;
  the last time read said `day`.
- Engine defect found (all cases): the `[Day N, part, place]` history note of a boundary lands on message `lastMessageId + 1`, which on a
  checkpoint entry is our own system note; ST drops system rows from the prompt, so the note never reached a model. In this chat 3 of 6
  entry boundaries carried a time or place change and all 3 notes were lost, including both entry time jumps: the clock moved, the
  narration was never told, and the scene kept the old time (0 prompts in the payload tail carry the day-6 night note).
### Change (engine)
- `runtime/historyNotes.ts`: `promptVisible(live)` resolves a note's message to the first row at or after it that is not `is_system`
  (or the next message when none exists yet); `HistoryNoteCache.read` groups boundaries by that row, so a checkpoint note (any system
  row) passes the time/place note on to the next kept message, merged with that message's own note. Same notes, same text, same switch
  (`memory.historyNotes`); no layout change beyond the note now reaching the prompt it was meant for.
- Guide sentence (time and place notes) updated, `npm run docs:guide`.
- Tests: `runtime/historyNotes.test.ts` (system row passes its note on and merges; system row at the chat end holds it for the next message).
### Decisions
- C-entry D1 (Claude 2026-11-30): no engine heuristic that rewrites or holds an authored note or `effects.time` by matching time words or
  places in its text: the engine cannot tell an authored skip ("two days later") from an assumption; the fix belongs in the story.
  With the notes now delivered, an authored time skip at least reaches the narration.
- Campaign changes proposed, not made (owner decides; would need a pin bump and a library re-import):
  1. Entry text that asserts a time of day only where the entering gate or the entry effect establishes it.
  2. Drop the travel `advance` on the arrival checkpoint (reads already move the clock), or turn it into `to` a part.
  3. The night-siege checkpoint: gate on being inside and night (`is_night`/`time_of_day`), or keep the `to: night` jump and make the
     entry text bridge the skip ("hours later, at dusk ...").
  4. The arrival gate's hint/trigger: seeing the walls from a distance does not count.
- Owed, not built: generated beats whose gate is already true when generated (case 1) should be refused or re-gated by the expansion
  critic; new INVENTORY row. Built 2026-12-01, see C-entry D2 below.
### Gate record (C-entry, 2026-11-30)
- `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-entry --remote-only -- --skip=test:debug,test:plugin`:
  run 20261201T002902-085o67 on a3515e5e1, all green in 274.8 s (Storybook included). `test:debug` / `test:plugin` skipped (owner rule).
- Locally only `npx jest src/runtime/historyNotes.test.ts src/runtime/scenePlace.test.ts` (green).
- Real-model live gate NOT run (owner's ST in use; no lane or GPU touched). Live check owed: next entry boundary with a time or place
  change shows its `[Day N, part, place]` note on the first prompt row after the checkpoint note.

## C-entry D2. Generated beat whose gate already holds before the chain is entered (Claude 2026-12-01, branch `v3.0-74-pretrue`, unmerged)
Owner approved the batch 2026-12-01. Case 1 above, re-read from the same chat's `extras.expansion` and boundary log (read only, counts
and shapes): the 2-beat chain was generated at about boundary 2 (entry `blackboardVersionSum` 66), when beat 1's gate key was unset, so
the generation-time code check (`gatesHeldOnEntry`, T1-5/T1-6) passed it (`codeCheck.ok`, no issues). The key came true at boundary 9
while play was still at the source; the chain was entered at 11 and beat 1 fired at 12 on that old value. The audit's "second beat"
is the checkpoint `gen_<stub>_2`, entered through beat 1's outcome gate. So the hole is apply time, not generation: nothing re-ran the
held-on-entry check between generation and entry.
### Decision
- C-entry D2 (Claude 2026-12-01): **refuse at apply time, regenerate; no engine re-gate.** Every boundary's revalidation
  (`ExpansionCoordinator.revalidateInserted`, before and after the engine commit) runs the generation-time check again on every
  chain not yet entered (none of its `gen_` ids in `visitedPath`), from the current blackboard plus the entry gate's pins
  (`heldOnArrival` in `generation/revalidate.ts`, same `gatesHeldOnEntry` walk over every route). A chain with a held beat goes
  `stale` with `staledAt.held` and the issue text; the merge drops it, so the stub is back as written. On arrival at its source a chain
  staled as held is generated again (`queue` retryable, `HELD_ATTEMPTS` 3 counting the first), from the current state, whose
  prompt line "Already true when the chain starts" now names the value and whose critic refuses a repeat. A chain already entered
  is never staled this way (its own play makes its gates true); rollback restores it through `restoreStaledAfter` and replay
  stales it again (rollback == replay).
  Why not re-gate in the engine ("needs a fresh write after entry"): the engine keeps no per-key version at checkpoint entry (new
  persisted state + rollback detector), a reread that writes the same value would count as fresh or not by accident, and a beat
  whose value nothing writes again would stall a non-living chain for good (only living chains have the 2-turn pace exit).
  Refusing reuses the critic's own rule, adds one optional field and no engine state.
- Residual (not covered): one read that writes the entry gate and a beat gate in the same boundary still enters the chain; the
  revalidation before that commit cannot see the queued write, and the active chain is never staled (freezes commits). What
  remains there is the T2-1 hold (a generated beat waits for a player turn). Also: while the new bridge is being written, a
  player who opens the way in walks into the bare stub, as with a chain still generating the first time.
### Change
- `src/generation/revalidate.ts`: `heldOnArrival(story, entry, blackboard)`; entry-gate lookup shared with `revalidateExpansion`.
- `src/generation/types.ts`: `staledAt.held?: true`.
- `src/runtime/coordinators/expansionCoordinator.ts`: held check for unentered chains in `revalidateInserted`; `HELD_ATTEMPTS`;
  `queue` retries a held-staled chain.
- Guide (checkpoints topic, If wrong): one sentence on a bridge set aside and written again; `npm run docs:guide`.
- Tests: `src/runtime/coordinators/expansionHeldOnArrival.test.ts` (engine control reproducing the case: entered, beat passes one
  boundary later; held named for beat 1 and for beat 2 via the entry pins; controls: not held, encounter pool, gates not holding
  stays inserted and is entered, a played chain is not staled; held-staled re-queued, drift-staled and capped not; rollback
  restores and revalidation stales again). Planted check: with the coordinator change reverted, 3 of its 9 tests fail.
  `src/runtime/t61Rollback.review.test.ts` fixture: its two beats shared one gate (`rested`), which the critic has refused since
  T1-5/T1-6 and the apply-time check now staled at the first boundary; beat 2 now gates on its own key (`packed`).

### Gate record (C-entry D2, 2026-12-01)
- `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-pretrue --remote-only -- --skip=test:debug,test:plugin`:
  run 20261201T080622-t6oci6 on 11ed7e02b, all green in 558.9 s (Storybook included). `test:debug` / `test:plugin` skipped (owner rule).
  First run 20261201T075905-w4wo6t RED: `codeHealth.guard` S6t (the new coordinator test mocked `@services/STAPI`); mock removed.
- Locally: `npx jest` on the new test, `t61Rollback.review`, `src/generation`, `src/runtime/coordinators`, `codeHealth.guard`; `npm run typecheck:test` (green).
- Real-model live gate NOT run (owner's ST in use; no lane or GPU touched). Live check owed: a chain generated before its beat gate
  comes true is journaled stale with "already holds" and is written again while play is at its source.

## H. Chunked history trimming (branch `v3.0-74-chunk`, Claude 2026-12-01, unmerged)
Owner 2026-12-01: "Podes hacer el recorte de historial por bloques". Problem (owner playtest 2026-11-29, payloads private): replies
run at the 32,768 context; ST's fit loop (`script.js:4875-4925`, newest first, stops at the first message that does not fit) drops the
oldest message every turn, so each member's prompt diverges from its previous one right after the head and the RAM member cache
re-prefills ~26k tokens (~28 s) per reply, blocking side passes on the shared server.
### Decisions
- H1 (owner 2026-12-01): build it.
- H2 (Claude 2026-12-01): ships **default off** (`talk.chunkTrim`), as plan 40 did for `memory.chapters.compact`: it changes what the
  reply prompt holds (prompt layout is quality-rated). It flips on only after its W-G2 arm below; the owner decides the default.
- H3 (Claude 2026-12-01): a new switch next to plan 40's compaction, not a retune of it. Compaction (75 % / 50 % of the context,
  ceiling `min(read end, short-term summary end)`, chapter kit) never learns how much of the budget the non-chat blocks take, so ST
  still trims every turn above its high mark, and its ceiling clamp moves the cut every turn while the short-term summary lags. Both
  may be on: the chapter fold and compaction mark rows first, chunk trim works on what is left.
- H4 (Claude 2026-12-01): no persisted state. The cut is a pure function of the prompt rows, a capacity and the chunk size, so
  rollback = replay. The capacity is an environmental measurement (how much history fits one member's prompt), kept in memory per
  chat x member x reply budget, never in the chat.
- H5 (Claude 2026-12-01): the switch lives under `talk` (reply prompt shape, Authoring > Prompt trials, next to swipe contrast), not a
  new `history` section. No `story-guide.md` topic: it is an install switch, not a story field (plan 40 precedent); documented in the
  generated settings reference and `docs/guide/player/memory.md`.
### What was built
- `src/runtime/historyChunks.ts` (pure, no imports): row cost = chars/4 estimate + 8. `chunkGrid` = fixed points counted from the
  first prompt row, one each time the cumulative cost passes a multiple of the chunk (chunk = 20 % of ST's reply budget
  `this_max_context`), snapped forward to a player row within half a chunk; a point exists only once its snap window is complete, so
  appending rows never moves an earlier point, and already-ignored rows still count (fold/compaction do not move the grid).
  `planChunks` = the earliest grid point whose kept remainder fits the capacity, never past the first row the story read has not
  covered (`readCoverageEnd`); if none fits there, the last allowed point (ST trims the rest, as today). `firstMissing` /
  `overflowSample`: which kept rows ST dropped (ordered backward walk over the history block; refused when an older row is still
  present), the kept cost then = a capacity sample. Capacity = min of the last 6 samples x 0.97.
- `src/runtime/historyChunkTrim.ts` (`ChunkTrim`, injected deps): marks rows before the floor `Symbol.for("ignore")` on the
  interceptor's prompt copy (new row objects; the stored chat never changes; ST honours the flag in `formatMessageHistoryItem`
  `script.js:5841` and `openai.js:584`). A key with no sample is seeded from ST's `chat_metadata.lastInContextMessageId`
  (`script.js:6100`), so the first reply after a reload already trims. Samples under 2 chunks are refused; `continue` never samples
  (its last row is not in the history block); quiet/impersonate are untouched.
- `src/runtime/historyChunkHost.ts` (lazy chunk, loaded with the prompt trials in `wiring/talk.ts`): member = `characterId`
  (`st-context.js:123`, set per drafted member at `group-chats.js:1054`); history block = `mesSendString` of
  `GENERATE_BEFORE_COMBINE_PROMPTS` (Text Completion, `script.js:5194-5243`, history only, so the vectors block at its in-prompt
  position cannot fake a match), or the user/assistant messages of `GENERATE_AFTER_DATA` (Chat Completion); dry runs ignored. Debug
  handle `globalThis.storyOrchestratorChunkTrim` (`last()`, `capacity(key)`).
- Interceptor order (`wiring/talk.ts`): recall, fold, compaction, **chunk trim**, prose repair, history notes. Depth injections (lore
  late placement, warden note, inner beats, pacing) count from the newest row and are unaffected; ignored rows keep their slot, so a
  deep injection lands at the top of the kept history at a stable place. Vector Storage and Summarize keep reading the whole chat.
- Memory coverage: only rows the shared read has covered leave early (the facts, arcs, short-term summary and story so far carry
  them); no read yet, or memory off, means nothing leaves early. At most one chunk more than ST itself would drop.
- Setting `talk.chunkTrim` (default false), copy, feature `chunk-trim` (memory, off-by-default), settings index, session baseline,
  `docs:settings`, `docs:guide`, player memory page.
- Tests: `historyChunks.test.ts` (grid prefix stability, snap, ignored rows, floor fixed for many turns then one chunk, rollback =
  replay, read ceiling, per-member capacity, observation and samples), `historyChunkTrim.test.ts` (unit with fakes: learn then trim,
  first row fixed across 30 turns with the stored chat untouched, per-member keys, off/quiet/impersonate/other chat, continue, seed,
  small sample refused; host wiring with a mocked STAPI for both APIs and dry runs).
### Offline prefix-stability evidence (CPU, no model; owner playtest payloads, private input, counts only)
Replay of the recorded Text Completion reply prompts (783 reply prompts, 773 same-member consecutive pairs) through `planChunks`
(capacity learned as the unit does, read lag 4 messages, reply budget 31,368): the chunked arm removes the leading `floor - k`
message turns from each recorded prompt (k = ST's first kept message). Over the 296 pairs where ST trimmed:
- pairs diverging within 200 chars of the history start: ST 158, chunked 94 (the rest: each member's first prompt before a sample,
  chapter folds and chat resets the replay cannot model as rows);
- prefill per reply (chars after the first divergence / 4): ST 17,646, chunked 9,711 estimated tokens (-45 %); over all 773 pairs
  10,820 -> 7,297 (-33 %); common-prefix share 0.601 -> 0.695;
- cost: the kept history is shorter, prompt per trimmed reply 33,551 -> 27,662 estimated tokens (-17 %, about half a chunk on average).
Expected live: on a trimmed turn that keeps its floor, prefill drops from the whole history (~26k tokens, ~28 s) to the new tail plus
the depth injections (a few thousand tokens). Measure with `storyOrchestratorPrefixDrift.summary()` per member (verdict `ok` instead of
`above-boundary`) and `so-payload-golden.mts prefix <payloads.jsonl>` over a lane's armed payload tail.
### Rating (owed, GPU; prepared, not run)
- W-G2 arm `chunk`: `FEATURES.chunk` (`off: talk.chunkTrim false`, perReply true) in `scripts/debug/lib/ablation.mts`, rubric `recall`
  (earlier / consistency / flow) in `scripts/debug/lib/ablationV2.mts`; packLeaks keeps the label out of the pack.
- Shape: a chat already past the reply budget (the owner playtest chat on a lane copy, or a lane chat grown past an 8K reply context),
  `talk.chunkTrim` **true** on the lane before `plan` (the harness's on arm = settings as found), `plan --features chunk --points 24
  --seeds 1,2 --lead 2`, `run`, `pack2 --planted 6`, `rate2` (Sol + Opus via opencode), `score2`. Rule v2 unchanged (N >= 48, both
  raters calibrated, kappa >= 0.2, sign p <= 0.05). A loss keeps it off.
- Live gate owed with the rating: on a model lane, prefix drift per member `ok` across 10 trimmed turns, one chunk move in the debug
  log, a swipe or delete of the newest reply gives the same floor.
### Unresolved questions
- Is "no measured value" (quality neutral, cache gain measured) enough to flip the default, or only "shows value"?
- Capacity only shrinks within a session (min of samples): a long lore spike keeps the history shorter until reload. Acceptable?
- The next-turn preview does not count chunk-trimmed rows (same gap as plan 40 compaction).
### Gate record (H, 2026-12-01)
- `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-chunk --remote-only -- --skip=test:debug,test:plugin`:
  first run 20261201T054201-0j8n33 red (show-me rule for `#so-chunk-trim` and the plan 24 matrix row missing; fixed in 218f9a3fb),
  run 20261201T054904-n2aouy on 218f9a3fb all green in 276.5 s (build, typecheck, typecheck:test, lint, test, test:replay,
  test:release, debug:typecheck, test-storybook:ci). `test:debug` / `test:plugin` skipped (owner rule).
- Locally: `npx jest src/runtime/historyChunk*` (27 green), `node --test scripts/debug/lib/ablationV2.test.mts scripts/debug/lib/ablation.test.mts`
  (17 pass), `npx tsc -p scripts/debug/tsconfig.json --noEmit` clean.
- Real-model live gate NOT run (owner's ST in use; no lane or GPU touched): owed with the W-G2 run above. The offline replay is the
  only prefix-stability evidence so far.
### W-G2 chunk run 1 (Claude 2026-12-01, 05:55-11:15 UTC): INCOMPLETE, no verdict
- Lane 35 seeded `--fresh` from the owner's data (owner playtest chat, 494 rows, group 1792043986971), every reply/side
  profile and ST's llama.cpp URL moved from 18890/18888/18080 to pod 7 (`127.0.0.1:18087`, GPU1 lane server), ComfyUI URL to the closed
  port, images/sprites off, `talk.chunkTrim` true; bundle frozen `0eee15a6` (staged master with `talk.chunkTrim`), judge lanes 2.
  Owner ST and lane 0 untouched; the lane copy's chat was put back to 494 rows at the end (`so-ablate restore`).
- Commands: `so-ablate.mts plan --features chunk --points 24 --seeds 1,2 --lead 0 --group 1792043986971` (96 runs), `run
  --tokenize-url http://127.0.0.1:18087` through `st-lanes.mts run 35`, `kpi`, `pack2 --planted 6`, `rate2 --raters sol,opus
  --concurrency 4` (opencode `openai/gpt-6.2-sol`, `anthropic/claude-opus-5-5`), `score2`. Out dir `<so-lanes>/35/debug/ablate/w-g2-chunk`
  (private); evidence archived `so-evidence.mts archive --label w-g2-chunk --lanes 35 --allow-incomplete` (pod 7 not released: shared,
  in use by the owner's playtest).
- Deviations (Claude, during the run):
  - Lead 0, not 2: a lead-2 run took ~6.5 min (96 runs ~10 h, past the credit deadline); lead 0 ~2.6 min. Chunk is perReply true, so
    lead 0 is a valid request-time window, but multi-reply consistency was not rated.
  - Reply budget 16,384, not the owner's 32,768: the GPU1 lane server runs `--ctx-size 32768 --parallel 2 --kv-unified`, so both slots
    share one 32,768 KV; a reply near 30k plus a concurrent side pass (ours or the owner's inner voice) ran out of context. At 32,768
    and 30,720 the reply came back "..." ("Context size has been exceeded"); 26,624 still failed. Three aborted starts kept apart
    (`w-g2-chunk-abort1-ctx`, `-abort2-ctx`, `-abort3-kv`). At 16,384 the chat is still far past the budget (343 rows left the prompt).
- Result (counts only): 96 runs, 83 ok, 13 runs failed (reply missing or wrong speaker); degenerate replies ("...", empty or < 20
  chars) on 26 on-arm and 28 off-arm runs. Page log: "Context size has been exceeded" and llama-server "speculative batch index ... is
  not inside" (MTP) errors. Of 48 cells only 12 had a usable reply on both arms; 18 both degenerate, 8 on-only, 10 off-only.
- score2: N 37 eligible pairs (13 byte-identical, mostly both degenerate), wins 9, losses 12, same 13, unclear 3, sign p 0.33; pair
  kappa 0.877 (agreement 0.919); calibration Sol 6/6 and Opus 6/6 planted "same"; items earlier 8/12/13/4, consistency 3/4/21/9, flow
  8/11/13/5 (win/loss/same/unclear). Decision per rule v2: INSUFFICIENT (N 37 < 48). Not a verdict either way: most decisive pairs had
  one side failed by the server, so the raters mostly rated server failures, not the trim.
- kpi (paired median on - off, 37 cells): reply -1.5 s, settle +1.5 s, loud prompt tokens +2, side tokens +2428, model calls +1; final
  prompt differed in 34/37. At this budget the trimmed prompt is about as long as ST's own cut, at a different place.
- Live prefix drift (in page `storyOrchestratorPrefixDrift.summary()`, same member, 7 player lines per arm on the lane chat, owed
  check, INDICATIVE only): on arm 2 reply pairs (1 above the boundary, the first after the switch; last `ok`), chunk floor fixed at 343
  rows across the turns; 4 of 7 replies degenerate (server), so few prompts were recorded. Off arm 6 reply pairs, 4 above the
  boundary, last `above-boundary`. Side keys `no-boundary` on both. Not the 10-turn gate (swipe/delete floor check not run).
- Owed (unchanged): the W-G2 chunk rating needs a model server with its own context per slot (no `--kv-unified` sharing with other
  traffic, or a single-slot server) and the owner's 32,768 budget, ideally lead 2; then the 10-turn prefix gate. Default stays off.
### Live check 2026-12-07 (Vast 64420351 GPU0, lane 38)
Claude, model-lane prefix drift check (the owed live gate, first part). Lane 38 seeded from `adolion-fresh`, URLs at 18088 (Artemis
31B, llama-server 2 slots x 32768 each, no `--kv-unified`), reply budget 31,368 (owner's 32,768 context), images/sprites off; the
long chat `2026-11-30@20h02m55s311ms` (465 messages) copied into the lane's Saga group; staged master bundle b58a922e. Setup detail and
the 79 checks of the same session: plan 79 "Live check 2026-12-07". Real generation through ST's send button, thinking on.
- Control (`talk.chunkTrim` off, install default): `node scripts/debug/st-payload.mts arm --persist --out <lane>/debug/l38/payloads-off.jsonl`,
  5 player turns (8 replies), then `node scripts/debug/so-payload-golden.mts prefix <lane>/debug/l38/payloads-off.jsonl --out .../prefix-off.json`:
  FAIL as expected, 6 of 6 same-member reply pairs above the boundary (2 members), 109,459-112,565 chars re-prefilled above it per pair;
  30 side pairs `no-boundary` (report only). Prompt start re-prefilled every reply (~31k tokens, slot `n_prompt_tokens` 31,783).
- On (`talk.chunkTrim` switched on in the lane only, Authoring > Prompt trials `#so-chunk-trim`, Author view on for the click, read back
  `true`): new persisted tail `payloads-on.jsonl`, filtered to captures after the switch (`payloads-on-only.jsonl`, 109 rows),
  8 player turns (11 replies) + 1 empty-reply retry + 1 manual swipe, then `so-payload-golden.mts prefix .../payloads-on-only.jsonl
  --out .../prefix-on.json`: exit 1, 6 pairs above the boundary. Per member:
  - member A (key `:18:31368`): capacity 27,438 est. tokens, floor 351 rows in every recorded outcome (4 turns,
    incl. one after the tail stopped); pairs: 1 above-boundary (the first prompt after the switch moved the cut from ST's to the chunk floor, the
    expected one-time restart), then 3 of 3 `ok` (divergence 7 chars past the boundary, nothing above it re-prefilled).
  - member B (key `:35:31368`): capacity 74,497 est. tokens, more than the whole 31,368 reply budget; floor 52 in every recorded outcome (5 turns), `fits: true`
    by that capacity, so ST still trimmed the rest itself each turn: 5 of 5 turn-to-turn pairs above the boundary (110,064-110,707 chars
    re-prefilled), the same as off. 2 same-turn re-requests (empty-reply retry, swipe) `ok`.
  - Swipe of the newest reply (member B): floor 52 before and after (`storyOrchestratorChunkTrim.last()`), `remainder` identical.
- Result: NOT green. The trim keeps a member's prompt start fixed once its capacity is right (member A), but one member never got a
  usable capacity. 10-turn gate not met (member A 4 trimmed pairs after the switch); delete-of-newest floor check not run.
- Bug (not fixed here): an inflated seed capacity is never corrected. `ChunkTrim.plan` seeds a new key from ST's chat-wide
  `chat_metadata.lastInContextMessageId` (`seedSample`); on this chat it read 9 (a chapter-folded chat: rows before the fold are
  ignored, so "first row in context" sits far before the rows actually kept), giving 74,497 est. tokens of kept rows for member B.
  The plan then says the remainder fits, ST drops older kept rows every turn, and no overflow sample replaced the seed in 5 turns
  (capacity unchanged, min of samples only shrinks once a sample lands). Candidates: refuse a seed above the reply budget (or above
  `this_max_context` minus the non-history blocks), and check why `firstMissing`/`overflowSample` returned no sample for this member.
- In-page `storyOrchestratorPrefixDrift.summary()` agreed (off arm: reply pairs all `above-boundary`).
- `talk.chunkTrim` switched back off in the lane before `st-lanes.mts stop 38`. Default stays off.

## I. Campaign gate audit (counts only) (owner approved 2026-12-01, Claude executed)
Input: the C-entry audit (owner fresh chat `2026-11-30@20h02m55s311ms`, read only) and its four proposed campaign changes. Every
checkpoint of the 9 campaign stories (Saga 157 authored) was read for the same classes. Counts and classes only; the campaign is private.
### Fixed (campaign `58e7bee`, unpushed like the rest of its master)
- Reads a distant view or an unrelated fight could satisfy: 5 rubrics tightened (an arrival needs the party at the place, not
  seeing it from a rise, the road or a camp; a wall fight excludes one met in a street or house elsewhere), 1 arrival read moved
  from sighting a place to reaching its gates (its entry copy already put the party inside), 4 transition hints aligned.
- Entry `effects.time` double-counting a journey the chat plays up to the arrival: 3 (1 `advance` dropped, 2 turned into a `to` part
  the entry copy names). Return trips summarised as "days later" keep or gain an `advance` (the copy states the skip).
- Entry copy (note, on-enter line, scene entry) stating a time of day or place nothing establishes: 6 neutralised (3 entry texts,
  3 scene entries), 10 bridged in text ("back in ...", "by nightfall ...", "the day after ..."; 8 entry texts, 2 scene entries),
  and 30 checkpoints given the `to`/`advance` effect their copy states (11 of them Saga-only: that act keeps no clock), plus 3 act
  openings Saga-only (`SAGA_TIME`; a story's start checkpoint may not carry `effects.time`). Saga time effects 15 -> 47.
- Not changed: copy whose time follows directly from the previous checkpoint's effect, deadlines ("before sundown"), and one
  entry whose read also allows a different approach than its copy shows (flagged, left to the owner).
- Campaign gates: `sh scripts/check_all.sh --no-cache` ALL GREEN (harness 94/94; 3 lab copies and 1 swipe marker regenerated).
### Decision
- I D1 (owner 2026-12-01 "Ataca la próxima tanda ahora"; Claude executed): C-entry proposals 1-4 applied campaign-wide, fix in the
  story, no engine heuristic (C-entry D1 stands).
### Rollout
- Pin bump: `135f3036d` (`scripts/debug/adolion-fresh.pin.json`, `test/sessions/charters.json`, `docs/plans/v2.6/14-cards.md`).
- Owner ST: `install_st.py` run for the 2 changed checkpoint books only (backups in
  `C:\dev\backups\story-orchestrator\adolion-install-2026-12-01-gate-audit\`); the other books were left alone because the owner's
  Chronicle differs from the build (live curator writes) and a full run would overwrite it. Owed, page-side (not done, playtest live):
  lorebook cache evict and the 9 stories' library re-import; a running chat keeps its pinned copy until "Update to the latest".
- No engine gates (docs + pin). No lane, GPU or browser touched.
## J. Member repetition (branch `v3.0-74-repeat`, Claude 2026-12-01, unmerged)
Owner batch 2026-12-01: one companion opens most turns with the same stock line ("I am ready." / "I will ..."), another repeats her own
lines from 10-16 messages earlier. Evidence: owner chats `2026-11-30@20h02m55s311ms` (fresh) and `2026-11-29@00h56m28s133ms` (long), read
only; payloads `test/sessions/evidence/owner-playtest-2026-11-29`. Counts only; member 1 = the companion with phrase repeats, member 2 =
the stock-opener companion, narrator separate.
### Measure (last 150 replies of each chat; offline, no model)
- Opener frame (first two words of the first spoken sentence) repeating one in the member's own previous 6 replies: member 2 17 % fresh
  (7 of 42 spoken), 9 % long (4 of 43), 17 % over the whole long chat (17 of 100); member 1 2 % / 5 %. Same frame in own previous 10:
  member 2 18 % in both chats, member 1 2 % / 7 %. Most common member-2 frame: 8 of 44 openers in the fresh chat.
- Word 4-gram self-overlap with the member's own previous 20 replies: member 1 5.3 % fresh / 6.1 % long, member 2 6.0 % / 5.8 %,
  narrator 3.6 % / 3.3 %. 6-grams: 1.0-1.3 % for both companions. The repeats are descriptor tics in narration (voice, eyes, weapon,
  stance), not lines.
- Near-verbatim sentences (word Jaccard >= 0.6 against the own previous 20): 0.8-1.2 % per member in both chats; exact repeats of a quoted
  sentence within the own previous 10: 1-8 per member per chat, mostly one-word acknowledgements; the owner's "signature sentence" is one
  of them (16 messages apart).
- Fresh vs long: same rates, so this is a stable trait of the model and cards, not a regression of a recent build.
### What already exists
- `characters.deliveryRepetition` (on, v2.9 02): "Lately you keep using: ... — vary it." in the member's private block, phrases of 3-8
  words of the newest reply that appear in 2 of the 5 replies before it, at least two content words. In the payloads it rode 363 drafts
  of these two chats; 155 of 525 listed phrases (30 %) came back in that member's very next reply (no off arm, so no causal number).
  Its content-word rule can never name a stock opener ("I am ready", "I will lead" have one content word).
- Polish (`src/polish/`): shadow only, records findings, changes nothing in the chat. Sampler: DRY in `Artemis v1.1 RP` is not touched
  (memory: `dry_penalty_last_n=0` was part of a past garbage/loop failure; a sampler change needs its own measured run). Inner beats:
  intent, not wording. Swipe contrast: only on a swipe.
### Decisions
- J1 (Claude 2026-12-01): the fix is a prompt line, not a post-reply repair. A deterministic repair has little to cut: exact repeated
  quoted sentences are ~1 % and mostly "Understood." / "Got it." (cutting them leaves a dangling speech tag), and the opener problem is a
  repeated frame with new words ("I will lead." / "I will cover you."), which no exact match catches. Phrase tics are already named by
  `deliveryRepetition`.
- J2 (Claude 2026-12-01): `characters.deliveryOpeners` names the member's own last spoken openers (first sentence of the first quote of
  each of its last 6 replies, newest first, one per two-word frame, at most 4, clipped to 8 words) whenever 2 or more exist, with "Begin
  this one some other way." It rides the existing delivery line in the drafted member's private block (same position, no layout move),
  read from the chat each time (swipe/edit/rollback safe, no state). A narrator (`view: omniscient`) gets none (its quotes are other
  people's). Listing always, not only after a repeat: listing only frames already used twice in the window named 3 of 7 (fresh) and
  0 of 4 (long, last 150) later repeats; always listing names 5 of 7 and 3 of 4.
- J3 (Claude 2026-12-01): ships **default off**: it adds text to every drafted member's prompt (prompt content is quality-rated, W-G2
  rule). The owner decides the default from the W-G2 `openers` arm below. Sub-control of the delivery feature (story `delivery.openers`),
  no new feature id (same as `delivery.repetition`).
### What was built
- `src/runtime/delivery/openers.ts` (pure): `openerOf`, `openerFrame`, `recentOpeners`. `render.ts` line `Your recent replies began
  speaking with: "...", "...". Begin this one some other way.` (cut after the repetition phrases when over the 120-token cap).
  `kit.ts`/`deliveryPort.ts`/`managerWiring.ts` pass the switch; an openers-only member delivers without a sheet.
- Setting `characters.deliveryOpeners` (default false), story control `delivery.openers`, copy, guide sentence (`roster-polish`),
  `docs:guide`, `docs:settings`, session baseline.
- Tests: `delivery/openers.test.ts` (opener anywhere in the reply, comma/dash ends, clip, no speech, frames, window/cap/order, under 2),
  `delivery/delivery.test.ts` (own openers only, off = none, narrator none, cut order), `deliveryPort.test.ts` (openers-only delivers).
### Offline replay (`recentOpeners` on the recorded replies; counts only)
- Note in the prompt: 43 of 44 member-2 drafts (fresh, last 150), ~34 tokens on average; member 1 45 of 46, ~31 tokens.
- Opener-frame repeats the note would have named beforehand: member 2 5 of 7 (fresh, last 150), 7 of 10 (fresh, all), 3 of 4 (long,
  last 150), 12 of 17 (long, all); member 1 0 of 1, 2 of 2, 6 of 8 (long, all). The rest fell outside the 4 listed frames.
- Before (baseline to beat, member 2): frame repeat within own previous 6 replies 17 % (fresh), 9 % (long, last 150). After: owed, needs
  generation (W-G2 below); the replay only shows the note reaches the repeats it targets.
### Rating (owed, GPU; prepared, not run)
- W-G2 arm `openers`: `FEATURES.openers` (`off: characters.deliveryOpeners false`, perReply true) in `scripts/debug/lib/ablation.mts`,
  rubric `voice` (fresh / manner / flow) in `scripts/debug/lib/ablationV2.mts`.
- Shape: a lane copy of a chat with a stock-opener member, `characters.deliveryOpeners` **true** on the lane before `plan`, `plan
  --features openers --points 24 --seeds 1,2 --lead 2`, `run`, `pack2 --planted 6`, `rate2` (Sol + Opus), `score2`, rule v2 unchanged.
  Beside the verdict, the frame-repeat rate per arm (this section's metric) over the generated windows. A loss keeps it off.
### Unresolved questions
- Should the existing phrase line (30 % of named phrases come back next reply) get its own off arm? It names descriptor tics every turn
  and may prime them.
- Is the opener list worth its ~33 tokens on members that barely repeat (member 1: 2-7 %)? A per-member gate lost coverage in the replay.

### Gate record (J, 2026-12-01)
- `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-repeat --remote-only -- --skip=test:debug,test:plugin`:
  first run 20261201T080002-67vbcc RED only at `test-storybook:ci` (`Studio/StudioModal › GuideOpensAboveTheStudioFromEveryTab`, the
  known flake, untouched here); run 20261201T080808-vy11r0 on ce178e85b, no change, all green in 516.2 s (Storybook included).
  `test:debug` / `test:plugin` skipped (owner rule).
- Locally: `npx jest src/runtime/delivery src/runtime/deliveryPort.test.ts src/runtime/delivery.review.test.ts` (30 green),
  `node --test scripts/debug/lib/ablationV2.test.mts scripts/debug/lib/ablation.test.mts` (17 pass).
- Real-model live gate NOT run (no ST, lane or GPU touched; the switch ships off): owed with the W-G2 `openers` arm.
## K. Member world authoring (branch `v3.0-74-world`, Claude 2026-12-01, unmerged)
Owner 2026-12-01 (approved batch): the inverse of C-narrator. Companions author world events (new enemies, outcomes, what a dead
creature turns into) before or instead of the narrator, and the narrator then re-tells an outcome the member already wrote. Evidence:
owner chats (read only), counts only.
### Audit (counts on recorded replies)
- Shapes seen: a member's narration line led by a thing that tells the outcome of an attack (its own or another member's), an arrival
  ("a limb rounds the corner") as a leading or trailing clause of the member's own action, a transformation of a dead creature, and
  reports inside quotes ("three more in the corridor"). The narrator re-tell (the case reported at ~250) restates the member's told
  outcome in its own words: the sentence subject is the thing ("the arrow"), so C-narrator's subject rule keeps it.
- Fresh chat `2026-11-30@20h02m55s311ms` (285 rows; 127 member replies, 71 narrator replies): member replies with at least one
  world-event sentence or clause found by the detector below: **9 of 127** (17 sentences + 2 clauses). Narrator replies retelling a
  member outcome from the same round (strict rule below): **1 of 71**; a looser overlap rule finds 4 of 71, and all 4 retell outcomes
  that the member trim removes.
- Long chat `2026-11-29@00h56m28s133ms` (494 rows; 213 member, 127 narrator): **13 of 213** member replies (14 sentences + 1 clause);
  narrator re-tells **0 of 127**.
- Missed on purpose (conservative): world events inside a line that also holds quoted words (e.g. ~149), quoted reports (~151), a
  thing-led sentence whose verb is not in the outcome/arrival list ("the axe crashes through"), an "it" subject in a trailing clause.
### Decision K1 (Claude 2026-12-01)
- Deterministic member-side trim on by default under the existing `talk.crossVoiceTrim` (as C-narrator): clearly detected world
  sentences only. The narrator re-tell is fixed at its source: the member trim runs at `MESSAGE_RECEIVED`, before the next member or
  the narrator is drafted, so the narrator no longer sees the member's outcome and tells it once. A narrator-side dedupe stays as a
  strict backstop for what the member trim misses.
- Prompt side ships **off** (`memory.memberWorldLine`, Prompt trials): a member's depth-0 last system line (same slot and lifecycle
  as the C6 v2 narrator line), positively phrased. Needs the W-G2 rating before any default change; the owner decides.
### Change
- `talk/worldSentences.ts` `trimWorldSentences` (member reply, only while an `omniscient` member is in the group's speaking cast):
  on narration lines (no quote marks, plain or wrapped in one `*...*`) drop a sentence led by a thing (not the speaker, another party,
  a pronoun or a clause opener) that holds an outcome/arrival/transformation verb (strikes, pierces, bites, erupts, staggers,
  collapses, rounds, emerges, dissolves, blooms, becomes ...), unless a later clause is led by a party or he/she/they/I/we/you; an
  It/Its sentence right after a drop goes with it. A party's thing (`Name's arrow pierces`) counts as a thing, a body word (`Name's
  grip`) does not. Clause cuts: a leading `The moment/When/Where/As ... ,` arrival clause before the member's own action (`The moment a
  limb rounds the corner, Name releases.` -> `Name releases.`), and a trailing `as/even as/just as/while/before/until ...` clause with a
  thing subject, a world verb that is not its first word, and no comma (`... ready even as the creature begins to dissolve.` ->
  `... ready.`). A reply left under 40 visible characters is kept whole.
- `talk/retoldSentences.ts` `trimRetoldSentences` (narrator reply): drop a narration sentence when one member narration sentence of
  this round (member replies after the player's last line, as shown, so after their own trims) shares at least 4 content stems, at
  least half of the narrator sentence's stems, and an outcome verb stem. The looser rule (0.4 of the smaller set) cut new events (an
  arrival sharing "round the corner"), so it was rejected.
- `runtime/crossVoicePass.ts`: world cut after header/said/acted for members, re-tell cut for the narrator (round read back through
  `read`, up to 12 rows, stops at the player's line); journal `CROSS_VOICE_WORLD_TRIMMED`, `CROSS_VOICE_RETOLD_TRIMMED`; same switch.
  `so-kpi` counts both in `crossVoiceTrims` (`scripts/debug/lib/guardrailKpi.mts`).
- `memory/innerRender.ts` `memberWorldLine` + `runtime/memoryInjector.ts` `narratorTail`: with `memory.memberWorldLine` on, a drafted
  non-narrator member whose group has an enabled omniscient member gets "<Narrator> tells the world: who or what arrives, how an attempt
  turns out and what anything becomes. <Name>, write your own words, your actions and what you notice, and leave those outcomes to
  <Narrator>." in the `narratorVoices` depth-0 slot; cleared at rest and on withhold like the narrator line.
- Settings/copy: `memory.memberWorldLine` (default off, Prompt trials, feature `member-world-line`), cross-voice copy updated,
  `npm run docs:settings`; guide roster sentence + `npm run docs:guide`.
### Offline replay (texts read by Claude, not shown here)
- Fresh: 9 trimmed member replies read; every removed sentence is an outcome, arrival or transformation; no dangling pronoun,
  asterisks balanced. One trailing-clause cut that would have left "... should." (from "should the moment arrive") was fixed before
  counting. Long: 13 read, same. Narrator: the 1 strict cut is a true re-tell.
- Narrator re-tells against the shown (trimmed) rounds: fresh **4 -> 0** (loose rule) and **1 -> 0** (strict), long 0 -> 0. Not a live
  measure: the recorded narrator replies were written after untrimmed member replies.
### Rating (prepared, not run; GPU + Sol)
- W-G2 arm `world`: `FEATURES.world` (`off: memory.memberWorldLine false`, perReply true) in `scripts/debug/lib/ablation.mts`, rubric
  `roles` (own / once / flow) in `scripts/debug/lib/ablationV2.mts`. Shape: lane with an omniscient narrator enabled in the group,
  `memory.memberWorldLine` **true** before `plan`, `plan --features world --points 24 --seeds 1,2 --lead 2`, `run`, `pack2 --planted 6`,
  `rate2` (Sol + Opus), `score2`, rule v2. The cross-voice trim runs in both arms, so the arm measures the line on top of the trim.
- Owed with it: the cross-voice before/after rating (section D row) now also covers member world cuts and narrator re-tell cuts;
  live journal counts on the next owner playtest.
### Tests (synthetic names)
- `talk/worldSentences.test.ts`, `talk/retoldSentences.test.ts`, `runtime/crossVoicePass.test.ts` (world cut only with the narrator
  in the speaking cast; re-tell cut only within the round), `runtime/coordinators/innerVoiceInjection.review.test.ts` T1-3.
### Gate record (K, 2026-12-01)
- `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-world --remote-only -- --skip=test:debug,test:plugin`:
  run 20261201T082619-wp6xeq on dda5333f8, all green in 287.7 s (test 12812 passed, Storybook 1220 passed). First runs RED:
  20261201T081111-m7it76 (`showMeRenders` had no rule for `#so-member-world-line`; `suiteCoverage` wanted a plan 24 matrix row),
  20261201T081946-41iv9o (settings reference stale after the authoring route was added). Fixed; docs regenerated.
- `test:debug` / `test:plugin` skipped (owner rule). Locally: `npx jest src/talk src/runtime/crossVoicePass.test.ts
  src/runtime/coordinators/innerVoiceInjection.review.test.ts src/runtime/showMeRenders.test.ts`, `node --test
  scripts/debug/lib/guardrailKpi.test.mts scripts/release/suiteCoverage.test.mjs` green.
- Real-model live gate NOT run (owner's ST in use; no lane or GPU touched): offline replay above stands in; live journal count owed.
- Keep or drop the narrator dedupe once live counts show the member trim alone covers it?
- Quoted reports by members ("three more are coming") are left to the prompt line; worth a trim at all?

### F live notes, fresh chat #69-#416 (Claude 2026-12-01, counts only)

- C-narrator trim installed at #80: narrator voicing members seen 0 times in ~110 later narrator replies; one narrator re-tell of a member's action (subject was the object, #250) -> K.
- C-entry history-note fix verified live: the night note reached prompts after install (0 before).
- Early transition at #114: 2 reads set place-bound fight qualities from one fight elsewhere; fixed in the campaign audit (I). After the audit + hot-swap update (#297, compatible) no early transition seen through #416.
- Members inventing world events: 3 cases before K; K installed at #307, 0 trims logged by #416 (no case arose).
- Repetition: one member's stock opener on most turns (J measured 17%); another repeated a phrase/question 2x; J note installed off.
- Minor: 2 out-of-world oaths by one member, 1 member position slip, 1 stray token at a reply end, 1 odd name splice ("child-X or Y").
- Chunk W-G2 run 1 INCOMPLETE (H): GPU1 lane server shares one 32k KV across 2 slots (`--kv-unified`); rerun needs per-slot context.

### F live notes #417-#465 and stop (Claude 2026-12-01, counts only)

- Climax resolved by a player-chosen approach; companions and narrator stayed in role.
- After it, the graph caught up 3 transitions in 3 turns; 1 entry note and 1 authored on-enter narrator line placed the scene elsewhere than the party (entry place mismatch + duplicate narrator post at entry). Not fully covered by audit I; also a "graph lags the played story" case for the living director.
- Box stopped 13:44Z (Vast credit out) mid-round at #465. Tunnels stopped.
- Owed when the box is back: restart controller + lane server, reopen tunnels; chunk W-G2 rerun with per-slot context; W-G2 for J, K and C-narrator; live counts of K trims.

## W-G2 batch A verdict (Claude 2026-12-07, plan 84 rental 1)

- Corpus: 11-30 playtest chat, 24 points x 2 seeds, lead 0, all six trials on in the on arm, each `off:<id>` drops one (interaction caveat). 336/336 runs ok. Pack 306 pairs (270 rated + 36 planted), rule v2 sha 89820bf9, key sha 55abf060. Raters Opus 5.5 and Sol 6.2 (Sol resumed after 3 usage-limit stops, finished 17:48Z). Calibration: both raters called 36/36 planted pairs same (passed).
- Verdicts (N 48 each; wins/losses = both raters agree):
  - `chunk` (74 H): NO MEASURED VALUE, wins 19 losses 10, p 0.068; reply -10.6 s median delta.
  - `holdStepDown` (81.7): NO MEASURED VALUE, 14/11, p 0.345; reply -4.5 s.
  - `repetition` (78.2): NO MEASURED VALUE, 14/10, p 0.271; reply -9.0 s.
  - `meanwhileAway` (76): NO MEASURED VALUE, 9/11, p 0.412; reply -10.9 s.
  - `openers` (74 J): NO MEASURED VALUE, 14/10, p 0.271; reply -0.2 s.
  - `world` (74 K): NO MEASURED VALUE, 20/11, p 0.075; reply -3.8 s.
- Kappa above the 0.2 floor on every feature (0.24-0.51). No feature shows a loss; none reaches p <= 0.05. `chunk` and `world` lean on (p < 0.08). Latency is reported, decides nothing.
- Defaults unchanged (rule: never retuned after a rating). Whether NO MEASURED VALUE is enough to flip a trial on stays the owner's question (74 §Unresolved).
- Evidence: `<so-lanes>/35/debug/ablate/w-g2-batchA/verdict2.json`, `score2.log` (private; archive to so-sessions pending).

