# v3.0 63 — Off-stage characters text the player (stub, owner question)

Status 2026-11-15: STUB, not scheduled. Waits for the owner's answer on whether it is wanted. Source: `56-harvest-2026-11-15.md` §D5,
`extension-research-2026-11-15/yuzuki-phone.md` P1 (ideas only; that repo's `AGENTS.md` addresses agents and was not followed).

## Idea

A phone-style story sheet tab "Messages". Off-stage cast members send short texts to the player there.

## Constraints (enforced in code)

- Source of messages:
  - fed only by accepted Meanwhile proposals (`stagecraft.meanwhileAcceptMode`), so no new model call and no new writer;
  - only from members who are away (not drafted, not on stage) and known to the player (`knownEntities`);
  - never a held secret (resting filter at apply time).
- A reply chip fills the input with "(texting <name>) …" and never sends.
- Lands at a boundary and rolls back by message, like Meanwhile.
- Its own switch. A sheet tab via `runtime/storySheet.ts` `sheetTabs`, body under `components/sheet/tabs/`.

## Size

L: tab, chip, filtering, Storybook, a no-model scenario, a real-LLM rating of whether the texts help or distract.

## Unresolved questions

- Wanted at all, given the "less chrome" lens?
