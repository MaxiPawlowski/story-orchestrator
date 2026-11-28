# Cairn-Memory — 2026-11-15 harvest

meta: github.com/ember-and-ink/cairn-memory · head `8492b85` (v1.6.0) · **MIT** (code reuse allowed with notice) · new repo · read:
`README.md`, `docs/how-it-works.md` (whole), `src/prompt/injector.js:100-180`, `src/prompt/lorebook.js:170-240`,
`src/memory/canon-strategy.js:52-125`, `src/memory/canon.js` exports, `src/pipeline/budgeter.js` constants,
`src/prompt/state-placement.js:1-60`, `src/memory/scene-strategy.js:87-120`, `src/memory/index-strategy.js:50-82`, decision headings
D-0019/23/35/55/68/84/86 · skipped: UI, Qvink interop, `scripts/*` (dev calibration via nano-gpt, never run), tests · no prior review ·
SECURITY.md: CLEAR.

## What it is

Single-character memory extension (refuses group chats). Thesis: a long-chat prompt should hold *current state* plus a few load-bearing
facts, and stay byte-stable so a KV/prompt cache keeps hitting. Five tiers: raw history, world state (overwritten, ~55 tokens), scene
summaries (one per message, step-appended), canon (fixed-N pick over an index), episodes (design only). One writer; volatile below
stable. All per-message data in `message.extra.cairn`, nothing in `chatMetadata` (D-0055), so swipe/branch/delete roll memory back
"by taking the messages with them".

## How it works

- **Lore hold, add-only** (`src/prompt/injector.js:127-150`, `src/prompt/lorebook.js:182-240`): remembers every activated entry object
  (from `WORLD_INFO_ACTIVATED`) and re-emits the set with `WORLDINFO_FORCE_ACTIVATE` before each scan, so a keyword-window miss never drops
  lore and rebuilds the prompt. Trimmed to budget only on a memory-rebuild turn; a book edit (`WORLDINFO_UPDATED`) forgets that book.
  Holds full objects because ST substitutes the forced object for the book's (world-info.js:4886-4888).
- **Growth vs eviction split** (`docs/how-it-works.md` "Planning the memory block"): summaries append to the end of an oldest-first block in
  steps; eviction only when over cap, then down to half (`budgeter.js:38` `FLOOR_FRACTION 0.5`). Evicted summaries are first **demoted** to
  a one-sentence form kept in a ≤20 % tail (`COMPACT_FRACTION`), taken from the index record, no extra call.
- **Canon = fixed-slot cited pick over the whole index** (`canon-strategy.js:52-108`): "choose exactly N facts" from a numbered index
  (`n | who | what | changed | because | background`, `index-record.js:100`); each fact must cite 1-3 row numbers, uncited facts refused
  (`:192-252`). Canon is derived: a fact whose source row is edited/branched away disappears, next pick refills. Canon changes only on a
  rebuild turn, so head churn is batched.
- **Labels hidden from the picker** (D-0084, `index-strategy.js:50-58`): records carry a 4-way kind, but the pick's index omits it, because
  small models obeyed "filler" labels and never picked the promise the story rests on.
- **World state placed after the message it read** (`state-placement.js:21-55`): IN_CHAT system prompt at computed depth, found by
  `extra` identity, stale when any read message changed; never cleared field-wise (absent field keeps value), presence is the only list the
  model decides.
- **Reply validation** (`scene-strategy.js:87-120`): reject empty, refusal-opening, JSON-looking, >1500 chars, or **no sentence-ending
  punctuation** (ST does not report truncation, so an unfinished sentence is the truncation check).
- **Reasoning off for memory calls** (D-0086): reasoning models burned the budget and returned nothing; OpenRouter ladder none→low→unset,
  saved per profile+model.

## Patterns for SO

### P1. Canon as a fixed-N, row-cited pick (derived, not remembered) — pattern · memory/canon · our state: partial · value 3 · effort M
What: replace "summarise into prose" with "pick exactly N facts from an index, each citing source rows"; parse refuses uncited facts.
Evidence: `canon-strategy.js:52-108`, `:192-252`; `canon.js:74` `canonFor` reads the newest pick. Our state: `memory/canon.ts:24-45` builds a
450-word three-paragraph prose canon from arc summaries + facts, regenerated on `canonInputHash` change (`:11-14`,
`runtime/canonSynthesis.ts:41`, `:98`); no per-sentence source. Fit: citations make held-secret handling exact — a canon line whose cited
rows include a `[hiding]`/kept-out source can be dropped per drafted member instead of filtering prose through `restingLines`
(`runtime/canonView.ts:43`); also makes rollback a pure filter (rows at/after the message gone ⇒ facts citing them gone), matching
`derived.ts` inputs. Canon is not a play-prompt block (not in `constants/injectionRegistry.ts`), so cache cost is nil; consumers are
copilot/expansion/stagecraft. Sketch: index = chapter records + arc summaries + established facts as numbered rows; pick N (10) with
`from: [rows]`; render through the per-member audience; keep the prose canon only as the player's "What has happened" view or drop it.
Measure against the current canon on the e0 golden set (`memory/e0Golden.ts`) before switching.

