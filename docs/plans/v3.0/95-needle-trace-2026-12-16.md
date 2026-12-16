# v3.0 95 step 2 — W-F needle trace (2026-12-16)

Claude, 2026-12-16. CPU only, read-only: no GPU, no live ST, no `src/` change. Plan [95](95-memory-review.md) step 2,
background [73 §W-F](73-quality-program.md) (NF1-NF4) and [66 review](66-memory-review-2026-12-13.md) "Recommended sequence" 1.
Needles are named by id only; the corpus is the campaign lab set, so no fact text, character, place or plot appears here.

## Verdict

- Nothing is lost before storage. Every needle line was inside 2-5 read windows, every read named the needle term in its
  output (FACT or MEMORY lines), and every needle has at least one live row in the store at probe time.
- **The misses are lost at the audience stage.** The roster of this story has one member, the narrator, and the narrator is
  never a knower of a `[hiding]` secret. Every row that restates a held secret is withheld from it (`sharedTierView`), and a
  scene summary that restates one loses the sentence (`redacted`). In run model-1, 6 of 7 misses had every needle-bearing row
  withheld or redacted down to nothing. The 7th (N05) had two of three rows withheld, and the third did not fit the 500-token
  scene budget. In run model-2, 7 of 7 misses had every needle-bearing row withheld or cut, and every hit had a row the
  narrator was shown.
- A second run exists and is not recorded in plan 73: `evidence/needles/model-2` (2026-11-30, same corpus, same settings).
  It also scored retrieval 5/12 and answers 6/12, so NF2 MISS happened twice. It hit a different set of needles, and the
  same rule predicts it.

## Evidence used (private so-sessions tree)

- Probe records with the final prompt and every story block per probe: `evidence/needles/model-1/probes.jsonl`,
  `.../model-2/probes.jsonl`; scores `score.json`.
- Every generation request and its raw response, side passes included (456 requests and 432 responses in model-1; 103 tagged
  `so_pass: read`): `evidence/needles/<run>/payloads.jsonl`.
- The chat blobs (store, epistemic rows, derived records, mention ledger, judge calls, the 20 newest extraction audits):
  `evidence/phase-c/cleanup-2026-12-16/packed/lane-78.tar.gz`, members `group chats/2026-11-29@13h37m55s284ms.jsonl` (model-1)
  and `group chats/2026-11-30@15h14m27s883ms.jsonl` (model-2).
- Selection replay: the repo's own `buildMemoryInjection`, `heldSecrets`, `sharedTierView`, `audienceRows`, `buildScoreContext`
  and `recapInWindow` (selection code unchanged in substance since the run commit 76cb830e; the one diff is the later
  `leftPlace` filter, which only touches `session_details` rows of type `scene`), run through jiti on the stored rows with each
  probe's chat, hidden range, probe line and boundary. It reproduces the observed facts block exactly in all 24 memory probes
  (model-1 14/14 rows, model-2 22/22) and the session details block in 22 of 24 (the other two: see Instrumentation, stale
  window). The scene history tier reproduces only partly (see Missing evidence). Scripts are scratch files and are not committed.

## Per-needle trace, run model-1 (the run plan 73 records)

Reads = read windows holding the planted line / reads whose output names the term. Rows = live rows holding the term by tier
(f facts, d session details, s scene history). Audience = what the narrator view does to those rows.

