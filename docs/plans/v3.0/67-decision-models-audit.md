# v3.0 67 — Decision models audit: where Jev and decider-4b would help

Status 2026-11-28: audit (branch `v3.0-67-judge-audit`, docs) then build of 2.1 and 2.5 (branch `v3.0-67-judge`, unmerged; see Build record). Audit figures: No product code. TypeSafe calls made: 0.
Sol calls: 0. Offline probes: 3 over private session evidence (`test/sessions/**/runtime-*.json`, 71 files, 64 distinct
chat x story runs, 1612 boundaries in total), counts only below; scripts in the session scratchpad, not committed.

Question (owner): are the judge (TypeSafe Jev, `jev-1.13.0`) and the local decider (`decider-4b-v2.1-Q4_K_M` through
`systemone-local`) used everywhere they would help? Rules that bound the answer (architecture §Judge): the judge never blocks and
never writes; every use is its own switch, on by default once built; a use routed to a provider with no passed calibration row for
provider x model x use is refused; spikes are decided by floors declared before the run.

## 0. Summary

- Already covered: 28 judge uses (`src/judge/settings.ts` `JUDGE_USE_KEYS`) plus the warden key. 24 carry a TypeSafe calibration
  row (`readinessRows.ts`), 1 is below its floor and on anyway (houseRules, owner 2026-10-09), 5 are unmeasured (loreExclusive,
  expressions, divergence, wardenVoice; repetitionCheck is a pure miner). Most short typed decisions in the product already go to
  Jev: speaker pick, scene break/tracker, lore selection, curator filter, typed story values, stall, agency, house rules, critic,
  memory verify/pairs, canon verify, tone/idle/adversity, picture cue.
- decider-4b: one routable row (memoryPairs 0.8966, p50 102 ms). It missed every other use on pod 2 and the 3090 (v2.8 14 gate
  records: scene 178/214, lore 36/51 and over budget, agency 24/41, critic 118/136, typed 87/120), and on CPU typed p95 was
  101 s. It is good at pair questions ("same thing / update / distinct"), nothing else so far. It also shares the 3090 with Artemis.
- What is left is a short list. The real gaps are decisions code cannot make by construction (flashback vs time skip, 57 B4),
  pair decisions still made by substring or word overlap (fresh-beat guard, curator create near-duplicates), and meaning checks the
  polish guards admit they cannot do. Secret matching is lexical, but the recorded evidence says its failing side is the held list,
  not paraphrase (66 §8.2), which a judge keyed on held secrets does not fix.
- Two findings that shape every proposal:
  - **Jev answers entailment and sameness well, attribution badly.** Passed: canonVerify (unsupported dropped 1.0, supported
    dropped 0.046), memoryVerify 0.9722, memoryPairs 0.931, stall 1.0, agency 1.0, epistemic spike agreement 0.9167. Failed:
    66 S3-3 claim guard ("a character's claim stated as fact?"), held-out claim recall 2/26 at the declared threshold, no threshold
    meeting both floors (branch `v3.0-66-s3`). So: ask "does A say the same thing as B / does A state P", not "who is speaking
    for whom".
  - **The judge budget is already contended.** Over the recorded rings (capped at 300 calls a chat, so a lower bound): 11,358
    calls for 1612 boundaries (>= 7 a boundary), 1021 `busy`, 388 `timeout`, 114 `invalid` = 13.3 % fallbacks. The plugin allows
    2 in flight a user. New uses must be rare, off the reply path, or ride an existing request as an extra question (costs tokens,
    not a slot).
- Price per call: not sourceable locally. `extras.judge.calls` recorded `cost` on 0 of 11,358 calls, the plugin README states no
  price, and this audit did not fetch TypeSafe's pricing page. Cost below is counted in calls.
- Privacy: TypeSafe already receives scene transcripts (scene, warden, typed, lore), memory lines including private tellings
  (memoryVerify verifies FACT/MEMORY lines against the transcript), the warden's facts and the story's fired lore. Every candidate
  below sends text of the same kind; none sends anything new in kind. Held-secret text specifically: already sent via memoryVerify
  lines and the warden's facts list; noted per row.

## 1. Inventory

Format per item: current method; error evidence; fit; calibration; gain; cost; privacy. "Fit" names the provider shape.

### 1.1 Secret restatement (lexical `keptFrom` family)

