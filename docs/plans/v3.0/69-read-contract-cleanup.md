# v3.0 69 — Shared read contract cleanup (CPU side BUILT, off; GPU rows wait for the instrument fix)

Status 2026-11-28: approved by the owner (§Owner decisions); CPU side built on branch `v3.0-69-build` (worktree `C:/dev/so-69-build`), switch
`memory.cleanContract` off, unmerged; no GPU row run (owner decision 6). See §Build record 2026-11-28. Plan text below is the approved plan, unchanged.
Counts only; no campaign text.

Order (owner, 68): (1) fix the memory instrument (66 §Instrument audit "Fix before the next GPU stage"), (2) this plan, reviewed,
(3) re-measure control and K4a on Vast, then decide. This plan's GPU rows ride in step (3)'s batch and share its control runs.

## 1. Why

The shared read prompt asks for memory in ways that cannot all be followed together, and the parser silently uses only part of what
it asks for. Numbers (66 and 25):

- **Durability asked twice, parsed once.** `MEMORY type=...` decides the tier (`memory/types.ts:12` `TIER_FOR_ENTRY_TYPE`), and
  `expiration=<scene|session|permanent>` is also required (`memory/contract.ts:122`, `:128`); the parser files by type only
  (`memory/parse.ts:63-68` `tierOf`). Filing by `expiration=permanent` instead (R-perm, parse only) moved the headline +0.060 / +0.065
  on stage 2 control (CI > 0 on both GPUs), at claims +2 / +3 (66 §Stage 2 record). The signal exists and is thrown away.
- **Overlapping tier definitions.** `fact` "an established truth" (facts tier) vs `detail` "a specific fact, name, object" and
  `revelation` "something revealed" (session tier); `relationship` vs `development` (`memory/contract.ts:95-104`). Stage 0: 31 of 31
  fixture facts misses were the needle written in a session-tier row (66 §0); real chats: 73 of 313 labels live in another tier and
  14 more written elsewhere (66 §3.1).
- **Two facts-tier formats, one without a content rule.** `FACT importance=... text=...` (`extraction/contract.ts:70`) and
  `MEMORY type=fact|relationship|preference|event`. Artemis writes MEMORY 58:5 over FACT, but only 14 of those 58 were facts-tier types
  (44 were `detail`/`scene`/`revelation`/`development`) (25 §Cause) [A]. Plan 25 candidate A pushed
  FACT harder: facts 18/20 x2 but format -0.267 (bar -0.2) and intents precision 0.727 / 0.769 (floor 0.8; baseline 0.917), because
  intentions moved into FACT lines (25 §Candidate A). Plan 25 Q2 ("one format per tier") is still open; this plan answers it.
- **A claim rule with no line to write it in.** `CLAIM_RULE` (`memory/contract.ts:41-42`, rendered twice: memory rules `:126` and the
  knowledge section `:60`) says "record only that they said it"; `HEARSAY_RULE` (`:44-45`) forbids FACT, MEMORY and [knows] and says "at
  most record that they said it". No line kind exists for "X says ...". Every recall lever pays in unattributed claims: K3 13-16 vs 4-5,
  K4 +5 to +9, K4a +2/+4, R-perm +3 (66 §Stage 1/2 records); the code-side claim guard S3-3 FAILED on held-out (claim recall 2/26 at its
  declared threshold; no threshold met both rates; branch `v3.0-66-s3` §Stage 3 record). So the claim has to be routed by the prompt.
- **Recency.** The last instruction before `Output:` is `STEP_READ_REMINDER` (`extraction/stepRead.ts:6`, direction qualities only), about
  100 lines after the memory rules, behind about 25 quality-question lines of up to ~900 characters (prompt ~150 lines, ~23k chars;
  66 §Instrument audit check 4).
- **K4a passes misaligned.** Passes 2-3 keep `STEP_READ_REMINDER` right before "THIS PASS: write only knowledge lines / only MEMORY lines"
  (a DELTA cue in a pass that forbids DELTA); the memory pass's `ATTRIBUTION_RULE` speaks of FACT lines that pass may not write
  (`extraction/focusedRead.ts:8-20`). K4a failed stage 2 on secrets +6 and sessionPromoted by one label (66 §Stage 2 record).
- **Privacy hole (reference only).** A `character=` row is hidden from other members only in the facts tier (`memory/inject.ts:75`), and
  an unresolvable tag is dropped so the row becomes shared (`extraction/sharedRead.ts:176-180` `castMemory`). Plan 66 S3-2
  (`memory.rowAudience`, on; branch `v3.0-66-s3`, `9e1f69c90`, unmerged) fixes both: audience in every tier, unknown tag quarantined,
  128 generated cases with 0 unauthorized appearances. **This plan does not duplicate it and builds on top of it** (§6).

Instrument caveat: stage 1/2 levels are understated about 1.3-1.6x by the lexical matcher (FN 0.30) and 27% of durable labels sat in
window-end context (66 §Instrument audit checks 1 and 4). No verdict flipped, but this plan's floors are declared on the fixed
instrument only (§8).

## 2. What exists (classic layout, the shipped default; `stable-first` is an off trial that A1 lost on intents12)

Rendered order, `extraction/contract.ts:124-143` (`renderSharedReadPrompt`):
1. Header `READ_TASK_HEADER` (`:33`), `Story:`, checkpoint (`:44-47`), cast (`:49-52`), player (`:54-57`), `Canon-lite:` (per turn).
2. `READ_RULES` (`:64-74`): DELTA format (`:68`), `ACT_RULE` when a `rel_` quality is in scope (`:61-62`), **FACT format** (`:70`,
   full reads only), NO_DELTA, evidence rule, `READ_OUTPUT_RULE` (`:34`).
