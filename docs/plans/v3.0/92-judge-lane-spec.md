# v3.0 92 B — controller judge lane: spec (2026-12-13, Claude; no implementation)

Parent: `92-judge-alternatives.md` §A/B/C (2026-12-13). Purpose: let Artemis answer System One questions (the `llama-logprob`
provider, no LoRA) without the 2026-10-03 failure mode: in play, routed uses answered typed / warden / stall **0 of 96**
because one llama request per question queued FIFO behind streamed replies and inner beats on the same slot
(`v2.6/12-provider-matrix.md` §Recorded as rows, `test/sessions/T6/SUMMARY.md` T6-2-3). Inputs read: `broker/gateway.mjs`
(lanes `chat|side|idle`, `chatFirst`, one text request at a time through `arbiter.text`), `broker/readPreemption.mjs`
(C4a: only `so_pass: "read"` is preemptible, never an inner beat), `broker/memberCache.mjs` (`cache_key`, `cache_rewind`),
`llama-patches/so-cache-b11888.patch` (patches 01-04: `cache_key`, key isolation, `checkpoint_at`, `cache_rewind`),
`judge/llamaLogprob.ts` (today's per-question transport), `judge/lanes.ts` (`path` vs `background` uses),
`research/feature-impact-controller.md` (fact 5, risks 4/8/10, regression list).

## 1. Request shape

One HTTP request per **judge call** (one `JudgeRequest`: one state, N questions), never one per question.

Page -> judge plugin (`/providers/llama-logprob/batch`, new route, same whitelist rule as today's `/completion` route):
```
{ use, lane: "path"|"background", deadlineMs, state, questions: { id: {type, instructions, criteria?|legend?} } }
```
Plugin -> controller gateway (`POST /completion`, the llama-server route the gateway already forwards):
```
{ prompt: [ prefix + suffix_1, ..., prefix + suffix_N ],   // llama-server multi-prompt; prefix byte-identical in every element
  n_predict: 1, n_probs: 20, temperature: 0, cache_prompt: true, post_sampling_probs: false,
  checkpoint_at: [ prefixTokens ],                          // patch 03: a context checkpoint at the end of the shared prefix
  cache_key: "judge",                                       // patch 02: never loads or saves a member entry
  so_pass: "judge", so_deadline_ms: <epoch ms>, so_use: "<use>" }  // gateway-only fields, stripped like so_pass today
```
- `prefix` = the judge template head + rendered `state` (the same text `llamaLogprob.ts` builds today, state before question).
  `suffix_i` = question i + its labelled options + the answer cue. A raw-prompt `/completion` (not Chat Completion), as Phase A
  chose, so Gemma's thinking template never runs.
- Answer = the next-token distribution at the end of each `suffix_i`: p over the question's label tokens (Yes/No, A-T,
  0-9) renormalised over the labels, exactly today's reader (`questionLabels`, `readAnswer`); a question whose labels are
  not in the top 20 stays unanswered (that question's fallback). `n_predict: 1` leaves the MTP drafter no room
  (`server-context.cpp:587-591`, feature-impact row "Judge llama-logprob"), so speculation cannot alter the logits.
- **Prefix sharing inside the call.** With one slot the N elements run one after another: element 1 prefills the prefix and
  writes the checkpoint at `prefixTokens`; elements 2..N match the prefix, and because Gemma 4 uses sliding-window layers
  (cache reuse only from a checkpoint before the first differing token, gotchas.md "No prompt-cache reuse on Artemis"),
  they restore that checkpoint and prefill only `suffix_i`. Cost model to verify: one prefix prefill + N x (checkpoint
  restore + ~50-150 suffix tokens + 1 token). Measure M2 (below) before trusting it; if llama-server splits the array
  across slots or re-prefills the prefix per element, fall back to N sequential requests holding the arbiter (arm B-seq).
- **Arm B-pack (measured beside B-seq, not assumed):** one prompt listing all N questions, a GBNF grammar forcing
  `1:<label> 2:<label> ...`, `n_predict` = 2N+1, logprobs read at each label position. Fewer restores, but answer i is
  conditioned on answers < i and `post_sampling_probs` is dropped under speculation (feature-impact risk 10): read the
  pre-sampling `n_probs` only. Kept only if its per-use accuracy matches B-seq on the tuning split.

## 2. Slot and prefix reuse with the chat slot

Today the controller runs one slot; the member cache saves each member's state under its `cache_key` to RAM and
restores it token-checked (`memberCache.mjs`; no held-secret path, feature-impact fact 3).
- **Default layout L-state:** the judge prompt starts with the judge head, not the chat; `cache_key: "judge"`. It reuses
  only its own prefix (across the questions of one call, and across calls whose state head is unchanged). Before the judge
  request runs, the gateway lets `members.afterReply` finish (the chat member's state is already saved), so the next reply
  restores its member state from RAM as after any side pass. Cost to the chat: one member restore (measured 2.0-2.3 s TTFT
  after a light sleep, plan 26 C1; warm restore ~"3.8 s warm switch" in the matrix) only when a judge call ran between two
  replies of the same member — M5 measures it.
- **Layout L-chat (an arm, needs a patch):** prefix = the member's exact last prompt + reply (the page has it from
  `GENERATE_AFTER_DATA`), then the state and questions as suffix, loading the member's entry by its key. Saves the chat
  prefill (thousands of tokens) but today's patch saves the request's state back under that key, which would park judge
  tokens in the member's entry. Needs a `cache_save: false` request field (fork patch, `llama-patches/`, idempotent
  apply/verify like the others). Built only if M3 shows L-state prefill misses a budget that L-chat would meet.
- Per-turn order is unchanged: the judge never takes `id_slot` 0 away from a streaming reply (it waits in the arbiter;
  §3). With `slots.count >= 2` (not configured today) a judge request would carry `id_slot` = last slot like R4 side passes
  (`stHost/sideSlot.ts`), never on the controller's member slot.

## 3. Queue and preemption rules

New arbiter lane `judge` between `chat` and `side` (`scheduler.mjs` `text(run, signal, budget, lane)`):
1. A streamed reply (`chat` lane: loud generations and inner beats, `replying || pass === 'inner'`) always goes first and is
   **never** preempted or delayed by a judge call already queued. An inner beat is never preempted (C4a rule, Part A floor
   "0 inner beats aborted").
2. A `judge` entry goes ahead of every `side` entry (reads, synthesis, curator, director) and of idle prefill. An in-flight
   judge call is **not** preemptible (it is short and its answer is useless late); it can be cancelled only by its own
   deadline or the page.
3. A `judge` entry may preempt a running `so_pass: "read"` only under the existing C4a machinery and only if
   `preemptReads.enabled` (off today; C4a Part B missed its boundary-lag floor and stays off). Default: no read preemption
   for judge; the judge waits for the running side request to finish. M4 measures that wait.
4. **Deadline:** `so_deadline_ms` = page send time + the use's timeout (`judge/policy.ts`: path uses 1500 ms, background
   2500-5000 ms). The gateway drops a queued judge entry whose deadline has passed **before** running it and answers
   `409 {type: "judge_late"}`; a running one is aborted at the deadline. The plugin maps both to fallback `timeout`.
