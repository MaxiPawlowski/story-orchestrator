# 75 D — Pipeline health: time, cost, failures (Claude 2026-12-05, offline)

Sources (read only, counts only): owner chats `2026-11-29@00h56m28s133ms` (long, 149 player turns, all of it is the "last 150")
and `2026-11-30@20h02m55s311ms` (fresh, 136 player turns, #0-#465); `test/sessions/evidence/owner-playtest-2026-11-29/`
`journal.jsonl` (30,670 unique rows of 34,056), `payloads.jsonl` (4,401 unique requests, 2,150 responses, 1,486 with llama-server
timings, so GPU seconds below are lower bounds where marked), `so-kpi.mts --json` over the same dir. Scripts were throwaway
(scratchpad); nothing new in the repo except the fix below.

Excluded: the box death at #465 (12-01 13:44Z) and its 29 h of 5-minute breaker probes; the known crash/outage turns (plan 71 C8, C18,
C32) are inside the long chat's numbers and called out where they dominate. Turn = player send to the end of the last reply
before the next player line (ST `send_date`, `gen_started`, `gen_finished`).

## Where a turn's time goes

Per player turn, mean seconds (share of wall). Reply phases joined from the chat's `gen_started`, the streamed reply request's
`capturedAt` in payloads.jsonl and journal rows (talk decision, inner beat status, `recalled N archived memories`).

Fresh chat (136 turns, wall mean 208.5 s, p50 198 s, p90 343 s; 2.33 replies a turn; first reply p50 84 s, p90 121 s):
- model server (queue + prefill + decode), all replies: 106.2 s (50.9 %)
- lore select + archive recall (interceptor, before ST builds the prompt): 36.3 s (17.4 %)
- between replies (boundary work, next speaker): 21.9 s (10.5 %)
- inner beat wait: 14.2 s (6.8 %)
- after recall (compaction priming, ST prompt build, tokenize): 14.1 s (6.8 %)
- before the first reply starts (MESSAGE_SENT handlers, group wrapper): 11.0 s (5.3 %)
- speaker decision: 2.5 s (1.2 %); turns without a recall row (lore + build): 2.6 s (1.3 %)

Long chat (148 turns, wall mean 382 s, p50 309 s, p90 676 s; first reply p50 97 s, p90 241 s):
- model server 111.5 s (29.2 %); lore select + archive recall 110.1 s (28.8 %); before the first reply 48.3 s (12.6 %, dominated
  by 23 outage turns: memory model down, transport errors, plan 71 crashes); after recall 47.4 s (12.4 %); between replies 47.4 s
  (12.4 %); inner 8.5 s (2.2 %); speaker decision 7.2 s (1.9 %).

Per reply: the request leaves the page p50 27 s (fresh) / 45 s (long) after `gen_started` (p90 51 / 177 s); the server then takes
p50 49 s (p90 62-68 s) for a ~134k-character (~33k-token, `truncation_length` 32,768) prompt.

## Findings

- D1 — archive recall re-embeds the whole candidate archive for every drafted member, on the reply path.
  - Class: wasted work, reply latency. Severity: high (largest page-side cost; 17-29 % of turn wall).
  - Numbers: `recalled N archived memories` precedes 294 of 336 (long) and 280 of 317 (fresh) matched replies. The span from the
    inner beat to that row is p50 32.1 s / p90 123 s (long; 16,295 s total) and p50 16.4 s / p90 32 s (fresh; 4,942 s). Recall
    candidates per reply (archived rows naming an entity in the last 3 rows, upper bound from the final archive): p50 109 / 151,
    p90 150 / 184, i.e. 28-38 insert requests of 4 texts each, per drafted member.
  - Root cause: `chapterKit.recallBand` builds a fresh temporary vector collection per call (insert every candidate, query, purge).
    ST's `transformers` source embeds on ST's own Node thread (~130 ms a text, no cache) and every insert chunk and query first waits
    for the judge to go idle (`vectorYield.ts`, up to 15 s each). The round cache from 2026-10-30 (`port.recallBand`) misses for
    every member after the first, because its key holds the last 3 chat rows, which change with each reply. A busy judge (late lore
    answers, expressions) keeps the yields waiting.
  - Fix: BUILT, branch `v3.0-75d-recall` (worktree `C:\dev\so-75d-recall`, commit `ee95ae5a2`). A persistent per-chat collection
    `so_recall_<fnv(source, chat)>`; saved hashes read once with ST's `/api/vector/list` (new `stHost/vectors.ts` `vectorList`,
    optional on `VectorHost`); only texts not yet stored are inserted; each query text's matches are cached until the collection
    grows; topK = stored count, matched back by text hash, so the band is the same set the temporary collection gave
    (`recallIndex.test.ts` "gives the same band"). Nothing a model sees changes, so on by default. Steady state per member: 0
    inserts, about one query embedding (the objective and the two older rows hit the cache). A store error falls back to the
    keyword overlap path as before. Residue: one small vector index per played chat under ST's `vectors/transformers/`, not removed
    when the chat is deleted (follow-up if wanted).
  - Tests: `src/runtime/recallIndex.test.ts` (5), `chapterRetained.review.test.ts` "plan 75 D1" (insert once, second member only
    queries, list failure -> keyword fallback), ownership census rows for `chapterKit.ts#bandFor` and `recallIndex.ts#indexedRecallBand`.
    Local: `npx jest src/runtime/recallIndex.test.ts src/runtime/chapterRetained.review.test.ts src/runtime/ownership.guard.test.ts
    src/runtime/architecture.test.ts src/services/stHost/typedResults.test.ts src/runtime/codeHealth.guard.test.ts
    src/runtime/lazyHarness.guard.test.ts src/runtime/wardenVectorCollision.review.test.ts` green; `npm run typecheck`,
    `npm run typecheck:test` clean; eslint on the changed prod files clean.
  - Gates owed: full `npm run gates` on Vast; live check owed (per-reply gap inner-status -> request, expected from ~16-32 s to a
    few seconds; `recalled` rows unchanged in content).

