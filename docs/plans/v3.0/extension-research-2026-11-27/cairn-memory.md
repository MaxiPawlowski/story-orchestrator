# Cairn-Memory — 2026-11-27 harvest

meta: github.com/ember-and-ink/cairn-memory · `pre-refresh-2026-11-27..HEAD` = 10 commits (`1a2ae27` … `8266734`), +33.9k/−24.6k, most of
it the oxfmt reformat (`7357bb9`) and tooling (`28e51f8`) · **MIT** (code reuse allowed with notice) · read per commit, not the whole diff:
`ac587e8` (canon carry-forward, returning characters), `d64e64e` (canon prompt v3), `f13b59e` (state vs streaming), `174894d` (pins, edits,
runners-up), each with its `docs/decisions.md` entries D-0101…D-0110 · skipped: reformat, tests bodies, `4c44d7d` (fold summaries UI),
tooling, dependabot · prior: `docs/plans/v3.0/extension-research-2026-11-15/cairn-memory.md` (P1 cited canon → plan 61 E1) · SECURITY: CLEAR.

## What changed

- **Canon carry-forward** (D-0101, `src/pipeline/canon-pick.js` `carriedCanon`): every pick starts from the canon in force, cited by row,
  and is asked to keep, correct or replace. Measured: 46 independent picks in an 89-message chat kept no fact wording between picks and
  regressed a corrected fact; with carry-forward the correction held.
- **Pick cadence by step** (D-0105, `pendingPick` `growth`): new rows make a pick due only after a step's worth of messages; a lost fact or
  a changed slot count is answered at once. Every-turn picks chained one degenerate reply into the next pick as "the canon so far".
- **Canon prompt v3** (D-0106, `src/memory/canon-strategy.js:58-95`): include a changed relationship that later scenes act on and where the
  story moved for good; one thing gets one fact ending on how it stands now; a standing condition is written as of the newest row ("the boat
  sank", never "owns a boat"). Replay: 6/12 → 11/12 predeclared checks on one chat, no regression on a second.
- **Pins and edits are different** (D-0110): a pin lives on the chat, takes a slot first, survives rollback, the pick fills only the rest; an
  edit rewrites the fact in the newest pick, shown to the next pick as "(corrected by the user)" to keep unless a newer row changes it. The
  pick now also returns up to 10 runners-up, last in the reply; **a reply that fails to parse is parsed again without the runners-up**, so a
  broken tail costs only the tail.
- **Returning character starts from last seen** (D-0103, `src/memory/state.js` `lastSeen`, `state-schema.js` `mergeReply`): hair/outfit of a
  character who left and came back are seeded from their newest earlier state.
- **World state waits for a finished stream** (`f13b59e`, `summarizer.js` `replyStreaming`): an edit during streaming woke the state job,
  which read the half-written reply.

## Patterns for SO

All canon items feed plan 61 E1 (cited canon, PLANNED). They change its design, not its verdict.

### P1. E1 picks carry the canon forward, on a cadence — pattern · memory/canon · our state: planned 61 E1 (absent today) · value 3 · effort S on top of E1
What: the cited pick is given the previous cited statements (re-cited to the current row numbers) and asked to keep, correct or replace.
Their evidence: D-0101 numbers above; `canon-pick.js` `carriedCanon`. Ours: `runtime/canonSynthesis.ts:31-49` regenerates from scratch on any
`canonInputHash` change (`memory/canon.ts:11-14`: arcs, facts, checkpoint); prompt `memory/canon.ts:25-49` sees no prior canon. Our cadence is
already coarse (arc resolution, fact change, checkpoint), so the every-turn chain does not apply; the regression across regenerations does.
Fit: carried statements whose cited rows are gone are dropped before the pick (that is E1's rollback rule), so a rolled-back fact is never
carried. Add to E1: carry-forward input, plus a fixture where a corrected fact must survive two regenerations.

### P2. Author pin and author correction on a canon statement — feature · memory/canon · our state: absent · value 2 · effort S after E1
Pin = author-held statement that takes a slot first; correction = edited wording the next pick is told to keep unless a newer row changes it.
Ours: no canon edit or pin (grep `src/` for canon edit/pin: none); facts can be locked (`setMemoryLocked`, gotchas.md) and ledger keys pinned
(`memory/ledger.ts` `setLedgerPinned`), and both feed canon only as inputs. Fit: author-only (Author view, Review page), held-secret rule still
applies (a pinned statement citing a held-secret row is filtered per member like any other). Their "pins survive rollback" conflicts with
`rollback ≡ replay` unless the pin is chat state outside the engine (like `extras` overrides), which is acceptable for an author act. Do
after E1 lands.

### P3. Canon prompt rules for E1 — pattern · prompt · our state: partial · value 3 · effort S
Rules worth carrying into the E1 prompt: (a) one thing one fact, ending on how it stands now; (b) a standing condition stated as of the newest
row; (c) a durable relationship change counts, a scene mood does not. Ours: `memory/canon.ts:31-41` asks for three prose paragraphs, "do not
invent", with no rule against stale standing conditions. A prompt change: measure with canon goldens and the e0 set before/after, as E1 says.

### P4. Optional tail last, parse again without it — pattern · structured replies · our state: absent as a rule · value 2 · effort S
Put any optional field (runners-up, rationale) at the end of a structured reply and on parse failure retry the parse with the tail cut, before
any re-ask. Applies to E1 and E3 (merge citations) if they add optional fields. Cheap; no model call.

### P5. Returning character keeps last-seen state — confirmation · present
SO ledger rows are versioned per entity+field key and never cleared by absence (`memory/ledger.ts:32-70`; prompt `memory/contract.ts:233-257`
"An entity not mentioned in the excerpt produces no line"). Their bug class does not exist here. Only residual risk: `LEDGER_CAP` 60
(`memory/ledger.ts:5`) eviction of a long-absent character's rows; not checked.

## Host facts

- `streamingProcessor.isFinished` is set when the last token is in, before render (their `docs/st-api-surface.md` cites script.js:3909). A
  job woken by `MESSAGE_EDITED` mid-stream can read the half-written newest message. SO: the edit re-read spike only acts on the last row
  (`runtime/spikes/editReread.ts:135`) and the rollback re-read window ends at the edited message (`runtime/spikes/editRereadHost.ts:13`), so
  an edit of an earlier row while a reply streams does not read the stream. No defect seen.

## Not worth taking

- Fold summaries under a toggle (`4c44d7d`): SO inline timeline already folds.
- Rebuild canon button: SO has `force` regeneration (`canonSynthesis.ts:31`); a button is UI only.

## Suspected SO defects

None from this diff.

## Security notes

- CLEAR per SECURITY.md: same-origin `/user/files`, `/api/files/upload`; `scripts/*.mjs` call nano-gpt with env keys (dev, never run);
  `scripts/autoplay.user.js` matches `127.0.0.1:8181` only. Ideas above need no network, secrets or server plugin.
- `CLAUDE.md` (reformatted) is maintainer house rules for its own agents; not acted on.