| needle | kind | result | reads | rows written (live) | audience (narrator) | selection | lost at | evidence |
|---|---|---|---|---|---|---|---|---|
| N01 | sum owed | miss | 3/3 | f2, d2 (archived) | all 4 withheld (`[hiding]`, same fact) | none left | audience | rows b6141058 686b9511 5c21b90c 553e12dc |
| N02 | wound place | hit | 4/4 | s1 (d3 conflicted) | shown | s injected | — | 516e32b9 in scene block |
| N03 | secret told to the PC | hit | 5/5 | d3, s1 | d shown, s redacted (term cut) | d injected | — | 4de531cd, 20a8ee94 in session block |
| N04 | nickname | hit | 5/5 | s2 | one redacted (term kept), one shown | d677e7da injected | — | scene block + story so far |
| N05 | password | miss | 5/5 | f1, d1 (archived), s1 | f, d withheld; s shown | s row not in block (scene budget 500) | selection (after audience) | 25b1f41b, ee0176ad withheld; 494c33d6 absent |
| N06 | agreed sign | miss | 4/4 | d2 (archived), s1 | all 3 withheld | none left | audience | 4131a175 673ed780 bfaf0d3f |
| N07 | clue | miss | 4/4 | d1 (archived), s1 | d withheld, s redacted (term cut) | none left | audience | e7046641, 2e4d18c9 |
| N08 | learned name | miss | 4/4 | f1, d1 (archived), s1 (superseded) | f, d withheld, s term cut | none left | audience | 63873eef, 55085a69, d9ef0a28 |
| N09 | price | miss (answered: guess) | 3/3 | f2, d1 (archived), s1 (superseded) | all withheld, **only by other facts' secrets** | none left | audience | de499e37 22eb0c02 d310714b |
| N10 | hiding place | miss | 3/3 | d1 (archived), s1 | d withheld, s term cut | none left | audience | 85cc3147, f7b3cf4f |
| N11 | secret word | hit | 3/3 | d1 | shown | d injected | — | a9ca3cbc in session block |
| N12 | weapon name | hit | 2/2 | d6 (5 archived), s1 (f1 conflicted) | shown | d injected + archive recall | — | b425fc27; recall line for bc383082 |

Stage counts for the 7 model-1 misses (the first stage after which no needle-bearing row survives):

- read coverage 0, read output 0, accepted/written 0, still valid 0 (conflicts and supersession removed some rows, never all),
- **audience 6** (N01, N06, N07, N08, N09, N10),
- **candidate selection 1** (N05: audience removed 2 of 3 rows, the remaining scene row lost on budget),
- final block 0 extra, answer 0 extra (N09's answer named its term with no block holding it: counted as answer, not retrieval).

## Run model-2 (replicate, 2026-11-30)

- Misses N03, N04, N05, N07, N09, N10, N11: in each, every needle-bearing row is withheld from the narrator, or is a scene
  row whose needle sentence the redaction cuts. **audience 7 of 7.** N09 and N10 are withheld only by the secrets of other facts.
- Hits N01, N02, N06, N08, N12: each has at least one row the narrator is shown (N06, N08: shown to the narrator, withheld at
  rest). Facts supplied 4 of them (model-1: 0). The difference between runs is which facts the read tagged `[hiding]`.
- Reads: every needle in 3-4 windows, term in every output.

## Hypotheses, ranked by misses explained

1. **The narrator is kept out of the player character's `[hiding]` secrets** (`heldSecrets`: for `hiding`, only the
   subject and echoes are knowers; `keptFrom` withholds from every non-knower, not only from the hidden-from target). In a
   one-narrator roster, the only speaker loses every row about what the player's character keeps from someone. The reads
   tag most player-stated details this way: model-1 had 87 `[hiding]` rows in a 200-row epistemic store, 110 held secrets,
   58 of 132 memory rows withheld from the narrator (facts 17/35, session details 39/80). Explains 6/7 (model-1) and 7/7
   (model-2), and is part of N05. Counterfactual replay with the secret filter off: retrieval 5 -> 11/12 (model-1) and
   5 -> 10/12 (model-2). This is an upper bound: facts and session details replay exactly, the scene tier is approximate,
   and recall is not replayed.
   - Cheapest check: a pure jest test on synthetic rows (one narrator member, a PC `[hiding]` row, a FACT restating it)
     asserting today's fate `private`. That pins the rule before any change.
   - Fix: an owner decision, because it changes a privacy invariant (AGENTS: raise before changing). Options: (a) a
     narrator-role member (or a one-member roster) is a knower of `hiding` secrets whose holder is the player character, and
     the row reaches the narrator with its audience annotated; (b) for `hiding`, keep out only the named targets, not
     not-told members. Either option re-runs plan 66 leak floors (K2c, the 128 row-owner cases) before it ships.
2. **Lexical restatement reaches too far.** A row is withheld when it shares enough content words with any secret's
   phrasing, including secrets about another fact. N09 is withheld only by other facts' secrets in both runs. N10 (model-2)
   is too, and so are N12's scene row f7b3cf4f (model-1, redacted) and N01's facts row f8fd8386 (model-2). Explains 1 miss alone in each
   run (N09), and more once hypothesis 1 is fixed.
   - Cheapest check: offline over these two blobs, count withheld rows whose only matching secrets are for other facts
     (the scratch `why.cjs` does it). Then measure on plan 66's secret-recognition set before tightening.
   - Fix: anchor restatement on the secret's distinctive words (minus shared names and setting words), or require the
     secret's object term.
