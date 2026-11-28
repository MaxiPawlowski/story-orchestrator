# mvu-helper — 2026-11-15 harvest

meta: github.com/KritBlade/mvu-helper · `pre-refresh-2026-11-15..HEAD` = 8 commits, v0.3.468 → 0.3.473 (19 files, +401/−93) ·
**AGPL-3.0: ideas only, never code** · read: full diff of `src/`, README and `doc/macros_api/technical.md`; skimmed image docs ·
prior review: `docs/plans/v3.0/extension-research-2026-11-08/mvu-helper.md` (P1/P2 triaged as 47 C1/C2) · SECURITY.md: CLEAR diff,
11-08 CAUTION stands.

## What changed

- `src/sillytavern/reply-integrity-core.js`: new defect `patch-left-open` (a `<JSONPatch>` never closed but `</UpdateVariable>` written
  after it) and a split between "cut off" and "broken block": a fault the reply wrote past is the narrator's, never the transport
  (`blockClosesOverOpenPatch`, `isBrokenBlock`, `headline`, `toastTitle`). Normal finish words come from one shared list
  (`COMPLETION_NORMAL_FINISHES`, now includes `tool_calls`).
- `reply-integrity.js`: one verdict per reply, delayed 2 s when no finish reason was observed yet (streamed replies report late);
  judges the narrator's text as it arrived, not `msg.mes` after other writers appended blocks.
- Image gen: `{{mvuhelperBustStrength}}` macro, never empty (ComfyUI refuses an empty FLOAT), per-chat variable seeded on chat open
  (`image-gen.js`, `prompt-assembly-core.js:337-346`). Adult-content LoRA slider; nothing for SO.
- README: "why code, not drop-down menus" and the ArtificKoi demo: a school day in 4 time blocks, a fixed number of replies per
  block, then time is forced forward.

## Patterns for SO

### P1. Turn budget per time part — feature · game layer / story time · partial (planned near: v3.0 49 pressures) · value 3 · effort S
What: a story declares how many player turns a day part lasts; after that many, time moves on in code, so the clock advances
even when the prose never says so and "limited moves before the bell" becomes a mechanic.
Their evidence: README §"Why not one single game engine" (ArtificKoi: 4 blocks a day, limited replies per block, forced jump).
Our state: `story_time` moves only by the read `life_time_read`, an author `/cp set`, or `effects.time` on checkpoint entry
(`src/engine/life/clock.ts:31-34`; architecture §Story time). Turn counters exist (`player_turns_in_checkpoint`,
`src/engine/stretch.ts:3`, `validate/quests.ts:31`) but nothing turns them into time. v3.0 49 pressures use derived story time as
an input, not a writer.
Fit: a fourth writer, code-only: `clock.turns_per_part: n` advances one part in the derive step when n committed player turns
passed since `life_time_moved_at` (any other writer resets the count). Seeded/deterministic, rollback ≡ replay through the existing
`story-time` detector; the read still wins when it moves time first. HUD/time divider already show the part. Fold into 49 or the
clock section of the guide; needs a boundaryOrder test row.

### P2. One verdict after the late finish reason; "written past the fault" means model, not transport — host-fact/pattern · reply repair · partial · value 2 · effort S
Their evidence: `reply-integrity.js` diff (single `decide` after `LATE_FINISH_REASON_WAIT_MS`), `reply-integrity-core.js`
`writtenPastFault`.
Our state: SO reads finish reasons only for its own side calls (`src/services/stHost/modelReply.ts:105`); main-reply repairs
(`runtime/emptyReply.ts`, `thoughtLeak.ts`) decide from text shape. No SO surface blames a transport today, so nothing to fix; keep
the rule for any future "reply was cut" player line: wait for the reason, and never call a reply that continued past a fault a
dropped stream.

## Suspected SO defects

None from this diff.

## Not worth taking

- Bust LoRA macro / per-chat body variation: adult content, and SO's look comes from authored appearances.
- `patch-left-open` detection: SO has no in-reply state blocks.
- README's "code, not drop-down menus" argument: SO stories are data by design (security, validation, rollback); the agentic wizard
  is SO's answer to authoring speed.

## Security notes

- 11-08 CAUTION unchanged: remote jsDelivr bootstrap and unpinned schema import; card EJS and a card-shipped logic engine run on the
  page. The diff adds no hosts, no `/api/` paths, no secrets access; `seedBustVariableForChat` writes a chat variable via `/setvar`.
- `doc/ai_guide/*.md` (agent-addressed docs) unchanged and not acted on; nothing in the diff addresses an AI agent.
- Nothing proposed above needs network, secrets, server plugins or remote code.