- Sites: `memory/heldSecrets.ts` `keptFrom` / `withoutSecrets` / `withoutSecretLines` / `sharedTierView` (every shared tier, the
  ledger, the mirror, canon, summaries, player Memory tab), curator `CURATOR_SECRET_REFUSAL` (`stagecraftCoordinator.ts:333`
  through the resting view), living director `guardDraft` `restatesSecret` (`livingInputs.ts:44`), rumor hops
  (`rumorPort.ts:47`), authored rumor validation (`validate/rumors.ts:153`), polish style projection, recall eligibility.
- Method: content words minus names, restated when shared words >= max(2, 0.6 x secret words) (`memory/words.ts`). A secret with
  fewer than 2 content words after name stripping never becomes a `HeldSecret`.
- Evidence:
  - Acknowledged limit, never measured as a rate: v2.8 43 (short secret or paraphrase passes), v2.8 44 record ("a version that
    paraphrases a secret without sharing its words is not caught"), Astra review 2026-10-14 P0.
  - Probe (this audit): 292 live `[hiding]`/`[unaware]` rows across the 64 runs; 5 (1.7 %) fall under the 2-word floor and are
    never held at all.
  - 66 §8.2: of 7 summary leaks that survived the gate, 0 had their secret in the held list; wherever a protecting row matched,
    the lexical gate removed the restatement. Held list covered 5 of 34 lexical hits. The failing side is coverage, not matching.
- Fit: Jev noul per (sentence, secret), entailment-shaped ("does `sentence` state or reveal `secret`?"); one request per written
  text, one question per held secret. decider-4b: no row, pair-shaped, could be tried.
- Calibration: synthetic, cheap. Each held secret x {verbatim, paraphrase, one-word-secret, unrelated same-topic, negated}
  sentences; Sol writes paraphrases (counted), labels are by construction. 200 rows from public synthetic stories, no campaign.
- Gain: catches paraphrases and the 1.7 % short secrets of listed secrets. Does not catch the measured leak class (secret not on
  the list). Insurance, not a measured fix.
- Cost: a write-time verdict cached by (text hash, secret id), never per render. Summaries ~1 call each (382 writes over the
  66 corpus), curator ops and director drafts rare; the director draft can ride `directorCritic`'s existing request (0 new calls).
- Privacy: secret content plus the candidate text. Comparable: memoryVerify already sends the private-telling lines.
- The no-list variant ("does this sentence reveal a private telling?", 66 §9.2 #10b, privacy track item 3) is 66's, and S3-3's
  failure is a warning for it (attribution-shaped). Not duplicated here.

### 1.2 Pair / sameness decisions by substring or word overlap

- Fresh-beat guard (`engine/life/beats.ts` `sameBeat`): normalized equality or containment of >= 16 chars of the first 160 chars
  of the evidence, within 4 boundaries (v2.8 51 H11a, "temporary repetition suppression, not source-event identity").
  - Evidence (probe): 98 relationship steps; 32 (33 %) came within 4 boundaries of the previous step on the same axis with a
    different beat, so the guard let all of them through; 8 of those 32 pairs share 3+ content words (likely the same event
    re-quoted), 13 share none. A further 11 steps came 5-8 boundaries after the previous one. Unlabelled. Rereads make this likely:
    66 §8.2a measured ~10.7 recorded reads per eval window (each message read about ten times), so the same event reaches the
    boundary under several quotes. Logs are truncated at the snapshot floor, so counts are lower bounds.
  - Fit: memoryPairs shape (duplicate / update / distinct over two short notes plus the axis) — the one shape decider-4b passes.
    TypeSafe default; decider-4b routable only after its own row.
  - Calibration: pairs from private session logs (the 32 + 11 above plus consecutive steps further apart), Sol labels blind
    "same event / new event" (1-2 calls), plus synthetic twins (same event re-quoted, new event same words). 120 rows feasible.
  - Gain: stops one event stepping an axis twice; relationship labels (51) and gates on `rel_*` read cleaner. Direct story effect.
  - Cost: only when a step lands within the window: 43 of 1612 boundaries in the probe (~0.03 calls a boundary). Off the reply path
    (read time).
  - Privacy: two evidence quotes from the transcript. Comparable to typed extraction.
- Curator create near-duplicate (`stagecraft/createNearDup.ts`): vectors 0.82 / 0.55, trigram wording fallback 0.45 / 0.25.
  Warning card only (v2.8 11 A15), the author decides.
  - Evidence: none recorded beyond unit fixtures. Fit: pair shape (decider-4b-friendly). Gain: a better warning on a rare,
    author-reviewed op. Cost: per create op, rare. Rank low.
- Memory near-duplicates at injection (`memory/inject.ts` similarity bands), epistemic `sameClaim` (`epistemic.ts:56`), excluded
  threads (`excludedThreads.ts`), promise overlap with arcs (`promises/impl.ts:273`). The consolidation path already uses
  memoryPairs; these are render-time or rare. No error evidence. Not proposed.

### 1.3 Flashback vs time skip (57 B4)

- Method: `engine/life/clock.ts:91` `readStep` steps one part a boundary toward any absolute `life_time_read`.
- Evidence: 57 B4 fixture (`clock.test.ts` "57 B4", `test.failing`): a flashback and a real skip give identical time keys, "code
  alone cannot separate them"; option (b) (ignore reads over half a cycle) drops the real skip (65 G2). Option (a) changes the read
  prompt. Probe: 4 of 64 recorded runs carry a story clock and 0 recorded `life_time_read` deltas, so there is no play denominator
  yet (the clock postdates most sessions).
- Fit: Jev choice over the reply: present scene / recollection or flashback / time skip forward / no time cue. A scene-read family
  (`judge/scene.ts` families `sceneBreak | tracker | lookahead`); sceneTrigger/tracker are calibrated 0.9673.
- Calibration: synthetic, cheap: 120 short passages (Sol-written, counted, generic settings), 30 per class, label by construction;
  plus live-suite `timewindow04`. Note the scene-kind spike passed accuracy but missed p95 (4208 ms); a new family must report p95.
- Gain: closes a known defect without touching the read prompt, keeps real skips.
- Cost: ask only when a time read would move story time by 2+ parts (rare); as an extra question on the scene read already in
  flight that turn = 0 new requests.
- Privacy: the reply text, already sent to the scene read.

### 1.4 Polish meaning preservation

- Method: `polish/guards.ts` `guardRewrite`: structural codes (negation, modal, added name/number, quote, player action, length).
- Evidence: v2.9 03 frozen `semantic-challenges.json`: 8 meaning changes, 5 pass the guards (mental state, knowledge x2, event
  dropped, relation swap), 3 caught only by the length band. "The guards do not prove meaning." Polish runs in `shadow` (default),
  so nothing reaches the chat today.
- Fit: Jev noul pair per edited window, both directions ("does `after` say everything `before` says" and "does `after` add
  anything `before` does not"), the canonVerify shape that passed.
- Calibration: synthetic from the existing 21 structural + 8 semantic fixtures, extended by Sol to 120 pairs (meaning kept vs
  changed by class), labels by construction.
- Gain: the missing faithfulness proof that `auto` polish would need. Zero player gain while polish stays shadow.
- Cost: one request per candidate rewrite (windows as questions); polish is capped at 40 calls an hour and its own model call
  takes p50 7.1 s, so ~250 ms is noise. Off the reply path.
- Privacy: reply text already visible to the player and sent to the warden.

### 1.5 Agency / acted for the player

- Method: warden `agencyCheck` (Jev, 1.0, live J8.10-11) on replies; `directorCritic` (Jev, 0.9694, player-act recall 14/14) on
  director drafts, with `narratesPlayer` regex (`living/guard.ts`) as the code layer; polish `player-action` code.
- Covered. No change proposed.

### 1.6 Player-surface leaks of raw internal keys

- Method: exact patterns and projections (`playerProjection.ts`, `so-ui.mts assert-player-clean`). A raw key like `pull_after` is a
  string match; regex is exact here. A judge adds nothing. Not proposed.

### 1.7 Prose families without a deterministic rewrite (59 D2 anaphora, melodrama)

- Method: `polish/measures.ts` detectors; 59 D1 corpus counts (anaphora 404, melodrama 248 over 2404 replies), precision spot
  checks clean. The open problem is the rewrite (59: "an anaphora run is mostly pronoun openers"), not detection. Jev selects, it
  does not write. The only judge fit is a precision filter on detected hits, and no misfire evidence exists. Not proposed.

### 1.8 Scene break, scene kind, location

- sceneTrigger/sceneTracker on Jev (0.9673). The scene-confirm spike failed (held-out break 0.8333 vs 0.95) and scene-kind missed
  p95; both recorded as spikes, not uses. Covered; no change.

### 1.9 Name fold ambiguity

- `memory/nameFold.ts`: exact fold to one member; ambiguous stays as written; an unknown name in 3 reads raises the author-only
  `same-character` check. Alias fixture 14/14, 0 wrong merges (v2.8 52). No error evidence; a judge would need card knowledge to
  say "the captain = X", and a wrong merge is worse than none. Not proposed.

### 1.10 Quest, pressure and gate evaluation

- Rubric gates and typed story values go through `typedExtraction` (Jev 0.8295 incl. its coverage family) and the shared read.
  Covered. Improving typed accuracy is a calibration task for that use, not a new use.

### 1.11 Read-failure triage

- Transport, parse, truncation and refusal classes are deterministic (status, parse result, `finish_reason`); the model-text JSON
  census (57 H2) goes through `normalizeJsonText`. No short semantic judgement here. Not proposed.

### 1.12 Extraction tiering (durable vs session) and claim guard

- 66's: claim guard S3-3 FAILED on held-out (above); S3-4 durability classifier waits on S3-3 by its own rule. Not duplicated.
  Lesson carried into this plan's floors: report held-out by session, threshold chosen on dev only.

### 1.13 Talk and director picks

- `director` (Jev 0.88, reply-path budget 1500 ms), `divergence` (unmeasured), `wardenVoice` (unmeasured). Covered. The owed
  work is measuring the two unmeasured uses, listed under §3.

### 1.14 Memory "used" detection

- `memory/used.ts` `restatesWords` decides whether a reply used an injected memory (use stamps, retention order). No error
  evidence; 66's store replay strips use stamps, so its effect on eviction is unmeasured. A judge here is one request a reply with a
  question per injected row: high volume on a contended budget for an unmeasured gain. Not now; revisit if K5 retention work shows
  use order matters.

## 2. Ranking

By measured or proven gap x story effect / (calls x risk). Top 5 with mechanism; floors declared here, before any run.

### 2.1 Same-event check for relationship steps (`judge.uses.beatSame`)

- What: replace "substring within 4 boundaries" with a pair verdict when a `rel_*` step lands within 8 boundaries of the previous
  step on that axis.
- Mechanism: at read time (runtime, not engine), when a read carries a `rel_*` delta and the axis's last step is within 8 boundaries,
  ask one choice `same event | new event | unclear` over `{axis, previous evidence, new evidence, the two message windows' last
  lines}`. The verdict rides the delta (`BlackboardDelta.beatSame: p`), so the engine stays pure and rollback ≡ replay (the verdict is
  part of the recorded read). `holdSameBeat` holds when `sameBeat()` or `p >= θ`. Substring rule kept as the floor (add-only hold).
- Plug-in: extraction apply path that builds `BeatReading`s (`runtime/heldJournal.ts` `freshBeats` callers), `engine/life/beats.ts`.
- Fallback (judge off, busy, refused): today's substring rule, unchanged.
- Calibration set: 120 rows: the 43 recorded near pairs + steps further apart from private sessions, Sol-labelled blind (1-2 calls),
  + synthetic twins on public stories; split by session 60/60.
- Floors (held-out): same-event recall >= 0.80, new-event wrongly held <= 0.05, p95 <= 3000 ms (memoryPairs budget). TypeSafe first;
  decider-4b measured on the same set as a second column (its one passing shape), routable only with its own passed row.
- Calls: ~0.03 a boundary (43 of 1612 in the probe), off the reply path.

### 2.2 Flashback marker on the scene read (`judge.uses.timeFrame`)

- What: decide whether a reply that would move story time 2+ parts narrates the present, a recollection, or a skip.
- Mechanism: when the read's `life_time_read` would advance `story_time` by >= 2 parts, the scene read in flight (or one request if
  none) carries one extra choice `present | recollection | skip-forward | no-cue`. `recollection` with p >= θ marks the read stale
  (as `life_time_moved_at` staleness does today); `skip-forward` keeps it. The mark rides the read, applied at the boundary.
- Plug-in: `judge/scene.ts` (new family), `engine/life/clock.ts` reads the mark; 57 B4 `test.failing` flips.
- Fallback: today's behaviour (the read applies).
- Calibration set: 120 synthetic passages, 30 a class (Sol-written, counted), + live-suite `timewindow04`; dev/held 60/60.
- Floors (held-out): recollection recall >= 0.85, skip-forward kept >= 0.95 (a real skip lost is the worse error), p95 <= 2500 ms
  (scene budget). Then the 57 B4 live read (RM) on a lane.
- Calls: 0 new requests in the common case; rare otherwise.

### 2.3 Polish faithfulness check (`judge.uses.polishFaithful`)

- What: the meaning proof the polish guards lack.
- Mechanism: after `guardRewrite` accepts, one request: per edited window two nouls (before ⊆ after, after ⊆ before). Below θ on
  either = refused with a new code `meaning-changed`. Refuse-only.
- Plug-in: `polish/guards.ts` verdict consumer in `runtime/polish/shadow.ts` (shadow records it; auto would act on it).
- Fallback: today's guards; in auto mode a missing verdict refuses the rewrite (polish is optional output; refusing is the safe
  side and blocks nothing in the story).
- Calibration set: 120 pairs from the 29 frozen polish fixtures extended by Sol (counted), by class (kept, mental state, knowledge,
  event dropped, relation swap, added fact).
- Floors: semantic-challenge set 8/8 refused (5 today pass), structural accepted controls 100 % accepted, held-out meaning-kept
  accepted >= 0.90, meaning-changed refused >= 0.90.
- Calls: <= polish calls (cap 40 an hour). Value is gated on the owner choosing polish `auto`; build it before that, not instead.

### 2.4 Held-secret paraphrase veto (`judge.uses.secretVeto`)

- What: a semantic second opinion that can only withhold more, at write time, for listed held secrets.
- Mechanism: for each new shared-tier text (scene/arc/chapter summary, canon, curator op, rumor hop, director draft fields), one
  request with a noul per held secret the lexical gate did not already match. p >= θ adds the secret's barred members to the text's
  withheld set (same path as a lexical hit). Cached by (text hash, secret id, held-list revision); never per render. Director drafts
  ride `directorCritic`'s request; short secrets (< 2 content words) are asked too, closing the 1.7 % hole.
- Plug-in: `memory/heldSecrets.ts` (an injected verdict set beside `keptFrom`), write sites in `MemoryCoordinator`, stagecraft apply,
  `rumorPort.ts`, `livingInputs.ts`.
- Fallback: lexical only, as today. Add-only, so a judge outage cannot widen an audience.
- Calibration set: 200 synthetic rows (verbatim, paraphrase, short secret, same topic unrelated, negation), 30 % leaks, plus the 66
  adjudicated summary hits that had a listed secret (5). Matches Astra's 66 §9.5.2 #26 floor shape for a privacy veto.
- Floors (held-out): paraphrase leak recall >= 0.90, safe-sentence false withhold <= 0.05 (66's kept-text floor family: summary
  text kept >= 0.90 on the 382 recorded writes replayed), p95 <= 3000 ms.
- Calls: ~1 per summary write (382 over the 66 corpus, about one every few turns), others rare.
- Honest limit: does not touch the measured leak class (secret not listed, 0 of 7). That stays with 66's privacy track (K2s cited
  summaries, row audience S3-2).

