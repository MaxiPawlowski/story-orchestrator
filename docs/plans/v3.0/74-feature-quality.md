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
