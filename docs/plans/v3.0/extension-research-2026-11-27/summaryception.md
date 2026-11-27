# Summaryception — 2026-11-27 harvest

meta: https://github.com/vadash/Extension-Summaryception · `pre-refresh-2026-11-27..HEAD` = 240 commits, 213 files, +186k/−3.9k, of which
~163k are vendored public-domain bitmap fonts (ignored) · **AGPL-3.0-or-later: ideas only** · read: commit subjects, new ADRs 0032-0054
(one paragraph each), `85dd620` (retry sentence cap) diff · skipped: microfiche renderer/pagination/fonts code, dry-run viewer, UI, tests,
`docs/FrankenWIRE … TRP Guide…md` · prior: `docs/plans/v3.0/extension-research-2026-11-08/summaryception.md` (P1 refusal guard built) ·
SECURITY: CLEAR. (Written by the parent session from the reviewer's text: the reviewer's own write was blocked by a harness filter.)

## What changed

- **Microfiche** (ADR-0038…0052): renders older memory and raw chat as bitmap-text PNG pages sent to vision models to cut input tokens;
  pages freeze per "mutation epoch" so the prefix cache holds, new text rides as a text tail.
- **Summarizer request layout** (ADR-0032, 0033): one dense tag grammar; three messages: static system tags, the passage, then a final
  "recall" block (numbered one-line tasks, the limits, the trigger line last), so a long passage does not push the constraints out of
  attention.
- **Style rules by construction family, not word bans** (ADR-0034): their audit of summaries found zero banned-word hits; drift was
  structural (semicolon chains, transliterated quotes, somatic tallies, tricolons, apophasis, litotes, anaphora, em-dash joins, melodrama
  formulas). Rules added for those, no word list.
- **Retry tightens a numeric cap** (`85dd620`, `src/core/repair-diagnostics.js` `buildLayer0RetryTighteningLine`): each oversize retry lowers
  the sentence cap by one (floor 5) and tells the model the rejected draft's count and how many beats to cut.
- **Preserved messages** (ADR-0054): the user approves a message to keep verbatim; the approved body is frozen (later edits/regex changes do
  not rewrite it), injected in chronological position as literal text, never summarised or compressed; deleting the source removes it.
- **Guard mask** (ADR-0036/0037): replaces whitespace with U+2800 in outgoing user/assistant text for named hosted models; **CN policy**
  (ADR-0053): strips Han from summarizer output (refuse > 5 %) and from outgoing assistant history.

## Patterns for SO

### P1. Constraint recall at the end of side-pass prompts — test-idea · extraction/memory prompts · our state: absent · value 2 · effort S
Our side prompts put rules before the passage and end on the passage (e.g. ledger: rules then `Excerpt:` then `Output:`,
`memory/contract.ts:233-257`). Their claim: a short numbered recall of the task and limits after the passage keeps constraints in attention
on long inputs. Prompt-layout change on an LLM path: arm it in the live suite (`so-live-suite.mts`, `--min-tier` floors) on the longest
fixtures before any adoption. Prefix cache is unaffected (side passes are not play prompts).

### P2. Add construction families to 59 D1 measures — pattern · prose measures · our state: planned 59 D1 (partial list) · value 3 · effort S
59 D1 counts "not X but Y", "instead of", dashes, staged questions, echoes, stares, opener variety
(`docs/plans/v3.0/59-prose-measures-and-repairs.md:23-30`). Their audit adds evidence that structure, not vocabulary, is where drift lives,
and names families D1 lacks: tricolons, somatic tallies (heartbeat/breath counts), apophasis ("not to mention"), litotes ("not unkind"),
anaphora runs, melodrama formulas. Add those counters to D1, and run D1 over SO's own summaries (scene, chapter, canon), not only replies:
slop in a summary is re-fed every turn.

### P3. Shrinking target on a cut or oversize retry — pattern · synthesis · our state: partial · value 3 · effort S
Same finding as scene-archivist P1 (this harvest): retry with an explicit smaller target derived from the rejected draft. Ours retries only
larger (`runtime/canonSynthesis.ts:18-28`, `runtime/chapterSeal.ts:176-193`) or not at all (`runtime/coordinators/extractionCoordinator.ts:449-455`).
One row covers both reports.

### P4. Author-kept verbatim line — feature · memory · our state: absent · value 2 · effort M
Author marks a line to keep word for word; it is frozen at approval, injected as literal text in its place in history, exempt from
compaction, removed when its message is deleted. Ours: compaction never summarises past the last read window, pinned rows are retention not
verbatim, flags are journal status (`components/drawer/FlagControl.tsx`). Related to the parked scene-archivist 11-15 P3 (original passage
recall). Fit: must go through per-member audience (`memory/audienceRules.ts` `mayAdd`): only members who witnessed it get it; rollback by
message like promises. Park beside that row.

## Host facts

- Their ADR-0044 says ST's dry run returns before `GENERATE_AFTER_DATA`. Not true on this ST: the event fires with `dryRun` before the early
  return (`C:/dev/SillyTavern-MainBranch/public/script.js:5318-5322`). SO's handlers already check the flag (`runtime/prefixDriftHost.ts`,
  `runtime/promptWindowHost.ts`, `services/stHost/samplerOverlay.ts:32`). No action; note for payload-golden work.

## Not worth taking

- Microfiche images: SO plays on Text Completion llama.cpp (Artemis); no image input on the play path, and prompt cache already handled.
- Guard mask (whitespace swap for hosted models): a filter-evasion trick that changes bytes the model sees; not for SO.
- CN/Han scrub: English-only install; no Han leak seen. If one shows up, it is a `replyRepairs` row (59 D2), not this design.
- Dense tag grammar for all prompts: style choice; SO prompts are rated by measurement, not by grammar.
- Own dry-run viewer: SO has the next-turn preview and payload goldens.

## Suspected SO defects

None from this diff.

## Security notes

- CLEAR per SECURITY.md: hand-written `src/` adds no hosts, `/api` paths or secret APIs; the only new fetch is its own fonts. AGPL: ideas
  only, no code copied.
- Guard mask (ADR-0036) deliberately rewrites outgoing text for named hosted models to get past provider filters; not a security risk to the
  user's install, but not a pattern to copy.
- Agent-addressed text, not followed: `AGENTS.md` ("Preserve unrelated changes.", "Do not add migration shims or legacy constants.", points
  agents at `gh` issues), `src/AGENTS.md`, `tests/AGENTS.md`. Maintainer rules for its own agents; auto-loads if a session runs in that
  checkout (none did).