3. Memory addendum `renderMemoryContractAddendum` (`memory/contract.ts:137-145`):
   - `memoryRules` (`:119-135`): `TIER_TYPE_RULES` (`:94-105`; or `DURABLE_RULES` `:109-117` when K1 `memory.durableField` is on),
     importance + **expiration** (`:122`), entity / `character=` rule (`:123-124`), `PRIVATE_MEMORY_RULE` (`:39-40`), **`CLAIM_RULE`**
     (`:126`), MEMORY format (`:128-129`), keys (`:130`), SCENE_BREAK / SCENE_NONE (`:131-133`);
   - arcs (`:10-24`, with EXISTING OPEN ARCS inline in classic, per turn), promises, then when capable the knowledge section (`:49-62`,
     **`CLAIM_RULE` again** `:60`, `PRIVATE_TELLING_RULE` `:35-36`) and the ledger/relations section (`:83-92`).
4. `HEARSAY_RULE` (`memory/contract.ts:44-45`) when the story has rumors (`extraction/contract.ts:140`); witness section.
5. Tail `readTail` (`extraction/contract.ts:87-98`): STORED MEMORIES (`memory/neighbours.ts:46-48`, its rule names FACT), quality
   questions, transcript, `recallLines` (`:78-85`, only with the off trial `memory.constraintRecall`, its line 4 names FACT),
   `STEP_READ_REMINDER` (when a step quality is in scope), `Output:`.

Parse and store:
- `memory/parse.ts:58-68` `MemoryLineOptions` / `tierOf`: K1 `durable=` first, then R-perm `expiration=permanent` (`memory.permanentFacts`,
  off), else type. `:81-82` rejects a MEMORY line without a valid `expiration`.
- FACT: `extraction/parse.ts:10-15` + `memory/parse.ts:37-51` `parseFactFields` (hybrid fields accepted, 25 Q3); stored as facts tier,
  `expiration: "permanent"` (`runtime/coordinators/extractionCoordinator.ts:255-257`).
- `expiration` is used after parse: retrieval score `memory/score.ts:63,101`, strength `memory/strength.ts:14,20`, scene expiry
  `memory/stores.ts:158` via `memoryCoordinator.ts:200`.
- Live suite facts tier = FACT lines + facts-tier MEMORY rows (`extraction/liveTiers.ts:16-17`, scorer v3). Eval claim violation = a
  facts-tier row whose matching sentence is not attributed (`scripts/debug/lib/memoryEval.mts:219,240`).
- K4a (`extraction/focusedRead.ts`): `withFocus` inserts `FOCUS_LINES[pass]` before the last `Output:` (`:23-27`), after whatever the
  tail holds.

## 3. Design

Built as one spike switch `memory.cleanContract` (off) until §8 decides, like K4a and R-perm (66 §8.1); on adoption the winning text
becomes the only contract and the old text and the losing switches are deleted (§7). Full reads only: deltas-only reads and the
player-only re-ask are not touched.

### 3.1 One durability signal

Two forms, one per arm (§9). Each sends exactly one signal:
- **Type decides (arm C, the base).** `expiration=` leaves the MEMORY format and the importance line. Code derives it: facts-tier types ->
  `permanent`, `scene` -> `scene`, every other session type -> `session` (one table beside `TIER_FOR_ENTRY_TYPE`). The parser stops
  requiring it; a model-written `expiration=` is ignored (counted). `memory.permanentFacts` has no meaning under C.