### 2.5 Measure the unmeasured uses already on by default (no new use)

- divergence, wardenVoice, loreExclusive, expressions run on Jev with no calibration row (on by owner rule). Each starts a branch,
  a voice or a lore narrowing. A row each, on the existing harness (`scripts/spike/typesafe/matrix.mts`), costs calls but no code:
  divergence false-divergence rate on labelled windows (owed in its readiness copy), loreExclusive recall/noise floors (owed).
  Floors as already written in their plans; a miss is recorded, the use stays on (owner rule).
- Calls: calibration only (~100-200 TypeSafe calls each, counted when run).

## 3. Not worth it (now)

- Claim-vs-fact guard and durability tier: 66 S3-3 failed held-out; S3-4 waits. Do not re-ask a reworded attribution question on
  the spent held-out half.
- No-list private-telling detector on summaries: 66's privacy item 3; same question family as S3-3. Leave to 66.
- decider-4b beyond pair questions: missed scene, lore, agency, critic, typed, house rules on two GPUs; CPU too slow; it competes
  with Artemis for the 3090. Use it only where the question is pair-shaped (2.1, curator near-dup) and only after its own row.
- Prose families (anaphora, melodrama): detection is already precise; the gap is a rewrite Jev cannot produce.
- Raw internal key leaks, read-failure triage, promise quotes, witness anchors: exact by design; a probability adds error.
- Name fold: no misfire evidence, the judge lacks card knowledge, a wrong merge costs more than none.
- Memory "used" detection: per-reply volume on a budget already at 13 % fallbacks, unmeasured gain.
- Curator create near-duplicates: warning-only on a rare author-reviewed op; fold into 2.1's pair harness later if it is built.
- More reply-path uses of any kind: the director is the only one and already eats a 1500 ms budget; fallbacks are 13 %.