5. At most one `judge` entry per `use` per chat in the queue: a newer call for the same use replaces the older (its answer
   would be stale), the replaced one answers `judge_late` / `cancelled`.
6. Idle prefill (feature-impact risk 4) must yield to a judge arrival like it should to chat: the judge lane counts as
   critical for the "abort idle prefill on arrival" fix if that lands; until then M4 records the wait it causes.
7. Image fairness: judge runs count as text service like side passes (`servedText`); a queued image lease does not wait
   for a background judge call (`replyBeforeImage` treats only `chat` as priority).
8. Nothing new in the page's own limiter: the plugin's 2-in-flight cap stays; path calls use the reserved `path` lane
   (`laneReserve`).

## 4. Failure behaviour

- **Never blocks a turn.** Every judge call already has a per-use fallback (rule 5, `judge/client.ts`); the lane adds none
  of its own waits to the chat path: a path use (director, lore, warden, wardenLore, pictureCue) that does not answer inside
  its 1500 ms takes its fallback, exactly as with TypeSafe today. The generate interceptor never awaits past that deadline.
- Controller down, text model sleeping/unloaded, image lease holding the GPU, model not Artemis (served id differs from the
  row's `measuredOn`) -> fallback `unavailable` / `model-mismatch` before sending, no wake, no load: **a judge call never
  wakes or loads the text model** (it would turn a 1-token question into a cold start and an image swap).
- A label set missing from the top 20 -> that question unanswered (its fallback); a malformed element -> the whole call
  `invalid`.
- Breaker: the existing per-provider breaker (`judge/breaker.ts`) opens after repeated `judge_late`, so a saturated GPU
  stops costing queue slots; it reopens on its cool-down.
- Rollback / chat switch: the page's RunOwnership drops answers for a moved chat (`discarded`), unchanged.

## 5. What to measure (each with the floor in `92-judge-alternatives.md` §B)

- M1 per call: queue wait, prefix prefill ms, per-question suffix ms, total; tokens; per use and per layout/arm.
- M2 multi-prompt behaviour on the so5 binary: prefix prefilled once? checkpoint written/restored? (server log lines
  `checkpoint`, `cache_n` per element). Decides B-seq vs one request.
- M3 L-state vs L-chat prefill cost per use at real play state sizes (dataset `stateChars` distribution, §A of the plan).
- M4 answered rate and p95 under play load: real `send_generate` turns on a lane with the controller, thinking on, inner
  voice on, reads on, images on (owner play shape), judge routed for the uses under test; counts by fallback reason.
- M5 chat cost: reply TTFT and decode with the judge routed vs not (same corpus, `bench-controller text` + a lane run);
  member-cache hits and restores; `inner` beat timing.
- M6 regression rows (feature-impact base set 1-8 + the MTP/binary rows: v28-40-local-judge-uncalibrated, a llama-logprob
  calibration replay) on the controller with the lane on and the provider routed.

## 6. Not in scope

LoRA adapters (row C; per-request `lora` disables the shared prefix with the chat and is blocked by TypeSafe MCA §2.3(b)
if trained on Jev answers), a second slot, any change to how replies stream, any automatic retune of a floor.