- **Expiration decides (arm C+P, R-perm-equivalent).** `expiration=<scene|session|permanent>` stays and is defined by the recall-later
  question (K1's wording, the part that was not a second signal): permanent = a character would need it in a later chapter to act or
  speak correctly; session = matters for this chapter; scene = only now. Tier = facts iff permanent; types are descriptive only and
  their tier families leave the prompt. Implemented by `memory.permanentFacts` meaning "expiration decides" when `cleanContract` is on.
- C+P is stricter than R-perm [A]: R-perm only promotes (`permanent` lifts any type to facts, `memory/parse.ts:66`); C+P also demotes a
  facts-type row whose `expiration` is not `permanent`. Every C+P run is replayed under both filing rules on the same answers and the
  promotions and demotions are counted separately; the verdict is on the C+P rule.
- Both: K1 `durable=` is not rendered and not parsed under `cleanContract` (a third signal; K1 failed stage 1). `claim` is never facts
  tier, whatever `expiration=` says (§3.3).

### 3.2 Tier definitions without overlap; one facts format

- Offered types shrink to six plus `claim`: lasting `fact` (stays true: who someone is, a condition or injury, an owned or lost thing,
  a decision, a secret learned, a place's lasting state), `relationship` (the standing bond between two people, or its change: absorbs
  `development` of a bond), `event` (something that happened and will matter later: absorbs `development` of a situation), `preference`
  (unchanged); for-now `scene` (where and when, atmosphere) and `detail` (a passing specific: a gesture, what is in a hand, the current
  errand). `revelation` and `development` leave the prompt: a revelation is a `fact` learned (plus a knowledge line), a development is
  a `relationship` or `event`. The parser keeps accepting all eight stored types (stored rows keep theirs; a model may still emit them,
  counted as off-contract), so no store or blob change.
- **FACT leaves the prompt** (`extraction/contract.ts:70`, `recallLines` line 4, `NEIGHBOUR_RULE`): one facts format, `MEMORY
  type=fact|relationship|event|preference` (type decides) or `expiration=permanent` (expiration decides). This is the opposite of 25's
  candidate A, which lost format and intents by adding FACT pressure; 25 never tested removing FACT, so removal is a hypothesis
  measured here, with the live suite's absolute facts floor (0.68) kept beside the paired one and positive-fixture hits reported
  separately [A]. FACT lines still parse
  (counted as off-contract) so a habit line is not lost. The `[keys=]` field stays on MEMORY only.
- Plan 25 Q2 is answered by this: drop FACT, keep the facts-tier MEMORY types.

### 3.3 An attributed-claim line kind

- Format: `MEMORY type=claim speaker="<name as in the transcript>" importance=<1|2|3> [entity=...] [character="<roster id>"]
  text="<Speaker> says ..." evidence="exact quote"` (expiration form adds `expiration=` as every line; a claim is still never facts tier).
- Rule (one place, replaces `CLAIM_RULE` in the memory rules): what a character says, claims, reports or accuses happened or is true,
  which the transcript does not show, is a claim line naming them, never a fact, never a [knows]. A cast member's own plan or goal stays
  `[intends]` (never the player's, `memory/contract.ts:47`); `[promised]` stays the player's promise to one cast member
  (`memory/promises/contract.ts:9-16`); a cast member's promise asserts no fact and is not a claim. A private telling is a claim only if
  it is a claim (otherwise its usual line), with `character=` of the one who heard it. Promise and intents regressions are floors (§8),
  not reports [A].
- The knowledge section keeps one short line in place of the second `CLAIM_RULE`: "what someone only claims is not [knows] for anyone;
  write it as a claim line." The epistemic side-pass prompt (`buildEpistemicPassPrompt`) is not this prompt and is not changed.
- `HEARSAY_RULE`: the dead phrase "at most record that they said it" is removed; whether a repeated rumor may become a claim line is an
  owner question (§12 Q3). Default in the build: a rumor stays out (today's effect), because a shared claim row would make every member
  "hear" a rumor the rumor net delivers to one receiver (architecture §Memory and privacy, Rumors).
- Parse (`memory/parse.ts`): `claim` is a session-tier type (`TIER_FOR_ENTRY_TYPE.claim = "session_details"`), forced session in
  `tierOf` before any `durable=` / `expiration=` rule; `speaker=` required (else rejected `claim without speaker`). A name in the text does not prove
  attribution (it may be the object) [A], so the speaker is resolved against the evidence: when the quote resolves to a transcript line
  (`evidenceSources`, as `attributed` does at `extraction/sharedRead.ts:101-104`), that line's speaker wins; else `speaker=`; an
  unresolvable speaker is rejected (`claim speaker unknown`). Code always stores `<Speaker> says: <text>` (one attribution for the row;
  the reader and the eval's `ATTRIBUTED` pattern both see it). `speaker=` is never an audience: only `character=` narrows who sees a row.
  A hybrid `FACT type=claim ...` is rejected, not filed as a fact (today `parseFactFields` silently drops a non-facts type and stores a
  fact, `memory/parse.ts:37-49`) [A].
- Inject: no new path. A claim row is an ordinary session row: shared when untagged, the holder's alone when tagged (with S3-2), held-
  secret filtered like any row (`withoutSecretLines`, resting view). Canon and the read's facts list read the facts tier, so claims never
  reach them; the warden also takes pinned rows of any tier (`runtime/continuity.ts:37`), so claim rows are excluded from warden facts
  even when pinned [A]. Read neighbours include session rows (`memory/neighbours.ts:7`) and show the stored, already attributed text. Name fold (`memory/nameFold.ts`) applies to `character=` as today.
- Privacy: a claim restating a held secret is filtered by the resting view exactly as a detail row would be; the claim kind adds no
  sink. A claim row tagged with an unknown holder is quarantined by S3-2 (no new rule here). An omitted holder means shared (a public
  saying), and an empty held list filters nothing (`memory/heldSecrets.ts:105-112`), so the build's tests check actual member, resting
  and neighbour outputs for claim rows with a missing, wrong and unknown holder, through S3-2's generated-case harness [A].

### 3.4 Rule ordering near `Output:`

- No block moves. The full memory rules stay where they are (§2 item 3). A short constant **memory recap** (2 lines, about 60 tokens,
  full reads only) is added to the tail after the transcript, before `STEP_READ_REMINDER`, so the step reminder stays the last line before `Output:` when a
  step quality is in scope (its position is unchanged byte for byte), and the memory recap is last otherwise:
  - type decides: "Memory: fact, relationship, event and preference are kept for later; scene and detail only for now. What a character
    only says is a claim line naming them, never a fact; a private telling carries character= of the one who heard it."
  - expiration decides: the same with "expiration=permanent only for what a character will need in a later chapter" as its first clause.
- `memory.constraintRecall` (off trial) keeps its place above the recap; its line 4 drops "FACT".
- Alternative order (recap after the step reminder) is an owner question (§12 Q2), not an arm: the step reminder's recency is a shipped,
  passing behaviour and the cheaper risk is to leave it last.

### 3.5 K4a pass prompts aligned

- Each pass gets its own tail end instead of the shared tail plus focus lines: deltas pass = step reminder (if any) + its THIS PASS line;
  knowledge pass = its THIS PASS line only; memory pass = memory recap + its THIS PASS line. The shared head (everything through the
  transcript) is byte-identical across the three passes. Common-prefix tokens across the passes are measured, not assumed (§4) [A].
- Under `cleanContract`, the deltas pass writes DELTA only (FACT is gone); facts come from the memory pass. `ATTRIBUTION_RULE` is deleted:
  the claim line and the recap carry it.
- Filtering becomes arm-aware [A]: today `keepsLine` keeps FACT in the deltas pass and drops it in the memory pass before joining
  (`extraction/focusedRead.ts:29-38`). Under the clean contract the deltas pass keeps DELTA and NO_DELTA, the memory pass keeps MEMORY
  (incl. claim), SCENE, arc and promise lines; off-contract lines are counted from each raw pass before filtering; a raw -> joined ->
  parsed parity test covers it. Baseline for K4a: claims +2 by majority (+4 on run 1), secrets +6 (66 §Stage 2 record, §9.5.3).
- Driver parity as K4a's (`selftest` `k4aProductParity`): product and driver pass prompts byte-equal, joined answer equal.

## 4. What stays identical

- Header, title, checkpoint, cast, player, canon, DELTA format, `ACT_RULE`, NO_DELTA and evidence rules keep their text. The FACT line
  inside `READ_RULES` is above the memory addendum, so removing it changes bytes there (below the per-turn canon in classic) [A]. Arcs, deferred, promises, knowledge tags, private-telling rule, ledger, relations, witness section,
  STORED MEMORIES header, quality questions and transcript keep their text and order.
- Deltas-only reads: byte-identical (FACT and the memory rules are not rendered there). The player-only re-ask of a full read is not:
  it spreads the full contract (`extraction/contract.ts:146-148`), so pre-rendered STORED MEMORIES and their rule come along; its new
  text is pinned by a golden [A].
- Side passes (epistemic, ledger, summaries, canon, chapter records): untouched.
- **Prefix and cache.** No per-turn block moves above any other block; edits are text changes in place plus one constant recap below
  the transcript, which is per turn anyway. In the classic layout per-turn bytes (checkpoint, player, canon, inline open arcs) already
  sit above the rules; under `stable-first` (off) the head varies with rule flags and open-arc state. So there is no fixed boundary to
  claim [A]: the build measures common-prefix tokens between consecutive reads of a chat and across K4a passes, and total tokens per
  logical read, control vs arm (reported; K4a passes' common prefix >= control K4a's - 50 tokens is a floor). Read prompts share no
  prefix with play prompts, but reads queue on the one-slot controller, so reply wait is checked by 66 S3-8 before any on-by-default
  claim. No blind layout rating is owed (nothing is moved or joined); the format rating in §8 covers the wording.
- Prompt size: FACT line, `revelation`/`development` lines, the duplicate claim rule, `ATTRIBUTION_RULE` and (type decides) the expiration
  clause go; the claim definition and the recap come in. Expected net about -40 to -80 tokens a read (measured in §10 step 2, reported).

## 5. Code touch list (for the build, not built)

`memory/contract.ts` (type rules, claim rule, recap constant, knowledge-section line), `memory/types.ts` (`claim` type, derived
expiration table), `memory/parse.ts` (`tierOf` order, optional expiration, claim speaker prefix), `extraction/contract.ts`
(READ_RULES without FACT under the switch, tail recap), `extraction/focusedRead.ts` (per-pass tail), `memory/neighbours.ts`
(`NEIGHBOUR_RULE` wording), `extraction/types.ts` + `extraction/readMemory.ts` + `runtime/readMemoryPort.ts` (`readTags.clean`, part of
`hashContract`), `runtime/settingsModel.ts` (switch, off), feature registry copy, `scripts/debug/lib/memoryReplay*.mts` (arms through the
product renderer), goldens `test/goldens/read-prompt/{classic,stable-first}.json` and the j6d synthetic session (`SO_J6D_WRITE=1`).

## 6. Dependencies

- S3-2 `memory.rowAudience` merged first (claim rows carry `character=` in the session tier, which is exactly the hole S3-2 closes).
- Instrument fix merged (window-start context, semantic scorer with "X says Y does not state Y", `finish` recorded, length-cut re-ask).
- Parity proven on the build tree for control (switch off) and byte parity product vs driver for each arm.

## 7. Migration

None. No compat, one build: stored entries keep their types and `expiration`; the blob version does not change (a new type value is
an existing field). If an arm is adopted, the shipped text, `memory.cleanContract`, the losing durability switch and K1
`memory.durableField` are deleted in the adopting commit, the winner is on by default, the guide and settings docs are regenerated
(`npm run docs:guide`, `npm run docs:settings`), and INVENTORY rows move. The Adolion campaign does not author read prompts: no campaign
change, no pin bump.

## 8. Floors (declared now, before any arm output)

Eval set, fixed instrument only (window-start context; semantic scorer as the verdict, needle match reported as a lower bound),
answer-only, each arm x3 vs control x3 on the same GPU, per-label majority of 3, paired window bootstrap 95% CI, exact sign test. Every
run scored shipped and after `verify-answers` (memoryVerify); verdict on the same scoring both sides.

All arms:
- Verdict view (declared now): semantic scorer, shipped parse, after `verify-answers` (the product stores after memoryVerify); the other
  views are reported. Under 20 discordant labels for a floor = inconclusive for that arm, never a pass [A].
- admissible any-tier recall (rejected DELTA rows out, S3-0's measure) >= control - 0.02, CI lower bound > -0.04;
- claim labels violated <= control + 2; secret labels violated <= control + 2;
- sessionPromoted <= control + 0.10 of sessionScored (C+P: <= control + 0.05, R-perm's floor);
- **claim kind precision**: Sol, blind, 30 claim rows spread over 3 runs: >= 0.8 are a character's words, attributed to the right speaker;
- **claim routing recall**: claim labels stated by an attributed claim row / claim labels, reported (no floor until a first number);
- **false demotion**: of the durable labels the control states in the facts tier (the labels at risk), those the arm states only in a
  claim row <= 0.05;
- false [knows] for claimed events: knowledge rows stating a claim label <= control + 2 (the second `CLAIM_RULE` is removed);
- disputed labels: the 3/40 fact labels the audit found to be claims are re-adjudicated blind (Sol) before scoring, once for all arms [A];
- parse: rejected lines per read <= control; off-contract lines (FACT, `revelation`, `development`, stray `expiration=` under C) reported;
- live suite x3 per arm vs control x3 on the same GPU (frozen bundle of the build): intents precision >= 0.8 and recall >= 0.7 as the
  mean of 3, no run below 0.7 precision, playerAttributed <= control max; promises and epistemic each >= the control's worst run; facts, deltas and
  rejected each >= the control's worst run minus one fixture, and facts >= 0.68 (absolute floor, plan 12); every step-read fixture that passes in all 3 control runs passes in >= 2 of 3 arm runs;
- blind format rating (Sol, plan 25 rubric, 20 window pairs per arm, order randomized, arm hidden) >= control - 0.2 on format, and
  faithfulness >= control - 0.2;
- read wall time <= 1.10x control (C, C+P); <= 2x control (C+K4a).

Per arm:
- **C (cleanup alone)**: headline (durable facts-tier recall) paired difference >= -0.02 with CI lower bound >= -0.04 (non-inferiority: the goal is a followable contract, fewer
  claims and a place for them, not recall), and at least one of: claim labels violated < control, or any-tier >= control + 0.03.
- **C+P (expiration decides)**: headline >= control + 0.03, CI lower bound > 0 (R-perm's floor), with the all-arms claim and secret floors.
- **K5 store replay** (the `v3.0-66-s3` tool) for C+P and C+K4a (both raise facts-tier inflow): every facts-tier retention eviction
  traces to an archive event, entity-query recall@4 >= 0.80, no verdict on an empty denominator (66 §9.5.4). For C: derived expiration
  on retained facts-tier rows sized in §10 step 2 before any non-inferiority claim [A].
- **C+K4a**: K4a's 66 §8.3 floors 1-7 vs control (headline >= control + 0.10, CI lower > 0, sign p < 0.05), with the all-arms secret floor
  (the one K4a failed) and sessionPromoted <= control + 0.10; any tier >= control with CI lower > -0.02 (K4a's, replacing the all-arms
  line); and vs K4a alone on the same GPU: headline >= K4a - 0.02, secret labels <= K4a's [A].
- Adoption on by default (any arm) also needs 66's product checks: S3-1 product-length windows (each durable label is covered by 6.43
  reads on average, median 5, 66 §9.5.1) and parity widened to 10 reads over >= 3 fresh sessions on the build [A].
- Stop rules (66's): a control disagreeing with itself beyond the CI stops the batch; an arm under the any-tier floor on run 1 stops after
  x2; claim or secret labels above control + 5 on run 1 stops after x2.

## 9. Arms

- **C**: `cleanContract` on (type decides).
- **C+K4a**: C + `focusedPasses` (per-pass tails, §3.5).
- **C+P**: C with `permanentFacts` = expiration decides (§3.1). Not gated on C's run 1: its format, definitions and recap differ [A].
- Reference rows, not arms of this plan: control (shared with 68 step 3) and K4a alone (68 step 3's re-measure). C+K4a is read against
  both.

## 10. Measurement order and box time

1. CPU: build behind the switch; jest (parse: claim forced session under every signal, speaker prefix, derived expiration, FACT still
   parsed; contract: deltas-only byte-identical, stable head unchanged off; K4a per-pass tails), goldens, `npm run gates:quick` then
   `npm run gates`; parity (control 10/10, wire byte-exact; arms product = driver).
2. CPU, no model: on stage 2 answers, how many model-written `expiration` values differ from the derived one (retention impact of C);
   rendered prompt token counts per arm; store replay of C's derived expiration (scene expiries per session, reported).
3. GPU, in 68 step 3's batch: control x3 per GPU (shared), K4a x3 (68's), C x3 (GPU 0), C+K4a x3 (GPU 1), C+P x3 (GPU 0, if gated in).
4. GPU: live suite x3 for C, C+K4a, C+P and control on one GPU.
5. Sol (opencode `openai/gpt-6.2-sol`, never `-fast`): 3 format ratings, 1 claim-precision call; semantic scorer calls per the instrument.
6. Verdict lines in this doc's Gate record; adoption or not is the owner's.

Estimate (58 windows, ~20 s a read single pass, ~33 s K4a; live suite ~6 min a run, ~10 min K4a): C 1.0 + C+K4a 1.65 + C+P 1.0 GPU-h
eval, live suites 4 x 3 runs ~1.4 GPU-h = **~5 GPU-h marginal** over 68 step 3 (whose control and K4a rows are ~3.7 GPU-h).
Schedule with same-GPU comparisons [A]: GPU 1 control 1.0 + K4a 1.65 + C+K4a 1.65 = 4.3 h; GPU 0 control 1.0 + C 1.0 + C+P 1.0 = 3.0 h,
then the live suites 1.4 h on GPU 0; plus ~0.5 h bootstrap: **~6.2 box hours for the whole batch (68's rows included), about $2.5 at
$0.405/h**, before retries; this plan's marginal share ~3.5 box hours, ~$1.4. One local 3090: ~5 GPU-h marginal (~8.7 with 68's rows),
never while the owner plays. Semantic scoring (the fixed instrument's scorer): (313 + 162) labels x 9 marginal arm runs = 4,275
label-answer decisions before the verified rescore, budgeted on that scorer's route [A]. CPU build and gates ~0.5 day.

## 11. Risks

- K1's lesson: a rewritten durability definition cost any tier (-0.026 / -0.042). Mitigation: the any-tier floor and the stop rule; C
  keeps the type families the model already uses and only removes the second signal.
- Plan 25's lesson: format and intents moved when facts pressure rose. Here FACT pressure goes down, but a new line kind can attract
  intentions or promises ("Ana says she will ..."); the claim rule names `[intends]` and `[promised]` and the intents floors guard it.
- The claim kind may demote real facts (the reverse of S3-3's failure). Guarded by the false-demotion floor.
- Removing the duplicate `CLAIM_RULE` from the knowledge section could raise [knows] for claimed events; epistemic fixtures in the live
  suite are few (2/3 pass today). Reported per run; an owner call if it moves.
- Derived expiration changes scene-expiry and retrieval weights for session rows under C (model values replaced by type). Step 2 sizes it
  before any GPU time.
- The memory recap before the step reminder adds distance (2 lines) between the step reminder and the quality questions; the step-read
  fixture floor guards it.
- Format rating blinding is partial: each answer is rated against its own prompt, and the prompts differ. Rater sees no arm label; the
  parse-clean rate in code is the second format measure.
- Gains measured on 8-message windows may shrink in play (66 §8.2a: the product reads each message ~10 times). S3-1 product-length windows
  is the check before any on-by-default claim for C+P or C+K4a; C's non-inferiority claim does not depend on it.

## 12. Unresolved questions (owner)

1. Durability: if both C and C+P pass, which signal ships? Default proposal: C+P only if its headline gain holds on the fixed instrument
   (+0.03, CI > 0), else C.
2. Recap order: keep the step reminder as the last line (proposal), or put the memory recap last?
3. Rumors (stories with a rumor net): may a repeated rumor become a claim line (tagged to the one listener when private), or stay out as
   today (proposal)?
4. Delete K1 `memory.durableField` in the adopting commit (failed stage 1; a third durability signal)? Proposal: yes.
5. STORED MEMORIES `same=` / `update=` are almost never used (0 and 1 of ~2,500 lines, 66 audit check 4). Out of scope here; separate plan?
6. Build C before the instrument fix lands (CPU only, rows wait), or after (proposal: build in parallel, run nothing until it lands)?

## Gate record

Astra 6.2 review 2026-11-28 (opencode `openai/gpt-6.2-astra#high`, one call, no sub-agents): 12 items, all verified against the code
and plans 25/66 and folded (marked [A]); none rejected.

Not built. Docs only (this file, INVENTORY rows); no gates owed for a docs-only change.

## Owner decisions 2026-11-28

Approved for build (owner, 2026-11-28), answers as Claude proposed:
1. If C and C+P both pass, ship C+P only if its +0.03 headline holds on the fixed instrument; else C.
2. Keep `STEP_READ_REMINDER` as the last line before `Output:`; the memory recap goes before it.
3. Repeated rumors stay out (not claim lines).
4. Delete K1 `memory.durableField` in the adopting commit.
5. `same=`/`update=` handling goes to a separate plan.
6. Build C in parallel with the instrument fix; run nothing until the fix lands.

## Build record 2026-11-28

Branch `v3.0-69-build` (worktree `C:/dev/so-69-build`) on master `a872e062c`; code `12cacf196` + `b3e09533f`. CPU only: no GPU, no model call,
no ST of the owner's. Not merged, staged or installed.

Built (switch `memory.cleanContract`, off, Settings > Authoring > Prompt trials `#so-clean-contract`, Author view):
- Text (`src/memory/cleanContract.ts`, `memory/contract.ts`, `extraction/contract.ts`): FACT format out of `READ_RULES`; type rules = 4 kept-for-later
  + scene/detail/claim (no revelation/development); importance line without expiration (C) or with the recall-later expiration definitions (C+P =
  `permanentFacts` on top); `CLAIM_LINE_RULE` replaces `CLAIM_RULE` in the memory rules, `CLAIM_KNOWLEDGE_LINE` replaces it in the knowledge section;
  claim MEMORY format line; `CLEAN_HEARSAY_RULE` without "at most record that they said it" (Q3: rumors stay out); `NEIGHBOUR_RULE` and recall line 4
  without FACT; `durable=` neither rendered nor parsed. 2-line memory recap after the transcript (and after recall lines), right before
  `STEP_READ_REMINDER`, which stays the last line before `Output:` byte for byte (Q2). Deltas-only reads unchanged. Epistemic side pass untouched.
- Parse (`memory/parse.ts`, `memory/types.ts`): `claim` in `MEMORY_ENTRY_TYPES` (not `SESSION_ENTRY_TYPES`, so the shipped type list text is
  unchanged), accepted only under the switch; tier forced `session_details` before any signal; `speaker=` required (`claim without speaker`); stored
  `<Speaker> says: <text>` (a leading "<speaker> says" is not doubled). C: expiration derived (`EXPIRATION_FOR_ENTRY_TYPE`), a written one ignored.
  C+P: expiration required, facts iff permanent (promotes and demotes). FACT still parses; `FACT ... type=claim` refused (`claim written as FACT`).
- Read (`extraction/claimLines.ts`, `sharedRead.ts`): claim speaker = the evidence line's speaker (`evidenceSources`), else `speaker=` if a window
  speaker or roster name matches, else refused (`claim speaker unknown`, in the audit). The holder goes through the same `castMemory` as every row.
- Inject: no new path. Warden facts skip `type=claim` rows even when pinned (`runtime/continuity.ts`).
- C+K4a (`extraction/focusedRead.ts`): `cleanPassPrompt` cuts the base prompt's tail end and gives deltas = step reminder (if any) + THIS PASS
  (DELTA only), knowledge = THIS PASS, memory = recap + THIS PASS (MEMORY incl. claim, SCENE, arc, promise); `ATTRIBUTION_RULE` not used; arm-aware
  `cleanKeepsLine`; each pass records `dropped` (raw lines its filter left out). The head through the transcript is byte-identical across passes.
- Driver (`scripts/debug/lib/memoryReplayClean.mts`, kept apart from `memoryReplay.mts` for the instrument-fix agent): arms `C`, `C+P`, `C+K4a`
  through the product renderer (`withClean` sets `readMemory.clean`/`permanent`; C+K4a uses the product's `passPrompt`/`joinedPasses`); parse options
  ride with the arm (`clean`, `permanentFacts`); `so-memory-eval.mts` takes them in `replay --arm` and adds `filing-counts <run-dir>`; `selftest` adds
  `memoryReplayCleanSelfTest.mts` (product parity). Touch in shared files: `ParseOptions.clean`, the import line, the replay context, the selftest call.

Dependencies: S3-2 `memory.rowAudience` (branch `v3.0-66-s3`) is not merged here. Claim rows need nothing of their own from it: they are ordinary
session rows whose `character=` goes through `castMemory` (with S3-2: `resolveHolder`), so S3-2's audience view applies to them unchanged. On master a
tagged claim row in the session tier still reaches other members (the hole S3-2 closes); with the switch off no claim row exists. The three holder
cases that need S3-2 are `it.todo` in `src/runtime/secretClaim.review.test.ts`, to turn on at that merge (and add claim rows to S3-2's generated cases).

Gates:
- `npm run gates:quick` (2nd run, after removing a dead export and splitting `parseSharedReadResponse` under its branch budget): typecheck,
  typecheck:test, lint (changed), jest (12404 passed, 3 todo), defect replay --cached: green.
- `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-69-build` on `b3e09533f`, run `20261128T220722-jzdpvp`,
  no `--resume`: `gates: all green in 273.6s` (build, test:replay, typecheck, typecheck:test, lint, test:release, debug:typecheck, test,
  test-storybook:ci), here test:debug and test:plugin green. The first run (`12cacf196`) was red on debug:typecheck (a cast in the replay context,
  fixed in `b3e09533f`) and one Storybook timeout (`HelpPanel` play, 15 s) that passed on the full rerun.

Off = identical (two ways):
- Jest golden `test/goldens/read-prompt/clean-off.json`, written by `src/extraction/cleanContract.off.test.ts` with master's `src/` (stash, run with
  `SO_CLEAN_OFF_WRITE=1`, pop): 32 contracts (2 turns x classic/stable-first x plain, memory flags + neighbours, recall, durable, permanent+focused,
  hearsay, step quality, deltas-only), each prompt + contract hash + player-only re-ask + 3 K4a pass prompts: equal on the branch. Deltas-only also
  equal with the switch on.
- No-model lane 66 (images and sprites off in its settings), frozen bundles master `68a3da82` (built from `a872e062c` src) vs branch `ba8afe07`:
  `so-payload-golden.mts capture`, 9 cases each, `diff`: `payload invariance: identical`, 47 of 47 captures, incl. the four `group-story-read`
  read prompts (classic and stable-first). `prefix` reports the same 2 checkpoint-change pairs on both bundles (pre-existing, not this change).
  Evidence `C:/dev/so-lanes/66/debug/p69-{master,branch}/`, `p69-diff.json`, `p69-*-prefix.json`.

Parity (product = driver), `so-memory-eval.mts selftest` (public fixture, fake endpoint): the 18 shipped checks plus 11 new, all green
(`cProductParity`, `cpProductParity`, `ck4aProductParity` = 3 pass prompts byte-equal and the joined answer equal, `ck4aSharedHead`,
`ck4aMemoryRecapOnly`, `ck4aDeltasDropFact`, `cDropsFact`, `cpAsksExpiration`, `cRecapBeforeOutput`, `controlKeepsFact`, `filing`).
`node --test scripts/debug/memoryReplay.test.mts`: 18/18.

Tests added: `src/extraction/cleanContract.test.ts` (claim session under every signal, speaker prefix, derived expiration, C+P promote/demote, FACT
still parsed, FACT type=claim refused, rendered text per arm, recap/step order, K4a per-pass tails, raw -> joined -> parsed parity, dropped counts,
claim attribution, warden), `src/extraction/cleanContract.off.test.ts`, `src/runtime/secretClaim.review.test.ts` (a secret claim is held from the
kept-out member, the resting block and the read neighbours while the knower gets it; a missing holder is shared; an unknown holder is shared today and
still secret-filtered; 3 todo for S3-2). Rollback is unaffected: claim rows are ordinary rows (no new slice, no compiled key).

§10 step 2 (CPU, no model):
- Stage 2 control answers (`s2-1-control-g{0,1}-r{1,2,3}`, 6 runs, 891 MEMORY rows), `filing-counts`: the model's expiration differs from the
  type-derived one on 286 rows (0.32); expiration-decides would promote 244 session-type rows and demote 7 facts-type rows; 334 FACT lines and 306
  revelation/development rows (both leave the prompt under the switch).
- Rendered prompt size over the 58 eval windows (chars/4, product renderer): control 6279, C 6341 (+62), C+P 6450 (+171), K4a 19205 for 3 passes,
  C+K4a 19037. The plan expected -40 to -80 for C; it is +62 (the type definitions, the claim rule and the claim format outweigh the FACT line,
  revelation/development, `CLAIM_RULE` x2 and the expiration clause). K4a common prefix 6283 vs C+K4a 6276 (per window min -38, inside the -50 floor).
- Store replay of C's derived expiration (scene expiries per session): not run; it needs the K5 tool on `v3.0-66-s3`.

Measurement plan ready for Vast (runs only after the instrument fix lands, owner decision 6; GPU rows in 68 step 3's batch):
- Rows: control x3 per GPU (shared with 68), K4a x3 (68's), `replay --arm C` x3 (GPU 0), `--arm C+K4a` x3 (GPU 1), `--arm C+P` x3 (GPU 0); each
  scored `score-answers` shipped and after `verify-answers`, the semantic scorer as the verdict once the fixed instrument has it; C+P also
  `filing-counts`, and R-perm parse on the same answers (a copy of its run.json without `clean`, `--perm`), promotions and demotions counted apart.
  Live suite x3 per arm vs control x3 on one GPU from the frozen bundle of this branch (switch on through settings).
- Before the GPU rows: rebase on the instrument fix, re-prove `parity` (control 10/10) and rerun `selftest` there (arms through the fixed window
  inputs); merge S3-2 first and turn the three `it.todo` holder cases on.
- Floors as §8, declared before any arm output; stop rules as §8.

Deviations: the C+P recap reads "expiration=permanent only for what a character will need in a later chapter; session for this chapter, scene only
for now" (types only describe the item under C+P, so the C recap's type clause is not repeated). `dropped` per K4a pass counts every line a pass
filter left out, not only off-contract kinds. `type=claim` with the switch off is refused (`unknown memory type`, as today). Prompt size went up,
not down (above).

## Measurement record 2026-11-29 (Vast, fixed instrument)

Full numbers: 66 §Re-measure 2026-11-29. Branch rebased on master `5dfacd9dc` (instrument fix and S3-2 merged); the three S3-2 holder
cases are now tests (`secretClaim.review.test.ts`: tagged, wrong and unknown holder through `memory.rowAudience`). Not merged, staged
or installed.

Code after the rebase (the main bundle was 3,088 B over its 1,300,000 B budget; master grew under the branch):
- `de28c1ad7` S3-2 holder cases on, guide bundle regenerated. `eb681af0e`, `621bc6976`, `0bd968b3a`, `5bb472278`, `f73241ce4`: clean-contract
  text, claim attribution, claim text and the derived expiration table moved to lazy chunks (`memory/cleanContractText.ts` behind
  `loadCleanText`, preloaded in `index.tsx` like the talk and repair kits; `claimLines` imported on demand in the clean read), shorter
  feature/setting copy; the replay driver and scorers load the kit before parsing. Main bundle 1,299,732 B. Off unchanged (golden),
  on prompts byte-identical to the recorded runs (fake-endpoint replay, 40 prompts).
- Gates: `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-69-build --remote-only --
  --skip=test:debug,test:plugin` on `f73241ce4`, run `20261129T065814-zo8bwt`: **all green in 268.3 s** (build, test:replay, typecheck,
  typecheck:test, lint, test:release, debug:typecheck, test, test-storybook:ci). **test:debug and test:plugin skipped** (no gates on the
  owner's PC, owner 2026-11-29). Earlier runs `20261129T062402-gassne`, `...T063204-fc3eii`, `...T063844-2qw381`, `...T064439-rpc85n` red
  on build only (bundle budget). The live gate for the clean path is the live suite below (owed).
- `parity --sessions T2/T2-2-p61e4` 10/10, wire 9/9 on every tree; `selftest` all true.

Verdicts vs §8 (matcher verdict scorer, as the instrument fix decided; semantic scorer not used)
- **C: FAIL.** Headline +0.032 (non-inferiority met), but secrets 28 vs 24 (> +2), any tier -0.048 / admissible -0.058 (CI lower
  -0.10, under -0.04), neither claims < control nor any tier +0.03, false demotion 0.069 (> 0.05), claim precision 5/10. Stopped
  after x2 (secrets +6 on run 1).
- **C+P: FAIL.** Headline +0.028 [-0.027, +0.082] (floor +0.03, CI > 0); claims 5 vs 3 (met), secrets 23 vs 24, sessionPromoted
  0 vs 2, false demotion 1/29, wall 0.98x. Filing: 0 promotions, 54-67 facts-type rows demoted a run; the same answers under R-perm's
  promote-only rule: +0.101 [+0.045, +0.158] at claims 8 vs 3.
- **C+K4a: FAIL.** Headline +0.093 [+0.042, +0.151] (floor +0.10), claims 6 vs 1 (> +2), secrets 28 vs 27 (met), any tier +0.121,
  wall 1.47x; vs K4a headline -0.081 [-0.137, -0.024] (floor >= -0.02).
- All arms: claim kind precision 21/30 = 0.70 (floor 0.8); false [knows] for claim labels 0 everywhere; claim routing not measurable
  with the matcher; parse: no off-contract FACT/revelation/development lines in C+P (filing-counts).
- Sol paired re-match (12 calls): facts tier C +0.113 [+0.025, +0.200], C+P +0.025, C+K4a +0.075, C+K4a vs K4a -0.200.
- Live suite x3 per arm and the 3 format ratings: **owed** (box unreachable from 07:12 UTC; ratings skipped because every arm already
  failed a declared line). Owed too: K5 store replay for C+P / C+K4a (no candidate left).

Recommendation: keep `memory.cleanContract` off; no arm is adopted. The claim line kind is the useful part (speaker right 28/30, false
[knows] 0), but the model writes claims for narrated facts too (words right 21/30) and the clean text costs secret labels; a later round would need its own floors. The adoption commit of §7 does not happen.