3. **Scene-summary redaction cuts the needle sentence.** The scene rows of N07, N08, N09 and N10 (model-1) survive
   redaction without the needle, and so do those of N03, N04 and N08-N10 (model-2). This is the backup path the needle
   would otherwise take. It follows from 1 and 2 (the same `keptFrom`), so it is not a separate fix. It closes 4 backup
   paths in model-1.
4. **Selection does not respond to the question.** The facts block is byte-identical across all 24 probes of a run (both
   arms). Archive recall fired on every probe, and the same two archived rows came back in 11 of 12 probes (all but
   N01). The only needle row it recalled was N12's. The 500-token scene budget holds about 6 of 12-16 eligible scenes. This is the final loss for N05
   (model-1), and the residual misses once 1 is removed (N10 model-1; N07, N11 model-2).
   - Cheapest check: dump `scoreTerms` per candidate for one probe with and without the probe line in `queryParts` (the
     replay script already builds both), to see whether the query terms can move a rank at all against importance,
     durability and recency after normalisation.
5. **Archive eviction moves needle details out of the shared tiers.** 40 of 80 session details rows are archived
   (`archive:evicted`, strength retention), including needle rows for 9 of 12 needles (model-1). Recall is their only way
   back, and recall goes through the resting secret filter (`restingEntries`), so 1 and 4 decide it. No miss on its own.
   - Check: the replay with eviction off, after 1.

## Instrumentation findings

- **Stale prompt window on the first memory-arm probe** (both runs, N01): the session details block is empty. The replay
  reproduces this only with the previous (window-arm) generation's window: every recap row counts as in-window
  (`recapInWindow`, threshold = oldest message in the last prompt + 4). `promptWindow` is set at `GENERATE_AFTER_DATA`, after
  the injection for that generation was built, so the first generation after a hide uses the old window. It cost no needle
  here (N01's session rows were withheld in model-1; N01 hit through facts in model-2), but it biases the first probe.
  - Harness fix: one discarded dry generation after hiding.
  - Product question: the same one-generation lag after any change to the visible history.
- The judge verify drops (4) and the 27 conflicts hold no needle-only row, and the mention ledger (11 records) holds no
  needle row: none of these stages cost a needle.

## Missing evidence (stated, not guessed)

- **Per-probe injection fates are not recorded.** `MemoryInjectionView` lives in memory only, and probe records keep block
  text, not row ids or fates. The fates above are a replay on the final store. Facts and session details match exactly.
  The scene tier differs by 2-4 rows a probe: the replay picks 6 rows, the observed blocks hold 6 rows plus 2-4 archive-recall
  lines. So for N05 the observed fact is "row absent from the block"; "lost on budget" is inferred.
  - Capture per probe: `getSnapshot().memoryInjection` (fates and trim) for the drafted member and at rest, the withheld ids
    and their secrets (Author view `secretGrid`), and the recall journal line.
- **The store at probe time** is taken from the blob saved after the last probe. Probe turns were rolled back, but rows
  written and removed during probes cannot be excluded.
  - Capture: the blob before the first probe and after each probe.
- **Per-read parse results for messages 1-23 are gone**: the audit ring keeps 20, all from the probe phase (`reread:lapsed`).
  Coverage and output come from the payload captures (prompt and raw response), and the write stage from row provenance
  (`shared-read`, `messageId`), not from accepted or rejected lines.
  - Capture: run `so-journal follow --out` (full extraction audits) during the replay, or raise the audit cap on lab lanes.
- Secret withholding is not journaled anywhere; the counts above are replayed.

## Unresolved questions

- Owner: should the narrator of a one-narrator story see what the player's character hides from other characters
  (hypothesis 1, options a/b)? It is a privacy invariant change.
- Should plan 73 W-F record model-2 as the owed second run (NF2 MISS twice)?

## Gate record

- 2026-12-16, Claude. Docs only, no gates. Replay scripts were run from the session scratchpad against the private evidence;
  no `src/` or test change.