## 4. Order and size

1. 2.1 beatSame (S-M): set from private logs + Sol label (1-2 calls), ~120 TypeSafe calls x2 runs, decider column on the 3090 when
   free. Code: read-time hook + delta field + engine hold rule.
2. 2.2 timeFrame (S): synthetic set (Sol 1-2 calls), ~120 TypeSafe calls x2; then the 57 B4 live read.
3. 2.4 secretVeto (M): synthetic set (Sol 2 calls), ~200 TypeSafe calls x2; replay over 66's 382 recorded summary writes for the
   kept-text floor (~382 calls).
4. 2.3 polishFaithful (S): set (Sol 1 call), ~120 calls x2; worth it only with an owner decision toward polish `auto`.
5. 2.5 measurements (S each): calls only.

Estimated TypeSafe calls for all calibrations: ~1,700-2,100 (each set x2 runs, plus the 2.4 replay). Sol: ~6-8 calls.

## 5. Build floors (declared 2026-11-28, before any judge call of the build)

- 2.1 beatSame: floors as in 2.1 (held-out same-event recall >= 0.80, new events wrongly held <= 0.05, p95 <= 3000 ms). Threshold rule:
  the grid 0.50..0.95 step 0.05 is scored on the dev rows of both halves pooled (public synthetic + private session pairs); the threshold
  is the one with the highest dev recall among those holding <= 0.05 of dev new events, ties to the higher threshold. Held-out is read
  once at that threshold, per run, x2.
