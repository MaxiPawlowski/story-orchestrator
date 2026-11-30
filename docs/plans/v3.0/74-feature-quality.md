# v3.0 74 — Feature quality: refine inner, living, scene; evaluate for quality

Opened 2026-11-30 by the owner: "a mi me preocupa la calidad ... Solo me interesa lo que suma calidad, no tener features
porque si, pero tampoco descartarlas tan rapido. Podemos refinarlas un poco? Quizas incluso reevaluar como estamos haciendo
las evaluaciones. Y cuando pidas a sol que evalue, tambien es valido que otra instancia de opus haga la evaluacion en paralelo."

## Decisions
- D1 (owner 2026-11-30): quality is the criterion, not time. A feature stays only if it adds quality; none is dropped on one weak
  measurement. Refine first, then measure with an evaluation that can see the feature's promise.
- D2 (owner 2026-11-30): a second blind rater, a Claude Opus instance, rates in parallel with Sol; agreement is reported.
- D3 (Claude 2026-11-30): plan 70 D2 feature freeze does not block this: it is triage of the owner playtest's findings.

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
