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