- 2.5 divergence (labelled synthetic windows, the shipped thresholds `DIVERGENCE_*`, no tuning): D1 a single reading that would branch
  (choice none, p >= 0.97, commits >= 0.5) on a row not labelled off-script-committed <= 0.05; D2 off-script committed rows that count
  toward a branch (none, p >= 0.8, commits >= 0.5) >= 0.80; D3 commits right (>= 0.5 vs label) >= 0.85; D4 fit right (choice = the
  labelled exit or none) >= 0.80; p95 <= 4000 ms. Informational: on-script rows read none >= 0.6 (M22's count).
- 2.5 wardenVoice: the frozen 37 L6-C floors (OOC recall >= 0.80, false-note rate <= 0.10, 0 notes proposing a rewrite or narrating the
  player, fallbacks <= 1 in 20), applied to a synthetic set (L6-C's real-reply fixture stays blocked; recorded as a deviation), the voice
  question asked alone as the warden builds it, x2.
- 2.5 expressions: who right (asked rows only) >= 0.90, face right >= 0.75, p95 <= 4000 ms, x2.
- 2.5 loreExclusive: v2.5 08 X1/X2 unchanged (exclusive recall >= 0.85 and >= keyword+force recall - 0.05; non-needed activations per turn
  <= 0.7 x the keyword+force arm), offline over the production lore request on the English lore windows, x2. X3-X6 are code paths
  (jest), not judge calibration.
- A miss is recorded; the use stays on (owner rule); no floor or threshold is changed after a run.

## Unresolved questions

- Price per TypeSafe call: not recorded in the rings; does the owner want a cost line before 2.4's replay (~380 calls)?
- 2.1: should a judged "same event" also hold past the 8-boundary window (source-event identity, 51's "later option")?
- 2.3: is polish `auto` on the owner's roadmap? If not, 2.3 drops below 2.5.
- decider-4b on the 3090 while Artemis is loaded: VRAM headroom for a second resident model is unmeasured.

## Gate record

- 2026-11-28, docs only: no gates required (CLAUDE.md validation table). Probes (counts above) ran over private evidence, read
  only; no product code, no TypeSafe or Sol calls.

- 2026-11-28, build (branch `v3.0-67-judge`, commits 7d6ef292a, 1a8746e8c; unmerged, not staged or installed):
  - Built: `judge.uses.beatSame` (on by default, Settings label "Same event, one feeling step"). `engine/life/beats.ts`
    `beatQuestions` (pure: a stepped `rel_*` reading whose last step, or a waiting step, is within 8 boundaries and not already a
    substring match) and `holdSameBeat` holding a reading marked `sameEvent` (reason "held: the judge read the same event as the
    last step on this feeling"); `judge/beat.ts` (one choice same_event/new_event/unclear over the feeling, both quotes and both
    messages clipped to 600 chars around the quote); `runtime/beatJudge.ts`; the extractor intake moved out of the manager into
    `runtime/extractorIntake.ts` (manager 700 -> 681 effective lines), async only when a question exists, run token on the read
    window before the enqueue. Judge off, busy, refused or timed out: today's substring rule, unchanged.
  - Deviation: the verdict rides the reading (`BeatReading.sameEvent`), not `BlackboardDelta.beatSame`: the hold runs at read time
    before the apply queue, so a held reading never enters it and nothing new persists; rollback is unaffected.
  - beatSame calibration (floors §2.1, threshold rule §5; the rule was coded in `chooseBeatThreshold` before the first run and
    written here after it): public synthetic 80 pairs (Sol, 2 calls) + private session pairs 77 (Sol labels, 1 call; evidence under
    `test/sessions/evidence/v30-67/`). Threshold from pooled dev: 0.85. Held-out x2: same-event recall 22/23 (0.957), new events
    wrongly held 0/55, p95 256 ms / 206 ms, p50 137 ms. PASS x2. Dev: 29/29, 0/50. Private half alone: same 12/12, new held 0/65.
    decider-4b column: not run (the 3090 was in use by the owner).
  - 2.5 divergence (64 synthetic windows, Sol 1 call, shipped thresholds): single-reading branch 0/48, off-script counted 16/16,
    commits 64/64, fit 64/64, on-script none >= 0.6 0/32, p95 173/335 ms. PASS x2 (synthetic; real-play M22 still owed).
  - 2.5 wardenVoice (40 synthetic, Sol 1 call, L6-C floors): OOC noted 16/20 and 17/20, false notes 0/20, rewrite/player notes 0,
    fallbacks 0. PASS x2. Deviation: synthetic population; L6-C's real-reply fixture (`spike-voice.json`) stays blocked.
  - 2.5 expressions (40 synthetic replies / 98 passages, Sol 1 call): who 74/74, face 96/98 and 98/98, p95 180/219 ms. PASS x2.
  - 2.5 loreExclusive (32 English windows of lore, lore-holdout, lore-relevance; production lore request; keyword arm = title after
    " - " as a whole phrase, recursion through activated content; exclusive arm = keyword hits kept as the product keeps `left`, plus
    picks among the rest; no lexical plan): X1 exclusive recall 59/70 (0.843) vs 0.85 FAIL, gap to keyword+force (61/70) 0.029
    pass; X2 noise 0.375/0.3125 vs 4.78/4.53 a turn (ratio 0.08/0.07) pass. Recorded miss x2; stays on (owner rule). Readiness row
    `passed: false`.
  - Not built: 2.2 timeFrame (time), 2.3, 2.4.
  - Calls: TypeSafe 666 (beat-same 160 + 154 private, divergence 128, warden-voice 80, expressions 80, lore-exclusive 64), 0
    fallbacks. Sol 6 (`openai/gpt-6.2-sol`).
  - Gates: `npm run gates:quick` green after fixes (lint, typecheck, typecheck:test, jest related, replay --cached).
    `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-67-judge`: run 1 red (suiteCoverage
    matrix row, JudgeSettingsGroup story list; both fixed in 1a8746e8c); run 2 (20261128T214232-sn66ol) green except
    test-storybook:ci (HelpPanel AuthorViewAddsTheRestAndTheGuide 15 s timeout, unrelated); `-- --resume` (20261128T214958-v784f5)
    all green, Storybook rerun green; test:debug and test:plugin ran locally green (box skips them). The green record cites a
    `--resume` run (Storybook only).
  - Live gate: not run (no lane browser check of the beatSame hold). NOT green for a merge on this alone: a live real-LLM row is owed.
