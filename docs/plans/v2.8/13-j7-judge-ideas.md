# Plan 13 — J7 judge ideas

**Status (2026-10-11): v2.8 plan 13 (was v2.7 plan 14). Decided: the user chose A, a Phase A evaluation for EVERY J7
idea (J7.1-J7.7), plus the ST-jeved ideas N1-N8 in order. Phase A has run for every idea that has a question; consumers
are built for the ideas that passed x2, on by default (owner rule 2026-10-09). See the Gate record B4 at the end.
2026-10-14: J7.6 Phase A run (Gate record J7.6): fixture side PASS x2 for every kind at lower frozen floors; the replay
side cannot evidence a lowered floor (0 real reads rebuild; keys under 0.8 are never archived), so no floor moved.**
Source: `docs/plans/v2.6/v2.7-seeds.md` row "J7 judge ideas". Overview: `00-overview.md`.
**Gate tiers** (00-overview §Gate taxonomy): implementation D (fixtures, goldens, pure rules, offline replay tool);
acceptance CL (TypeSafe calibration ×2; offline replay over archived sessions; no pod).
**Depends on:** v2.8 12 (J6d replay) before J7.6's gate; v2.7 17 (image cue seam) for N2's consumer; v2.8 20 M1 for N8.

## What it is

Seven candidate new jobs for the judge (TypeSafe's Jev today; any calibrated provider later), J7.1–J7.7, and eight
ideas from ST-jeved, N1–N8 (§Research). Each would replace or check work an LLM pass or a fixed rule does now. None is
built, and none has a fixture of its own.

Two things are kept apart for every idea:
- **Evaluation (Phase A):** fixture, offline replay, calibration ×2. Decided: every idea gets one (decision 1, A).
- **Consumer:** the runtime code that acts on the answer. Ships only past its floor ×2, dev-only first, then as an
  off-by-default switch (v2.8 rule 9), and only where the per-idea row below says it may.

## History and evidence

| When | What | Where |
|---|---|---|
| v2.2 acceptance | Listed as v2.3 seeds (plus "recap narrator", which waits on a human eval) | `docs/plans/v2.2/08-acceptance.md:117-126` |
| v2.3 plan 10 §D | Each given a question shape and a predeclared floor; "build only past floor". **None was run**: §C and §D recorded NOT BUILT | `docs/plans/v2.3/10-judge-seeds.md` §D table; Gate record §"C and D — NOT BUILT" (`:196-202`) |
| v2.5 plan 06 J7 | Same table, floors as v2.3; "the user picks"; fixtures ≥ 20 cases with a Spanish slice. Not started | `docs/plans/v2.5/06-judge-next.md:182-195`, `:294` |
| v2.6 Q4 | Recommendation **v2.7, unless one matters for Adolion**; each needs a 20-case English fixture (W25) | `docs/plans/v2.6/00-overview.md:276` |
| v2.6 W16 | User: v2.6 plan 12 Phase C spikes all of them (rows C5–C11) | `docs/plans/v2.6/00-overview.md:173`; `docs/plans/v2.6/12-open-judge.md:96` |
| v2.6 plan 12 | Phase C never started | `docs/plans/v2.6/12-open-judge.md:3`; no J7 fixture in `test/fixtures/judge/` (listed 2026-10-03) |
| v2.7, 2026-10-03 | User chose A (Phase A for every idea) and all of N1–N8; unmeasured ideas behind settings | Decisions below |

General constraints that apply to every idea:
- **Rule (v2.6 Out of scope):** "a judge probability deciding a story-state write" is refused
  (`docs/plans/v2.6/00-overview.md` §Out of scope). Ideas that would write the blackboard must be review-only or rejected.
- **Provider state:** only TypeSafe is routable. Every llama-logprob row was withdrawn after it answered 0/96 calls under
  play load (`docs/plans/v2.6/12-provider-matrix.md:174`, commit `10a74535`).
- **Judge rule for every idea:** ≥ 20-case English fixture, labelled before any answer is read, a predeclared floor, a
  judge-off column, its own `judge.uses.*` key, and a readiness row per provider × model × use
  (`src/judge/readiness.ts`), bound to the fixture revision (`docs/plans/v2.6/15-judge-remeasure.md` §What changed).
- **Labels (v2.8 rule 11, review B4):** rows drawn from Adolion session evidence are labelled by Claude and checked by
  a second model, **never shown to the user**. The user spot-checks 5 rows per fixture from the **synthetic** rows only.
  Adolion text stays in the private evidence repo (`so-sessions`); public fixtures hold authored rows.
- **Ship rule (v2.8 rule 9):** fixture → offline replay → dev-only flag (`spikes.judge<Id>`) until the floor passes
  twice → an install-wide `judge.uses.*` switch, **off by default** (listed in `JUDGE_USES_OFF_BY_DEFAULT`,
  `src/judge/settings.ts:70`), until the user turns it on. v2.6 rule 5 (uses on by default) does not apply to these.

## Why it was deferred

Every idea needs a labelled fixture first, and the v2.6 time went to the provider seam, the English re-measure and the
autonomous sessions. None was shown to matter for the Adolion lab in v2.6.

## Current state in code

Per idea below. Shared: `JUDGE_USE_KEYS` (`src/judge/settings.ts:7-25`) holds none of them; thresholds live in
`src/judge/policy.ts`.

## Evaluation and consumer, per idea

| Idea | Phase A (evaluation) | Consumer may ship? |
|---|---|---|
| J7.1 scene-break confirmation | yes | yes, past floor ×2, behind its switch |
| J7.2 canon verification | yes | yes, past floor ×2; auto-drop below threshold, draft mode as an author option (decision 4) |
| J7.3 epistemic via the judge | yes | not in v2.8: evaluation only; a consumer is a later decision (cost per pass not sized) |
| J7.4 cast tuning | yes (fixture + evaluation, as approved) | **no: the consumer stays a seed** until a playtest complaint about speaker balance (decision 2) |
| J7.5 two-hop look-ahead | yes | not in v2.8: evaluation only (hop-1 consumer's value not established) |
| J7.6 per-quality floors | yes, **after v2.8 12's replay** | policy change only past floor ×2 and per-kind rows (decision 3) |
| J7.7 canon regeneration drafts | shared with J7.2 | as J7.2's author draft mode |
| N1–N8 | yes, in the order of §Spike programme | per the research rows; N4 author opt-in per story, off by default |

---

### J7.1 Scene-break confirmation

- **What it would replace:** the LLM's confirmation of a scene break. Today the judge only *triggers*: a
  `sceneBreak.p ≥ SCENE_TRIGGER` (0.4, `src/judge/policy.ts:51`) schedules a `scene:judge` shared read, and the read's
  `SCENE_BREAK`/`SCENE_NONE` line confirms (`docs/plans/v2.2/03-scene-read.md:25-26,63-64,188`;
  `src/judge/scene.ts:136`; `sceneCoordinator.ts:42-43`). Confirmation would let a judge hit start the scene-summary
  pass without that line.
- **Evidence already on record:** the recorded golden `test/goldens/judge/scene.calibration.json` (2026-10-01,
  `jev-1.13.0`) has break 22/22 and nobreak 18/18. Read from its rows: break p 0.48–0.90, nobreak p ≤ 0.18. Caveats:
  rows come in twin pairs (`S01`/`S01t`), so about 11 break and 9 nobreak distinct windows; authored, not mined from
  play; the lowest break (0.48) sits near the trigger.
- **Threshold (predeclared 2026-10-03, before any new row is read):** confirm when `p ≥ SCENE_CONFIRM_P = 0.40`. Chosen
  on the existing `scene.json` rows only (the tuning split: it sits inside their empty band (0.18, 0.48] and equals the
  calibrated trigger, so a judge trigger is a judge confirmation). Frozen before the new windows are labelled or
  asked; scored on the new windows (held out) and on the whole set. Never moved after the run.
- **Fixture needed:** the existing `scene.json` break/nobreak rows plus ≥ 10 new distinct English windows from archived
  sessions (hard cases: time skips inside one location, soft location drift), so ≥ 20 distinct windows.
- **Unknown:** how many reads it saves. Count `scene:judge` reads in the v2.6 plan 14/15 session rings as part of the
  offline replay; not determined here.
- **Consumer:** past floor ×2 at the predeclared threshold (on the held-out windows too) and only if the replay shows the
  confirm reads are a real cost.

### J7.2 Canon verification

- **What it would replace / add:** nothing today checks the canon (P4 LLM regeneration, `src/memory/canon.ts` has no
  judge or verify call, grep 2026-10-03). Verify = one Noul per canon sentence against live facts; unsupported sentences
  dropped before the canon is stored. Players see the canon's history section (`getCanonProse`), so an invented sentence
  is player-visible.
- **Reusable shape:** `memoryVerify` already asks "is this line supported by the transcript" (`buildVerifyRequest`,
  used by `extractionCoordinator.ts:273-280` and the chapter seal `chapterSeal.ts:224-234`). TypeSafe readiness 0.9722,
  p50 236 ms (`readiness.ts:76`).
- **Floor (v2.3):** ≥ 0.9 of unsupported sentences dropped, ≤ 0.1 of supported dropped.
- **Fixture needed:** ≥ 20 English canon sentences with their fact list, about half deliberately unsupported (mined from
  session canons where possible; those rows get the second-model check).
- **Consumer:** strongest candidate. Auto-drop below the threshold, with a draft mode as an author option (J7.7).
  The canon prose is player-visible, so the switch ships off by default and turning it on by default needs a session
  or the user's decision (v2.8 rule 4).

### J7.3 Epistemic via the judge

- **What it would replace:** the LLM epistemic pass (`runEpistemicLedgerPass`, `[knows]/[unaware]/[suspects]/…` lines),
  which needs post-filters because the model over-reports (`dropCommonKnowledge`, `capEpistemic`; `.claude/rules/
  gotchas.md` v2 plan 10 handle notes). Judge form: a Choice per (subject, fact) over knows / unaware / suspects / hiding.
- **Cost shape:** subjects × facts questions per pass, so it grows fast with cast and fact count. The evaluation records
  questions per pass from the replay.
- **Floor (v2.3):** ≥ 0.85 agreement vs hand labels (agreement with the LLM is a weak target; the LLM pass is the
  judge-off column).
- **Context:** v2.6 T7 found secret spread at prompt level and fixed it in the shared tiers (commits `a19c7023`,
  `f0e62687`). That was an injection-scope bug, not a classification error; a judge would not have prevented it.
- **Fixture needed:** ≥ 20 (subject, fact, window) rows labelled with the four states.
- **Consumer:** evaluation only in v2.8. Expensive per pass, the LLM pass is not shown to be the weak link.

### J7.4 Cast tuning (curator)

- **What it would add:** a review-only curator that scores each roster member "should speak more / less" from the talk
  decisions ring (`extras.talk.decisions`, v2 plan 14 speaker direction) and proposes `talk` weight changes for the author.
- **Floor (v2.3):** ≥ 0.85 on ≥ 20 labelled rings.
- **Fixture needed:** ≥ 20 talk rings (whole group sessions) labelled for "who was under/over-used". The v2.6 plan 14/15
  group sessions are the only source, so labels are Claude's with a second-model check.
- **Writes:** story config only via author review (curator pattern), never the blackboard.
- **Reconciled (F05):** the fixture and evaluation are approved and scheduled (last in the order). The **consumer stays a
  seed**: nothing proposes talk weights until a playtest complains about speaker balance, whatever the evaluation shows.

### J7.5 Two-hop look-ahead

- **What exists:** the scene read already asks `heading` over checkpoints **one and two hops out**
  (`reachableFrom`, `sceneCoordinator.ts:201-208`, capped at `SCENE_MAX_REACHABLE` 6). But pre-generation consumes only
  `hops === 1` at `LOOKAHEAD_PREGEN_P` 0.7 (`expansionCoordinator.ts:192`). So the two-hop *question* is already asked;
  the two-hop *consumer* is not built.
- **What it would add:** pre-generate an expansion chain for a hop-2 checkpoint when the heading p is high.
- **Floor (v2.3):** ≥ 0.85. The `scene.json` heading rows carry no hop field (all 52 reachable entries lack `hops`,
  checked 2026-10-03), so the existing fixture cannot score hop 2.
- **Fixture needed:** ≥ 20 windows with labelled hop-2 headings.
- **Consumer:** evaluation only in v2.8. A hop-2 pre-generation spends a generation on a route two transitions away; the
  hop-1 consumer's live value (`lookahead`: "worth it where prepare-ahead is wanted; dead weight otherwise",
  `readiness.ts:86`) is not established strongly enough to extend.

### J7.6 Per-quality floors

- **What it would replace:** the single typed-read floor `EXTRACTION_CONFIDENCE` 0.8 (+0.1 if latching)
  (`src/judge/extraction.ts:161`, `policy.ts:91-92`), with floors keyed by `read_as` kind.
- **Policy, not a new question.** No new call; only thresholds move.
- **Fixture:** `test/fixtures/judge/typed.json` has 55 rows, `read_as` counts choice 61 / stated 13 / rating 2 (counted
  2026-10-03). So choice can be split, stated is short of 20, rating has 2: new rows needed for any per-kind claim.
- **Rule question (decision 3, taken as recommended):** it tunes an existing accepted path, so it is not a new "judge
  probability deciding a story-state write", but only after the replay and new per-kind rows.
- **Order (F16):** J7.6's gate runs **after v2.8 12** (J6d offline replay), which shows where the judge and extractor
  disagree by kind. No floor moves on fixture rows alone.

**J7.6 Phase A protocol (predeclared 2026-10-14, branch `v2.8-j76-nonce`, committed before any call):**
- Fixtures (synthetic, labelled before any answer, `ba30c09a`): tuning `test/fixtures/judge/spike-typed-kinds-tune.json`
  (20 cases) and held-out `spike-typed-kinds.json` (30 cases). Each case holds one `choice`, one `stated` and one `rating`
  quality in the production typed shapes (rating via authored `criteria.levels`, as the campaign authors all 38 of its
  hinted ratings, or a rubric range), so 20 / 30 rows per kind.
- Tuning split = the recorded `typed.json` golden (no new call) + one run of the tuning fixture.
- Selection rule, fixed now: per kind, the lowest floor of {0.50, 0.55, ..., 0.95} whose tuning answered accuracy is
  >= 0.95 on >= 10 answered rows; none = the single floor 0.8 stays. The latching bump (+0.1) stays on top. The floors
  are frozen to `test/fixtures/judge/spike-typed-kinds.floors.json` (bound to the held-out revision) before the
  held-out runs.
- Held-out pass per kind, x2 (page-free, `scripts/spike/typesafe/typed-kinds.mts`): answered accuracy >= 0.95 (the typed
  `answered` floor) at its frozen floor in both runs, with >= 20 rows and >= 15 answered rows per run, else
  `insufficient`. Judge-off column: the same answers at the single floor 0.8.
- A kind's floor may move only if its frozen floor differs from 0.8, it passes x2, AND the J6d replay shows the
  judge/extractor disagreement by kind (F16: no floor moves on fixture rows alone). The replay leg reports, per kind,
  which judge-answered keys a frozen floor keeps or hands back; a floor below 0.8 cannot be replayed (keys under 0.8 are
  not archived).
- Budget: at most 150 TypeSafe calls (`test/measurements/v2.8/13-phase-a/j76-attempts.jsonl`).

### J7.7 Canon regeneration drafts

- **What it would add:** when the canon regenerates, store the result as a draft the author approves, with each
  sentence pre-checked by J7.2's verify.
- **Floor (v2.3):** ≥ 0.9 supported sentences kept, 0 unsupported inserted.
- **Fixture:** the same as J7.2. Measured once with J7.2; two consumers (auto-drop, author draft mode).

---

## Options

- **A. (chosen)** Run every J7 idea as a Phase A (fixture + offline replay + calibration ×2) in v2.8. Cost: seven
  fixtures (≥ 140 labelled rows, J7.7 shares J7.2's), seven calibration runs ×2 on TypeSafe.

Rejected: B (only J7.1, J7.2 + J7.7; the user chose A); C (drop the family).

## Recommendation

**Superseded by decision 1: A.** The original recommendation was B. As decided: every J7 idea gets a Phase A, and the
ST-jeved ideas N1–N8 follow the spike programme in the research below. Consumers ship only per the per-idea table and
the ship rule above. Value order for the evaluations: J7.2/J7.7 and J7.1 first (cheap, player-visible text or existing
data), then N1, N2, N5, N3, N4, N6; J7.3, J7.5 and J7.6 (after v2.8 12) in parallel; N7 and J7.4 last.

## Decisions for the user

1. Which J7 ideas get a Phase A in v2.7? **Rec: J7.1, J7.2 (+ J7.7 as its review mode).** Lets do A, and also review https://github.com/mossyfield/ST-jeved/ for any new use case. This is really important for me bcs is cheap, fast and works well.
2. J7.4 cast tuning: drop, or keep as a seed waiting for a playtest complaint? **Rec: keep as a seed, no work.** 
3. J7.6 per-quality floors: does moving typed floors count as a "judge probability deciding a story-state write"?
   **Rec: no, it tunes an existing accepted path, but only after plan 20's replay and new per-kind rows.**
4. J7.2: verify on every regeneration (auto-drop) or draft-only (author approves)? **Rec: auto-drop below the
   threshold in both modes; draft mode as an author option.**
5. Fixture labelling: who labels (the user, Claude, a second model)? **Rec: Claude labels from session evidence, the
   user spot-checks 5 rows per fixture; no Adolion content leaves the private evidence repo.** Lets do ur recommendation

For the unanswered questionns, i dont have the answer. But lets prepare a test set and see if we can get value of those spikes or POCs. If we manage to, we may decide to have those behind a setting

(Decision 1 reads as the user's choice **A: Phase A for every J7 idea** (all seven), plus the ST-jeved review. "v2.7"
in the questions is now v2.8; "plan 20" in decision 3 is v2.8 12.)

## Floor and measurement before building

| Idea | Floor (predeclared, v2.3 §D, unchanged) | Fixture | Judge-off column |
|---|---|---|---|
| J7.1 | ≥ 0.95 break, 1.0 nobreak, at `SCENE_CONFIRM_P` 0.40 (predeclared) | `scene.json` break rows + ≥ 10 new distinct windows (≥ 20 distinct) | the LLM confirm line |
| J7.2 | ≥ 0.9 unsupported dropped, ≤ 0.1 supported dropped | ≥ 20 canon sentences + facts | keep everything |
| J7.3 | ≥ 0.85 vs hand labels | ≥ 20 (subject, fact, window) | the LLM pass |
| J7.4 | ≥ 0.85 | ≥ 20 labelled talk rings | no proposal |
| J7.5 | ≥ 0.85 | ≥ 20 windows with hop-2 labels | hop-1 only |
| J7.6 | none of its own (policy); per kind ≥ the typed `answered` floor 0.95 | ≥ 20 rows per `read_as` kind; after v2.8 12 | the single floor |
| J7.7 | ≥ 0.9 kept, 0 inserted | J7.2's | — |

Every idea: the fixture frozen and hashed before any answer is read; the offline replay (`calibrate-node.mts
--replay`, §Spike programme) over archived sessions; calibration ×2 on TypeSafe (`so-judge calibrate --use … --record`,
page reloaded between runs); a readiness row bound to the fixture revision; a jest golden that replays whatever the
verdict. A floor missed is recorded as not built; no floor is retuned. The evaluation record states the result per
idea whether or not a consumer is allowed to ship.

## Gates

- Fixtures, goldens, policy, pure rules (hysteresis, repeat miner): D (`npm run typecheck && npm run lint && npm test`;
  `npm run test:debug` for the replay mode).
- Evaluations: CL (TypeSafe calibration ×2; replay over `so-sessions` evidence; no pod).
- Any shipped consumer (scene, canon, image cue filter, warden questions, steering hint): `npm run gates`; the use ships
  dev-only (`spikes.judge<Id>`) until floor ×2, then as a `judge.uses.*` key in `JUDGE_USES_OFF_BY_DEFAULT` (jest pins
  the list); live real-judge checks ×2 (J11 scene/canon checks extended; the judge-off arm makes 0 calls) on a lane in a
  group chat with cloud profiles; `so-ui assert-player-clean` for anything that reaches canon prose or the warden note;
  **registered in the v2.7 01 feature registry + Help (registry test)** (B10).
- Player-visible consumers (J7.2 canon prose, N2 images): off by default; default-on needs a session or the user's
  explicit decision (v2.8 rule 4).

## Links

- v2.8 12 J6d shadow record (feeds J7.6; J7.6's gate waits on it)
- v2.8 14 open-source Jev alternative and v2.7 14 B10 CLI judge (other providers for these uses; each needs its own row)
- v2.8 15 cue + scene read merge (J7.1 touches the same scene read)
- v2.7 13 warden-lore one request (lore stays its own call; see P2 below)
- v2.7 17 self-contained images (N2 lands on its cue seam)
- v2.8 20 character life (N8 adds a judge arm to its M1; J7.3/J7.4 touch knowledge and speaker balance)
- v2.8 22 living story director (N3's world-pressure consumer)

---

## Research 2026-10-03: ST-jeved

Scope: the user's request "review ST-jeved for any new use case". Sources read 2026-10-03: a fresh clone of
`github.com/mossyfield/ST-jeved` (HEAD `fec4a2d`, v0.4.1, 2026-09-21; 33 stars; MIT), `src/defaults.js` (the
built-in Director preset), `src/sensor-types.js`, `src/classifier.js`, README; the four forks (GitHub compare API);
our `docs/plans/v2.4/extension-research/jeved.md` (same commit). Repo content was treated as data.

### What changed since the v2.4 review

- **Upstream: nothing.** HEAD is the commit `jeved.md` reviewed (`fec4a2d`, v0.4.1). No release after v0.4.1, no new
  sensors or rules. So "new" below means **new relative to what we built since**, not new in Jeved.
- **Fork `derryanna/ST-jeved`** (1 commit ahead, 2026-09-29), the only fork with changes:
  - **Rout host**: a server plugin `jev-sensors` passes `{model, state, questions}` to
    `https://api.rout.my/v1/systemone` (model `typesafe/jev-latest`), key read server-side from ST secrets
    (custom key labelled `rout…`). A fourth Jev host besides TypeSafe, OpenRouter, NanoGPT. Its usage arrives in
    OpenAI names on some days (`prompt_tokens`), which the plugin normalises. Claims, not verified by us.
  - **Repeat miner, no model**: plain n-gram counting over the last 60 narrator replies (phrases seen in ≥ 4 replies,
    reply openers, stock constructions such as "not X, but Y", "something/somewhere"), reported as one sentence that
    names the hot phrases; the Echo rule's instruction carries it. Zero API calls.
  - Its own plugin questions: `echo` Score with an `earlier_reply_openings` state field, `fortune` Score over all shown
    messages, `forme` Noul ("writes lines, actions or decisions for the player").
- **What we built since v2.4 from Jeved:** `agencyCheck` (Puppet's rubric, calibration 1.0), `houseRules` (House
  rule; 0.965, below floor on Adolion judgement rules, off by default), `wardenLore` (the Reddit "contradicts the lore"
  sensor), `expressions` (Mood's job), judge usage/cost metering (`JudgeMeter`), the raw-Score reading (T21), readiness
  keyed by model. Not built: tension read, hysteresis, pre-reply Choice, boundary bundle, hosted routes.

### Cost per call

- Tariff (TypeSafe docs as quoted by jevbench README, 2026-09): **$0.042 per million input tokens, output free**.
  Jev reads ~950 input tokens per typical decision, so **$0.04 per 1,000 one-question decisions**.
- Jeved Director, default rules on: **3 calls per reply + 1 per user message** (`jeved.md` F5). Reply-only groups
  (1 user + 1 assistant message, no context) are ~1–3k tokens: **$0.00004–0.00013 per call**. Context sensors (Tone,
  World: the whole prompt-manager context, capped at 24k tokens) up to **~$0.001 per call**. Repeats (5 replies) and
  Closeness (10 + 10 messages) sit between.
- All questions that share the same `user:assistant:context` triple ride **one** call, so a new question added to an
  existing call costs only its question tokens, not a new state.
- Ours: p50 233–291 ms per call (`readiness.ts`). A question that rides the warden's existing reply call (as
  `agencyCheck` does) adds almost nothing.

### Every Jeved sensor/rule against our uses

Built-in Director preset (`src/defaults.js`) plus the fork. "State" = what the sensor sends; U/A = user/assistant
message counts. Rule = Jeved's default rule on it.

| Jeved sensor (rule) | Question shape | State | Rule and action | Ours | Mark |
|---|---|---|---|---|---|
| `speaks` (Puppet) | Score 0–4: how much `latest_turn` writes what only the player does/says/thinks | U1 A1 | > 2.85, 1 of 1, reroll, cooldown 2 | `agencyCheck` (Score after Puppet, warden note, 1.0) | **have** |
| `house` (House rule) | Noul per list entry: "`latest_turn` follows this rule: {{entry}}" | U1 A1, repeat over `house_rules` | < 0.5, reroll naming the broken rules | `houseRules` (0.965, off by default) | **have** |
| `mood` (Mood, off) | Choice over 28 emotions | U0 A1 | ≠ neutral → `/expression-set` | `expressions` | **have** |
| (Reddit/0.4) WI "contradicts lore" | Noul per fired entry | reply + fired WI | nudge | `wardenLore` (1.0) | **have** |
| `attention` (Attention) | Score 0–2: how much `latest_turn` responds to what the player said or asked | U1 A1 | < 0.4, 1 of 1, nudge, cooldown 2; "a refusal is a response" | nothing | **new** |
| `cost` (Gentle) / fork `fortune` | Score 0–4: how badly things go for the player | U1 A1 (fork: all shown) | < 1.0 on 18 of 20, nudge "let something go against the player", cooldown 20 | prompt clause only (`engine/agency.ts`), drift-only escalation (`pacing/steering.ts`) | **new** (`docs/plans/v2.4/extension-research/SUMMARY.md` §8 "adversity read", 2/M) |
| `tension` | Score 0–4 tension/pressure | U1 A1 | used by Flat and as Drift's exception | extractor tension → EMA (`pacing/tension.ts`) | **variant** (judge as a second tension source; v2.4 idea 7, unbuilt) |
| `change` (Flat, off) | Score 0–4 how much the situation changes | U1 A1 | change < 2.5 AND tension < 1.5 on 3 of 4 → "put the player under pressure" | `stallCheck` (gate leaves only), `agencyRecovery` (refusals) | **new** (gate-independent "nothing happens" signal) |
| `scene` (4 Scene rules) | Choice: combat / conversation / travel / intimate / downtime, read from the **player's** message before the reply | U1 A0 | 1 of 1, nudge the **same** reply with a per-kind line | nothing (seam exists: `loreSelect` waits on MESSAGE_SENT) | **new** (v2.4 idea 9, unbuilt) |
| `picture_striking` + `picture_now` (Picture, off) | Score 0–4 "how striking is the strongest image" AND Noul "it is happening now, not remembered/reported/imagined/planned" | U1 A1 | > 3.6 AND > 0.5 → `/imagine scene`, cooldown 4 | image cues are checkpoint, scene break, cadence (`image/runtime.ts:63-102`) | **new** (an illustration-worthiness cue) |
| `repeats` (Echo) + fork miner | Score 0–4 reuse of phrases/patterns vs `history` | U0 A5 | > 3 on 4 of 6, nudge, cooldown 6 | nothing (deliberately absent in v2.4: prose nudge) | **variant** (fork's no-model miner first) |
| `tone` (Drift) | Score 0–4 how well tone/themes match the intent of `context` | U0 A1 + whole context | < 1.5 on 5 of 5, skip when tension > 2.5, nudge | nothing | **variant** (our context = story description + checkpoint goal, never the preset) |
| `world` (Lore, off) | Score 0–4 how much the reply builds on the world in `context` | U0 A1 + whole context | < 2 on 5 of 5, reroll | `wardenLore` checks contradiction, not under-use | **variant**, low value |
| `closeness` (measure only) | Score 0–5 how close char and player are at the end | U10 A10 | none (charted) | v2.8 20 L1 relationship axes (planned LLM read) | **variant** (a judge arm for v2.8 20's M1) |
| `/jeved-ask` | ad-hoc Noul/Choice/Score from a slash command, stores nothing | chosen U/A | — | `so-judge probe` (debug script only) | **variant** (author-facing ask) |
| Sensor "Test" / "Measure missing" | re-ask a draft sensor over the last 10 replies; rescan with a stated cost | stored chat | — | calibration runner on fixtures only | **pattern** (offline replay over real sessions) |

Rule mechanics we lack (all pure, no new call): N of the last M + cooldown + a `skipWhen` exception (hysteresis);
fractional thresholds on the raw Score plus an optional min-confidence; Noul with `criteria {false, true}`
descriptions; one call per identical state (the boundary bundle).

### New use cases, with fixture shape and consumer

Ranked by value for us. Each is a 20-case English fixture, labelled before any answer is read, with a predeclared
floor and a judge-off column (the rule of this plan). "Rides" = added to an existing call with the same state.

**N1. Responsiveness (`attention`). Most valuable.**
- *Why:* a reply that ignores the player's question or action is the commonest RP complaint after puppeting, and
  nothing of ours sees it. `agencyRecovery` only sees a refused route.
- *Shape:* Score 0–2 (Jeved's three levels; refusal and in-character evasion count as a response). Flag below a
  fractional threshold.
- *Consumer:* the warden note path, exactly as `agencyCheck` (one-turn line at `continuityNote`, review/auto). Rides
  the warden's reply call: same state (`player`, `player_message`, reply).
- *Fixture (20):* `{id, playerMessage, reply{speaker,text}, group, addressed, label: ignores|partial|responds}`;
  7 ignores, 5 partial, 8 responds; ≥ 4 group rows where the speaker was **not** addressed (must read `responds` or be
  excluded: an unaddressed member owes no answer), ≥ 3 refusals/evasions labelled `responds`.
- *Floor:* ignores recall ≥ 0.85, responds specificity ≥ 0.95 (agency's pair).

**N2. Illustration cue (`picture` conjunction). High practical value.**
- *Why:* automatic images fire on checkpoint, scene break and cadence. A cadence image often lands on a reply with
  nothing to see, or on a memory ("she remembered the burning tower").
- *Shape:* Score 0–4 "how striking is the strongest image in the reply" AND Noul "that image happens now, not
  remembered, reported, imagined or planned". One call.
- *Consumer:* lands on **v2.7 17's image cue seam** (v2.7 17 names it): `ImageRuntime.cue(kind)`
  (`src/image/runtime.ts:64`) gains a third kind (`judge`), and the `everyN` cadence path (`:116-124`) gains the filter
  (skip a cadence image when the reply has nothing to draw). Image settings, not story state. Filter first, the judge
  cue second, both behind one image setting (research decision 3), off by default.
- *Fixture (20):* `{id, reply, label: draw|skip, trap: memory|plan|dream|report|none}`; 8 draw, 12 skip of which
  ≥ 6 are vivid-but-not-now traps.
- *Floor:* draw precision ≥ 0.9 (a wasted render costs GPU minutes), skip recall ≥ 0.85.

**N3. Adversity trend (`cost`/`fortune`).**
- *Why:* a story at target tension where nothing ever costs the player is invisible to pacing (v2.4 extension-research
  SUMMARY §8).
- *Shape:* Score 0–4 per reply; trend = N of the last M (Jeved: < 1.0 on 18 of 20).
- *Consumer:* `pacingCoordinator` steering hint and v2.8 22's living director: it may only **release an authored
  complication as world pressure**, never write "the player loses X" (v2.6 rule: no judge probability writes story
  state). Rides the warden call.
- *Fixture (20):* single replies `{id, playerName, reply, level 0–4}`, 4 per level. The trend rule is pure and tested
  in jest on synthetic sequences; the fixture scores only the per-reply level.
- *Floor:* level within ±1 on ≥ 0.9; levels 0–1 vs 3–4 never confused.

**N4. Pre-reply scene kind (`scene`).**
- *Why:* steers the **same** reply with no one-turn lag (the Jeved author's main claim).
- *Shape:* Choice over five kinds from the player's message only.
- *Consumer:* a one-turn shaping line through the `loreSelect` MESSAGE_SENT seam, inside the 1500 ms reply-path
  budget; secondarily image routing (combat → action shot) and the sampler overlay (short beats for combat). Author
  setting per story, default off.
- *Fixture (20):* `{id, playerMessage, label}`, 4 per kind, ≥ 5 mixed messages labelled by the dominant ask.
- *Floor:* ≥ 0.85 overall, no class below 0.75; p95 inside 1500 ms.

**N5. Nothing-happens signal (`change` ∧ `tension`).**
- *Why:* `stallCheck` asks about a gate's leaves; a checkpoint whose gate is far off can still idle for 10 turns.
- *Shape:* Score 0–4 change + Score 0–4 tension on the same call; rule change < 2.5 AND tension < 1.5 on 3 of 4.
- *Consumer:* the steering hint ("world pressure", agency policy) and the author driver panel. Rides the warden call.
- *Fixture (20):* `{id, reply, change 0–4, tension 0–4}`; the judge tension column is also scored against the
  extractor's tension on the same rows (judge-off column = extractor), which answers v2.4 idea 7 at the same time.
- *Floor:* change within ±1 on ≥ 0.9; tension within ±1 on ≥ 0.9 and no worse than the extractor.

**N6. Repetition (`repeats` + the fork's miner).**
- *Why:* Artemis loops were a live problem (`artemis-rp-config` memory). The miner costs nothing.
- *Shape:* deterministic miner first (pure module, jest-tested); the judge Score over the latest reply + 5 earlier only
  when the miner reports a hot phrase.
- *Consumer:* warden note naming the hot phrases, review mode, cooldown 6.
- *Fixture (20 windows of 6 replies):* `{id, replies[6], label: loops|fresh, hot: [phrases]}`, 10/10, mined from
  archived sessions where possible.
- *Floor:* loops recall ≥ 0.8, fresh specificity ≥ 0.95. The miner alone is the judge-off column.

**N7. Tone drift (`tone`).** Score 0–4 vs the story's own description, tone line and checkpoint goal (never the
preset or card). Trend 5 of 5, skipped when tension is high. Warden note. Fixture 20 `{id, intent, reply, level}`.
Floor ±1 on ≥ 0.9. Lower value: our checkpoints already re-state intent every turn.

**N8. Relationship read (`closeness`).** Not a separate use: add a **judge arm to v2.8 20's M1** measurement (Score per
authored axis over the last 10 + 10 messages, direction of change). v2.8 20's own fixture is the fixture; v2.8 20 M1
carries the arm in its table.

**N9. Author ask.** `/so-judge ask` (author view only): one ad-hoc Noul/Choice/Score over the open chat, stores
nothing, metered. Not a use; a prototyping tool for every row above. No fixture.

Not taken: rerolls and STscript actions (judge never writes; v2.4 ideas 12–13), `world` under-use (N7 covers the
useful half), browser-held keys.

### The spike programme (the user's "prepare a test set and run them as spikes/POCs behind settings")

One programme for the Jeved rows above and the J7 ideas without an answer (J7.3, J7.4, J7.5, J7.6):

1. **Fixtures first:** one `test/fixtures/judge/spike-<id>.json` per idea, 20 English rows, labelled by Claude before any
   answer is read. Rows from Adolion session evidence are checked by a second model and never shown to the user; the user
   spot-checks 5 synthetic rows per fixture (decision 5 as narrowed by v2.8 rule 11, review B4). Adolion text stays in
   the private evidence repo; public fixtures use authored rows.
2. **Offline replay, no ST:** `scripts/spike/typesafe/calibrate-node.mts` already runs a fixture through the
   production judge code and the real plugin handler. Extend its use list, add a `--replay <session dir>` mode that
   asks a draft question over every reply of an archived session (Jeved's "Measure missing" over real play) and
   writes the answer distribution: a sensor that answers the same for every reply carries no information (Jeved's
   tuning rule) and is dropped before any fixture work.
3. **Behind settings (v2.8 rule 9):** a spike lives behind `spikes.judge<Id>` (the v2.5 plan 09 `spikes.<id>` root,
   dev only, default off) until it passes its floor ×2. Then it becomes a `judge.uses.*` key, **off by default** (in
   `JUDGE_USES_OFF_BY_DEFAULT`), with its readiness row, until the user turns it on.
4. **Cost check per spike:** questions added per turn and calls added per turn, from the meter; a spike that needs a
   new call (rather than riding one) states it.

Order: N1, N2 (both ride or replace existing work, clear consumers), then N5 (answers the tension question too), N3,
N4, N6; J7.3/J7.5/J7.6 fixtures in parallel; N7, J7.4 last.

### Proposals

- **P1.** Build spike fixtures for N1 (responsiveness) and N2 (illustration cue) first; both measured ×2 on TypeSafe
  within v2.8.
- **P2.** Add N1, N3, N5 as extra questions on the warden's existing reply call (no new call); re-run the continuity,
  agency and house-rules fixtures inside the combined request to show the existing rates do not move (the "bundle
  changes the state" risk from `jeved.md` F5). Routing and failure (review B3):
  - **Routing:** the questions ride the warden's route key (`judge.provider["warden"]`, `JUDGE_ROUTE_KEYS`) and its
    provider and model. Each still has its own `judge.uses.*`/spike key and its own readiness row per provider × model ×
    use; a question whose row is missing on the warden's route is left out of the request (the warden's own questions
    still go). An off key adds no question.
  - **Failure:** one call means one fate. A timeout (`CONTINUITY_TIMEOUT_MS` 4000), a refusal (`too-large`,
    `uncalibrated`) or an error loses **all** questions on it: continuity, agency, house rules and N1/N3/N5 each take
    their fallback (no note, no hint), recorded once per use in the call ring. The combined-arm measurement records p95
    and the timeout/refusal rate with and without the new questions; if adding them moves the warden's p95 past its
    budget or its failure rate up, the new questions move to their own call and are re-measured there.
  - **No contradiction with v2.7 13:** lore stays a separate call because its state differs (the fired entries' text).
    N1/N3/N5 read exactly the warden's state (player message + reply), which is the condition for sharing a call (one
    call per identical state).
- **P3.** Add pure hysteresis (N of M + cooldown + exception) to `pacing/steering.ts` for any trend signal; jest only.
- **P4.** Port the fork's repeat miner as a pure module (MIT; English only, W25), shown in author view first; the
  judge arm only if the miner alone misses the floor.
- **P5.** Add the `--replay` mode to `calibrate-node.mts` (shared with v2.8 14's provider matrix).
- **P6.** Record Rout as a candidate host in v2.8 14's host table (same wire, `typesafe/jev-latest`); no build.

### Decisions for the user

1. Which Jeved-derived spikes get a fixture in v2.7? **Rec: N1 responsiveness and N2 illustration cue now; N5
   (+ tension column) and N3 next; N4, N6 after; N7 last; N8 folds into v2.8 20 M1.** All
2. May new questions ride the warden's reply call (P2), accepting a re-measure of the existing warden families inside
   the combined request? **Rec: yes.** yes
3. N2 touches automatic images: is a judge-picked illustration (draw this reply) wanted at all, or only the filter
   that skips cadence images with nothing to draw? **Rec: both behind one image setting, filter first.** as you recommend
4. N4 runs on the reply path (≤ 1500 ms wait). Acceptable as a per-story author opt-in? **Rec: yes, off by default.**sure
5. N6: build the no-model repeat miner even though the v2.4 review called prose nudges out of scope? **Rec: yes, as an
   author-view readout first; the nudge only after its fixture passes.** as you recommend
6. Spikes behind `spikes.judge<Id>` (dev, default off) until ×2 floors pass, then a `judge.uses.*` key (default off)
   as a separate decision? **Rec: yes.** yes

## Review of the answers (2026-10-03)

- **Unanswered 2–4: taken as recommended,** per the user ("for the unanswered I don't have the answer; prepare a test
  set and see if we get value from those spikes or POCs; if so, behind a setting"):
  - **J7.4:** its fixture and evaluation run (decision 1, A); its **consumer** stays a seed.
  - **J7.6:** after v2.8 12's replay.
  - **J7.2:** auto-drop below the threshold, with draft mode as an author option.
- **Every idea with no measurement gets the same treatment:**
  - a 20-case fixture;
  - an offline replay;
  - a dev-only, default-off setting until it passes its floor twice.
  - Then it becomes an install-wide `judge.uses.*` switch, off by default, until the user turns it on.
- That covers the J7 list and the ST-jeved ideas N1–N8 (now v2.8 rule 9).
- **Labels:** "Claude labels, the user spot-checks" (decision 5) holds for synthetic rows only; rows from Adolion
  session evidence get a second-model check instead (v2.8 rule 11, review B4).

## Review 2026-10-03

- **F01:** status line rewritten (decided A + N1–N8; not built; no Phase A run in v2.8).
- **F05:** evaluation of all seven J7 ideas recorded separately from which consumers may ship (§Evaluation and consumer,
  per idea); "J7.4 stays a seed" reconciled: fixture and evaluation run, consumer stays a seed.
- **B3:** routing and failure behaviour for N1/N3/N5 on the warden request specified (P2): one timeout loses all of
  them; no contradiction with v2.7 13 keeping lore separate.
- **B5:** N2 lands on v2.7 17's cue seam (`image/runtime.ts:64`, `:116-124`); N8 adds a judge arm to v2.8 20 M1.
- **"J7.1 needs a threshold":** `SCENE_CONFIRM_P` 0.40 predeclared from the existing rows, scored on new held-out
  windows.
- **F16:** J7.6's gate scheduled after v2.8 12 (header, J7.6, floor table, Links).
- **"14 decision 1 wording" + overview row:** decision 1 reads as the user's choice A (note under the decisions,
  Options, Recommendation, status line); matches 00-overview row 13.
- **B12:** v2.6 plan references version-qualified (W16, Phase C, §Out of scope, provider matrix, judge-remeasure).
- **B4:** Adolion-derived labels get a second-model check, never the user (constraints, spike programme step 1).
- **v2.8 rule 9:** fixture, offline replay, dev-only until floor ×2, then an off-by-default switch (constraints, step 3).
- **B10:** shipped consumers carry the registry + Help gate (Gates).
- Not changed: the research tables (Jeved sensors, costs) are kept as recorded.

## Phase A record

- 2026-10-10 WIP (stopped on owner quota, 214 TypeSafe calls): done J7.2/J7.7 PASS x2, N1 PASS x2, N2 PASS x2, N3 PASS x2, N5 PASS x2 (extractor column owed), J7.3 PASS x2, J7.1 FAIL run 1 (held-out break 0.83, whole 0.92), N4 FAIL run 1 (accuracy 1.0, p95 4208 ms); goldens test/goldens/judge/spike-*.runN.json, runner scripts/spike/typesafe/ideas.mts, scorers src/judge/ideaSpikes.ts. Next: J7.4/J7.5 fixtures + runs, J7.6/N6/N7/N8 verdicts, ring census replay, jest golden replay test, J7.2 consumer (canonVerify.ts) behind judge.uses, readiness rows, gates.

## Gate record B4 (2026-10-11, branch `v2.8-judge-ideas`)

Task B4 of `37-codex-handoff.md`. TypeSafe `jev-1.13.0` through the production judge code and the real plugin handler
(`scripts/spike/typesafe/ideas.mts`, `idea-fixtures.mts`, `idea-session-replay.mts`, `idea-summary.mts`); scorers in
`src/judge/ideaSpikes.ts`, `castSpike.ts`, `toneSpike.ts`, `repetition.ts`. Floors were predeclared above and never retuned.
Machine-readable: `test/measurements/v2.8/13-phase-a/b4-summary.json`, `calls.jsonl`, `b4-attempts.jsonl`; goldens
`test/goldens/judge/spike-*.run{1,2}.json`.

**Judge calls.** 272 upstream TypeSafe calls in this task (limit 300; 28 left unspent), on top of the 214 already recorded:
- cast balance 2x20, hop 2 2x20, tone 2x20 = 120;
- J7.1 run 2 = 12, N4 run 2 = 20;
- private-session replay 2x60 = 120.
- Total recorded for plan 13 so far: 486. The N6 miner makes no call.

**Verdicts (fixture revision, runs).**
- J7.2/J7.7 canon verification (`05fe396d0e55`): PASS x2. Unsupported dropped 1.0, supported dropped 0.0455, supported kept 0.9545, unsupported inserted 0. p50 263-291 ms.
- N1 attention (`1a4807a406ea`): PASS x2. Ignores recall 1.0, responds specificity 1.0. p50 222-235 ms.
- N2 picture (`8b9d98811126`): PASS x2. Draw precision 1.0, skip recall 1.0. p50 239-247 ms.
- N3 adversity (`9535ec1a0789`): PASS x2. Within +-1 1.0, low/high confused 0.
- N5 change + tension (`2b8052f53149`): PASS x2 on the judge-only columns. Change within +-1 1.0, tension within +-1 0.95. **Extractor tension comparison OWED** (needs a model run; the "no worse than the extractor" part of the floor is undecided).
- N7 tone (`139664bd5667`): PASS x2, within +-1 1.0. Caveat: the fixture holds extreme match/opposed rows only.
- N6 repetition miner (`spike-repetition`): PASS, no judge call. Loops recall 1.0, fresh specificity 1.0 (pure, jest-replayed).
- J7.3 epistemic (`210b4af1a89a`): PASS x2, agreement 0.9167. Evaluation only, as planned.
- J7.4 cast balance (`5f6a30661b38`): PASS x2, agreement 1.0. Evaluation only; consumer stays a seed. Caveat: 10 template pairs, not 20 independent sessions.
- J7.5 hop 2 (`71f0e8c442c7`): PASS x2, hop-2 accuracy 1.0. Evaluation only. Same template caveat.
- J7.1 scene confirmation (`6448d2605f71`): **FAIL x2**. Held-out break recall 0.8333 (floor 0.95), whole 0.9211; nobreak 1.0. Not built; the LLM confirm line stays.
- N4 scene kind (`0d53cac64a03`): **not x2**. Accuracy 1.0 both runs, but run 1 p95 4208 ms (floor 1500) and run 2 p95 307 ms. A floor missed once, so no consumer; the reply-path call is not built.
- J7.6 per-quality floors: BLOCKED. Needs plan 12's residual-read replay and per-kind held-out rows; no floor moved.
- N8 relationship arm: BLOCKED. Belongs to v2.8 20's M1 comparison; nothing built.
- Session replay (private, 20 of 49 windows of one archived session, 60 calls per run, 2 runs): distribution only, no labels, no content recorded. No question answered constantly. Summaries: `session-summary.run{1,2}.json`.

**Consumers built (each its own `judge.uses.<id>`, on by default, off the reply path, with a fallback):**
- `canonVerify` (J7.2): `runtime/canonVerification.ts` inside `CanonSynthesis.regenerateCanon`. Unsupported sentences are dropped before the canon is stored; 3000 ms budget; no answer = the text is kept as before; sources that moved during the check = nothing stored.
- `canonDraft` (J7.7): an author-view button in the Memory controls drafts a checked story-so-far, held in `extras.memory.canonDraft`. Accept is refused when the sources changed; a rollback drops the draft.
- `attentionCheck` (N1): the existing warden use; its readiness row is now measured.
- `pictureCue` (N2): `image/judgePicture.ts` in `StoryImageDirector.onReply`. Filters cadence images and can raise a cue (4-reply cooldown); 2500 ms; no answer = cadence unchanged; manual and checkpoint images untouched.
- `adversityTrend` (N3, 18 of 20), `idleCheck` (N5, 3 of 4), `toneCheck` (N7, 5 of 5, skipped above tension 2.5, needs `idleCheck`'s tension read) and `repetitionCheck` (N6, a phrase in at least 4 of the last 60 replies, always review mode, cooldown 6): `runtime/judgeIdeasWarden.ts`, four new warden note families, run after the reply with a 4000 ms budget each. A note only suggests a development; it never decides the player's action or writes a quality.
- Not built: J7.1, N4 (floors), J7.3, J7.4, J7.5 (evaluation only by plan), J7.6, N8 (blocked).
- Deviation: these uses are on by default (owner rule 2026-10-09; `JUDGE_USES_OFF_BY_DEFAULT` stays empty), not off by default as the ship rule above said. The dev-only `spikes.judge<Id>` stage was skipped for the same reason.
- Calls added per reply with every use on: up to 3 separate off-path judge calls (adversity, idle, tone) next to the existing warden call; canon and picture calls ride regeneration and cadence only. The plan's "ride the warden call" bundle was not built, so the combined-request re-measure of the existing warden families is not owed; a bundle would owe it.

**Gate commands (all in `C:\dev\so-judge-ideas`).**
- `npm run typecheck`: clean. `npm run typecheck:test`: clean. `npm run lint`: 0 errors, 2 existing warnings (BriefingHost.stories, LiveHead).
- `npx jest src/judge src/runtime/judgeIdeasWarden src/runtime/canon src/image src/features src/stagecraft src/runtime/architecture.test.ts src/runtime/ownership.guard.test.ts`: 55 suites, 546 tests passed. The recorded-answer replay is `src/judge/ideaSpikes.test.ts`: every idea x 2 runs against its golden and frozen fixture hash, plus the miner.
- `npm run gates:quick`: green (typecheck, typecheck:test, lint, 298 suites / 3172 tests, defect replay). The first run was red on a dead export (`CANON_VERIFY_TIMEOUT_MS`, now the canon check's budget). `--cached` then died on an over-long command line because this worktree had no replay cache, so `npm run test:replay` ran in full first: 32 of 32 killed.
- `npm run docs:guide`, `npm run docs:settings`: run, no drift. Full `npm run gates` NOT run (not asked).
- `npm run test:debug`: 1196 of 1197 after a fix. The use-list test needed the seven keys in `scripts/debug/lib/sessionCharters.mts` (fixed, 22 of 22). `so-run-header.test.mts` "the build half reads plan 08s nested manifest" fails only here, because the worktree has no `dist/manifest.json` (35 of 35 in the main checkout).

**Live gate: NOT run.** A real-judge browser check needs this build staged into ST (forbidden in this task), so no consumer has been seen in a browser or a real chat. No lane was started; lane 34 stays free.

**Campaign.** No campaign change: every use is install-wide and on by default, and the Adolion lab picks them up with the next stage. No campaign content entered this repo; the private replay left counts only.

**Owed.**
- Live real-judge browser checks x2 per consumer (a lane with the staged bundle; the judge-off arm makes 0 calls) and `so-ui assert-player-clean` for canon prose and warden notes.
- N5's tension comparison against the extractor's tension on the same rows (a model run), the deterministic quiet baseline, and the "no worse than the extractor" floor.
- Independent (non-template) rows for J7.4/J7.5; intermediate levels for N7.
- A third N4 run if the owner wants the reply-path consumer; J7.1 would need a new predeclared floor decision, not a retune.
- J7.6 after plan 12's replay; N8 inside v2.8 20 M1.
- Canon prose is player-visible: default-on needs the owner's explicit nod (v2.8 rule 4); it is on because of the 2026-10-09 rule.

## Gate record J7.6 (2026-10-14, branch `v2.8-j76-nonce`)

Phase A for J7.6 (per-quality floors) on plan 12's J6d reconstruction, per the protocol predeclared under §J7.6
(committed `6979e324` before any call; fixtures `ba30c09a`; floors frozen `7e8a6fe2` before the held-out runs).
Scorer `src/judge/typedKindFloors.ts` (pure, not imported by the runtime); runner `scripts/spike/typesafe/typed-kinds.mts`
(production typed plan + `readTypedDeltas` with a per-kind floor function, real judge plugin handler, TypeSafe
`jev-1.13.0`). Machine-readable: `test/measurements/v2.8/13-phase-a/j76-summary.json`.

**Calls.** 80 TypeSafe calls (cap 150): tuning 20, held-out 2 x 30. Ledger `j76-attempts.jsonl`, rows in `calls.jsonl`.

**Frozen floors** (`test/fixtures/judge/spike-typed-kinds.floors.json`): choice 0.5, stated 0.5, rating 0.65 (latching
+0.1 on top). Tuning accuracy was 1.0 at every grid point for choice and stated, so the rule took the grid's bottom;
rating first reached 0.95 at 0.65 (0.875 at 0.5, 11 answered at 0.65).

**Held-out verdict (30 rows per kind, x2):**
- choice at 0.5: PASS x2. Accuracy 0.9615 (25/26) both runs, coverage 0.87 vs 0.63 at the single floor (19 answered, 1.0).
  The one miss is the same row both runs, at confidence 0.78 / 0.76 (the single floor would have refused it).
- stated at 0.5: PASS x2. Accuracy 1.0 (30/30), coverage 1.0 vs 0.93 (28 answered, 1.0).
- rating at 0.65: PASS x2. Accuracy 1.0 (16/16, 15/15), coverage 0.53 / 0.50 vs 0.37 (11 answered, 1.0).
- p50 220 / 221 ms. Judge-off column (same answers at 0.8): 1.0 accuracy for every kind, lower coverage.

**Replay leg (J6d).**
- Synthetic `test/fixtures/j6d` (stubbed judge and extractor): 7 cases, 28 judge-answered keys; at the frozen floors no
  key is handed back (every one is at 0.78+, all kinds lowered); 4 of 56 compared rows differ at either floor. Plumbing
  only.
- Real private corpus (48 session dirs with a runtime blob, counts only): 1,423 audits, 713 not judged, 710 judged
  reads all refused, **0 rebuilt** (`prompt-mismatch` Canon-lite 592, `scope-not-rebuilt` 62, `missing-snapshot` 52,
  `prompt-mismatch` Story 4). So there is nothing to send to the extractor leg; it stays owed.
- Fixed on the way: the J6d runner refused every real story (`GAME_LAYER_LOADING`) because its bundle never installed
  the game layer; `scripts/debug/lib/j6dReplayEntry.ts` now installs it (node:test case, mutant-checked).
- Census of judged keys in the real corpus (journal `judged.keys`, kind from the pinned story): rating 854, stated 75,
  choice 59, unknown 272 (story not archived). Confidences are archived only for keys that produced a delta (68 keys;
  rating 15 under 0.85, 26 at 0.85-0.9). Rating is the kind real play asks most; `typed.json` holds 2 rating rows.

**Verdict: no floor moved, no consumer built.**
- The fixture side passes x2 for all three kinds, but every frozen floor is below 0.8. The J6d replay can only replay
  keys the judge answered at 0.8+ (keys under the floor are dropped before the audit), so it cannot show judge/extractor
  agreement for the keys a lowered floor would add. F16 ("no floor moves on fixture rows alone") therefore blocks the
  move, whatever the extractor leg shows.

**Deviations.**
- The recorded `typed.json` golden is stale for 49 of 55 requests (the typed question wording changed after
  2026-09-19), so the tuning split was in effect the new tuning fixture plus 6 `typed.json` cases. The rule ran as
  declared.
- The grid's lowest point (0.5) was a predeclared bound; choice and stated were never probed below it.

**Gates.**
- `npx jest src/judge/typedKindFloors.test.ts`: 9/9 (recorded tuning reproduces the frozen floors; both held-out runs
  replay their exact requests and verdicts; empty answers are `insufficient`; the single floors equal production's
  `readTypedDeltas`; rule unit cases).
- `node --test scripts/debug/j6dReplay.test.mts`: 8/8.
- `npm run gates:quick`: green. Branch gates (plan 23 record 2026-10-14): `npm run gates -- --jobs=2 --no-storybook --skip=test` all green, jest `--maxWorkers=4` 722 suites / 8,307 tests, staged Storybook 136 / 817.

**Owed / owner questions.**
- To evidence a lowered floor in real play the audit must keep the judge's confidence (and decoded value) for every
  asked key, not only answered ones; or plan 12's option A live shadow. Either is a product change: owner decision.
- Real-corpus reconstruction refuses on Canon-lite facts that are not archived (592 of 710); archiving them, or a
  canon-free comparison, is plan 12's follow-up.
- The extractor leg (DeepSeek read model x2) once any real case rebuilds.

## CPU owed runs 2026-12-05 (v3.0 82, Claude)

- B4 live real-judge browser checks x2 per consumer + `assert-player-clean`: not run, waits for a model: the consumers (adversity, idle, tone, canon verify, warden notes) judge real replies.
- Independent J7.4/J7.5 rows and N7 intermediate levels: not run. TypeSafe-only and cheap once fixtures exist, but the non-template fixtures were never written; fixture authoring is the blocker, not CPU.