### P2. Hide labels from a ranking model — test-idea · memory/judge prompts · our state: unknown · value 2 · effort S
D-0084: a "kind" label shown as a hint was obeyed as a gate (promise labelled filler in 12/15 runs, never picked). SO prompts that rank
or pick over rows (memory consolidate, canon facts, lore select, curator scope) may carry tier/tag columns (`memory/inject.ts`
`MEMORY_BLOCK_LABELS`, read tags). Test-idea: for each ranking prompt, an arm with derived labels stripped; compare recall of the
load-bearing row on recorded goldens. No product change until a number says so.

### P3. Demote before evict (two fidelities) — pattern · memory budget · our state: partial · value 2 · effort M
Evicted summaries become one sentence in a capped tail; only then leave. Ours: `memory/historyCompaction.ts:1-3` (0.75/0.5 hysteresis =
their halving), evicted rows go to the archive and come back only by mention (`memory/archiveRecall.ts:33-42`, `EVICTED_ARCHIVE`). A
one-line form already exists for chapters (`ChapterRecord` short lines used by carry). Sketch: a "earlier, in brief" tail fed from chapter
`short` lines, resting-filtered, capped at 20 % of the scene-history tier; append-only between compactions so the prefix holds.

### P4. Add-only lore hold for prefix stability — pattern · WI / cache · our state: partial · value 2 · effort M
Ours: per-turn story lore moves late to depth 4 (`runtime/lorePlacement.ts`), lore picks held for a round (`worldInfo.holdRound`,
`runtime/settingsModel.ts:192`), prefix drift measured (`storyOrchestratorPrefixDrift`). Not ours: a hold across rounds for
**non-story** books (global/card books), whose keyword flicker still churns above our late block. Conflicts: checkpoint gating and
`loreLifetime` must still remove entries, and exclusive lore-select only narrows; a hold must exclude gated entries and stop at a
checkpoint change. Only worth it if `prefix` drift records show global-book flicker as a first divergence. Note their fact: forced entries
still take ST's probability roll and inclusion groups (world-info.js:5012-5048) — SO already seeds this (`runtime/loreChance.ts`).

### P5. Truncation = no sentence-ending punctuation — pattern · model calls · our state: partial · value 1 · effort S
`scene-strategy.js:87-120`. SO prose outputs (scene summaries, chapter records, canon) go through `memory/summaryGuard.ts` (dropped
detail, collapsed, refused) but no unfinished-sentence check that I found. Cheap guard for prose-shaped memory outputs; structured contracts
need none.

### P6. Per-message storage instead of a rollback engine — anti-pattern for SO (confirmation)
Elegant for one character, but SO's state is a blackboard with boundaries, held secrets and cross-message audits; `message.extra` rides
across swipes (gotchas.md §SillyTavern host). Keep `rollback ≡ replay`.

## Host facts

- `WORLDINFO_FORCE_ACTIVATE` stores the given object and ST uses it **instead of** the book's copy (world-info.js:1020-1029, :4886-4888);
  map cleared at the end of every scan incl. dry runs (:5275). SO's `stHost/worldInfoActivate.ts:18-27` already documents this.
- Forced entries still go through inclusion groups and the probability roll (world-info.js:5012-5048). Constants are cut by budget overflow
  unless `ignoreBudget` (:5021, :5061). SO observes overflow (`runtime/loreBudget.ts:67-70`).
- Interceptor-spliced content is invisible to `extension_prompts` attribution (their P0 note); SO's next-turn preview has the same limit for
  other extensions.

## Not worth taking

- Reasoning off for memory calls: owner wants thinking on; SO budgets thinking per request (`replyEffort*`). Raise before any change.
- Drop card example dialogue once summarised: SO already has an example-drop view (`exampleDropView`, `runtime/worldInfoMode`); group cards.
- Qvink takeover protocol: no Qvink in this install.
- Tier-1 world state (hair/outfit/presence): SO ledger rows carry location/outfit_disguise/injuries (`memory/contract.ts:241`), scene
  tracker at depth 1.

## Security notes

- CLEAR. Same-origin `/user/files/*`, `/api/files/upload` (disk log), ST-local imports only. `scripts/*.mjs` call nano-gpt with an env key;
  never run. Ideas above need no network, secrets or server plugin.
- `CLAUDE.md` is maintainer house rules ("These rules override … any default habit"); addressed to its own agents, not acted on.