- D2 — reply prompts are re-prefilled whole on every reply.
  - Class: prefix stability, GPU time. Severity: high (the server half of the turn). Already owned by plan 74 H.
  - Numbers: same-member consecutive reply prompts share p50 3.8 % (p10 3.4 %) of their text: ~5k characters of head, then
    ~129k characters after the first difference (357 pairs long, 325 fresh). The first difference sits at the start of the chat
    history in nearly every pair (oldest row dropped by ST's fit loop). Reply prompt composition (332 composed replies, kpi): history,
    cards and system 85.1 % (21.8k tokens, growing 19.4k -> 25.5k), other World Info 1,727 tokens (6.7 %, term-overlap precision
    0.13), epistemic 538 (precision 0.03), guidance 395, scene history 262, short term 242, story so far 194, pacing 145, facts 143.
  - Fix: not here. `talk.chunkTrim` (74 H) is built, default off; its W-G2 rerun with per-slot context is owed. Nothing new to add.

- D3 — stall reconciliation re-reads the whole checkpoint span every 3 boundaries, and its scene break re-runs knowledge passes on it.
  - Class: wasted / repeated GPU work. Severity: high in long stalls (long chat), absent in the fresh chat.
  - Numbers (long chat): 64 reconcile reads (fresh: 8), window p50 114 messages (max 124); 63 reads of >= 90k characters
    (~27.6k prompt tokens, ~67 s GPU each, ~4,200 GPU s); 49 epistemic passes of > 40k characters (~26.9k tokens, ~42 s, ~2,100 s)
    and 44 ledger passes (~17.8k tokens, ~36 s, ~1,600 s): about 7,900 GPU seconds (2.2 h) on one GPU shared with replies. Stall
    judge: 98 calls, 52 refused `too-large` before sending, so each of those became a full model read. The fresh chat had 6
    epistemic passes in total (all small): in this build the knowledge passes run almost only from these big windows.
  - Root cause: `extraction/reconcile.ts` `planReconciliation` reads `checkpointStartedMessageId + 1 .. lastMessageId` every
    `(turns - target) % 3 === 0`; `runEpistemicLedgerPass` uses the triggering audit's whole window as the scene text, so a
    scene break found inside a 114-message reconcile window sends all 114 messages to both passes.
  - Fix: NOT BUILT (changes what the read and the knowledge passes see, and when gates can resolve; owner call). Candidates, each
    default off with a before/after on a replay of this chat: (a) back off repeats for the same unmet key set (3, 6, 12 boundaries)
    instead of every 3; (b) clip the stall judge transcript to the newest messages that fit TypeSafe's limit instead of falling back
    to a model read; (c) bound the epistemic/ledger scene text to the messages after the previous knowledge pass. Measure: reconcile
    resolutions and gate fire turn (B area) against GPU seconds.

- D4 — every story read carries the whole campaign roster and is never served from cache.
  - Class: oversized block, no KV reuse. Severity: medium (reads are 2.7-3.4 a player turn, ~10.4k prompt tokens each, ~14-16 s GPU;
    4,300-4,460 GPU s per chat from the responses that carried timings).
  - Numbers: in a cadence read (~40k characters, window 1-2 messages) the head holds a `Cast (roster id = name)` line of ~15.8k
    characters (126 roster members with roles, ~4k tokens, 38 % of the prompt) and quality questions ~12.9k; the transcript is ~2.1k.
    `cache_n` / `tokens_cached` is 0 on every side-pass response (reads, inner, synthesis, epistemic): the controller's member cache
    erases the slot after side passes, so even the stable head is prefilled every time. Consecutive reads share p50 40 % of text.
  - Root cause: `extraction/contract.ts` `readContext` maps `story.roster` whole; the controller design (plan 06-09 RAM member cache).
  - Fix: NOT BUILT. Narrowing the cast line to group-enabled members plus anyone the scope keys or window name changes the read
    prompt: default off, measured with `so-live-suite.mts` (facts/rejected tiers) against master before any default change. A
    stable read head kept in a dedicated side slot on the controller is a controller decision (privacy rule of the member cache).

- D5 — judge timeouts and fallbacks.
  - Class: failures, latency. Severity: medium; upstream (plan 73 W-A).
  - Numbers: 13,423 judge calls (45 a player turn long, 40 fresh). Fallbacks 14.5 % of calls in the long chat, 2.5 % in the fresh one.
    By use (all chats): lore 1,163 calls, 377 timeouts (32 %), p50 3.1 s, p95 7.2 s; scene 614, 193 (31 %); director 463, 93 (20 %);
    expressions 2,551, 183 (7 %; each timeout falls back to a local model call: 153 `EXPRESSION` GPU requests); adversityTrend
    609/51; idleCheck 609/31; warden 1,218/25; stall 98 with 52 `too-large` (D3). memoryPairs 1,572 p50 145 ms is healthy.
  - Root cause: TypeSafe answer time in the afternoon (W-A); lore's 1.5 s path budget means most lore answers land late (cache only).
  - Fix: none new. W-A's follow-ups stand (upstream ms vs plugin wait, a director path deadline). D1 removes the main way a late judge
    answer delayed the reply (the vector yield).

- D6 — LLM speaker director mostly lapses.
  - Class: wasted work (small). Severity: low.
  - Numbers: 389 director model calls: 270 lapsed (judge won, request aborted), 35 timeouts, 82 ok; 554 `SPEAKER CHOICE` requests
    reached the server (~1.5k prompt tokens, ~2.4 s GPU when answered; 59 GPU s measured).
  - Fix: none; this is the plan 38 R2 race by design.

- D7 — inner beats built and not used.
  - Class: wasted work. Severity: low now (plan 74 C-inner changed it mid-playtest).
  - Numbers: long chat used 788 / stale 660 / unused 58 / late 19; fresh chat used 377 / stale 103 / unused 49 / late 23 / dropped 38.
    Inner calls 872 (77 timeouts, 11 transport). Inner prompts share p50 24-35 % of text with the member's previous one.
  - Fix: owned by 74 C-inner (W-G2 inner arm owed). Nothing new.

- D8 — short-term compaction stuck on one anchor (long chat).
  - Class: repeated refused calls. Severity: covered.
  - Numbers: 79 `compaction-refused` in the long chat, 76 of them on the same anchor with a growing window (dropped-detail); fresh 4.
  - Fix: already built (plan 71 C42 per-anchor backoff, aged window). The fresh chat's 4 is the post-fix rate.

- D9 — extraction read lag.
  - Class: latency (state behind the story). Severity: medium, B-area consequence.
  - Numbers: a cadence read lands p50 45 s / p90 68 s after the reply it reads ends (fresh); long chat p50 108 s / p90 386 s (shared
    GPU behind D3's big reads and outages). Read model calls p50 19.9 s, p95 72.9 s; read/epistemic p50 51 s; read/ledger p50 43 s.
  - Fix: follows D3 and D4; nothing separate.

- D10 — side-call volume per player turn.
  - Class: cost. Severity: informational.
  - Numbers: side requests to the shared server a turn, excluding replies and probes: long 13.9 (inner 3.5, reads 3.4, synthesis 2.2,
    speaker 1.4, expression 1.0, curator 0.6, image director 0.4, epistemic 0.4, ledger 0.4, supersede 0.35), fresh 7.9 (reads 2.7,
    inner 2.6, speaker 1.4, synthesis 0.7). Side model-call wall per turn 364 s (long) vs 117 s (fresh). Living director (153 calls,
    remote opencode, p50 8.6 s) costs no GPU.

- D11 — breaker probes.
  - Class: failures. Severity: low.
  - Numbers: 548 `Reply with exactly: PONG` probes, ~1 a turn during play (outage recovery), then one every 5 minutes for 29 h after the
    box died, all answered with errors. Each is 17 prompt tokens; harmless, and they stop on their own once the profile answers.

## Top cost centers (ranked by player wait)
1. Reply prefill with no prefix reuse (D2): ~50 s a reply on the server; owned by 74 H.
2. Archive recall embeddings on the reply path (D1): 17-29 % of turn wall; fixed on `v3.0-75d-recall`, gates and live check owed.
3. Reconcile re-reads and their knowledge passes (D3): ~2.2 GPU hours in the long chat; owner call on the candidates.
4. Read prompt size and no KV reuse for side passes (D4): ~40 % of every read is the full roster.
5. Judge timeouts (D5): upstream; lore/scene ~1 in 3.

## Branches and commits
- `v3.0-75d-recall` `ee95ae5a2` (from master `dd1e83c36`): D1. Gates owed (Vast down, owner rule); live check owed.

## Process note
- A `git stash` in one worktree is visible to every worktree of the repo; during this review a peer agent's stash and this one's
  crossed (each popped the other's). Both were restored by hand (the peer's `living/plan.ts` line re-applied in its worktree from a
  saved patch). Agents should not use `git stash` in shared-repo worktrees.

## Unresolved questions
- D3: which of (a)/(b)/(c) does the owner want tried first, and is gate-resolution timing (B area) the deciding measure?
- D4: narrow the read's cast line (prompt change, live-suite measured), or first ask for a controller side slot that keeps the read head?
- D1: delete a chat's `so_recall_*` index when the chat is deleted, or leave it (tiny, read again only if the chat returns)?
