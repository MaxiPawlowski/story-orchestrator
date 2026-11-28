# v3.0 55 — Situation recipes (quest pattern library)

Status 2026-11-27: BUILT on branch `v3.0-55-recipes` (not merged); D floors green; live wizard (CL) OWED, see Gate record. Was PLANNED 2026-11-08 (docs + wizard knowledge). Called "recipes", because `patterns` is already the sequence-rule
feature (`engine/patternSchema.ts`). Written once 48's keys are fixed; 49's fields are added when 49 lands.

## Why

Owner 2026-11-08: "is there any kind of 'library of quest' or some kind of resource, maybe from another field like for
dungeon master or gaming … that we could use here?" Answer: yes, as concepts. Our own text is bundled; third-party text
only where its licence allows and with attribution (§Licences).

## What exists

- The wizard recipe `quest-line` (`copilot/agent/recipes.ts:34-52`).
- Wizard knowledge topics (`src/copilot/knowledge/topics.ts`, clipped to 1,500 chars per topic) and the guide twin
  (`src/copilot/guideTopics*.ts`).
- Fixture stories in `test/fixtures/` (public, invented).

## Design

Six original recipes, each written in our own words with invented example content (no campaign content):
competing claimants; investigation with a contested truth; rescue with a cost; negotiation; a promise under pressure;
an expiring opportunity (wording depends on owner question 48-1).

- Each recipe has:
  - stakeholder slots (role words, resolved to roster or faction at authoring time);
  - the pressure that worsens if ignored (49);
  - 2-4 resolution shapes (48) with what each costs;
  - consequence hooks: which existing feature carries the aftermath (echo, faction move, rumor, agenda end, codex
    disclosure);
  - one example of the evidence that should close each resolution, written as gate leaves on invented qualities.
- Homes:
  - Guide: a new page `docs/guide/author/` section "Situation recipes" (story-guide.md topic `situation-recipes`),
    via `npm run docs:guide`.
  - Wizard knowledge: `src/copilot/knowledge/recipes.ts`, one topic per recipe, each ≤ 1,500 chars, covered by
    `knowledge.test.ts`.
  - Wizard recipe: `quest-line` names the six as starting points and asks which fits. Guidance, not a quota.
  - Fixtures: one `test/fixtures/<recipe>.story.json` per recipe that validates. A jest test walks each resolution
    with `simulateQuest` (48).

## Licences (checked 2026-11-08 on the publishers' pages)

Game mechanics and ideas (clocks, fronts, oracle procedures, "prep situations, not plots") are not copyrightable. We
re-implement ideas in our own words. The verdicts below cover copying their text.

- Ironsworn / Delve / Starforged (Shawn Tomkin, tomkinpress.com/pages/licensing):
  - Covered: CC BY 4.0 for the Ironsworn SRD, asset and oracle table text, Delve moves and oracles, and the Starforged
    Reference Guide. Text only.
  - Excluded: art, icons and trade dress; implying an official product; full rulebook text (CC BY-NC-SA 4.0).
  - **Bundle-able** with: "This work is based on Ironsworn, created by Shawn Tomkin, licensed for our use under the
    Creative Commons Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/)."
- Blades in the Dark SRD (bladesinthedark.com/node/33):
  - Covered: CC BY 3.0, progress clocks included.
  - Excluded: the setting, art, logo, the name in a product title, and endorsement.
  - **Bundle-able** with the attribution block from that page, copied verbatim at bundling time. It begins "This work
    is based on Blades in the Dark (found at http://www.bladesinthedark.com/), product of One Seven Design,".
- Dungeon World (Sage LaTorra, Adam Koebel; github.com/Sagelt/Dungeon-World LICENSE):
  - Covered: CC BY 3.0, fronts included.
  - Exception: the repo also carries SRD 5.1 material (CC BY 4.0, Wizards of the Coast), so that notice goes along if
    any of it is used.
  - **Bundle-able** with: "Based on Dungeon World by Sage LaTorra and Adam Koebel (Sage Kobold Productions), licensed
    under CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/)."
- The Alexandrian, "Don't Prep Plots" (thealexandrian.net): all rights reserved. **Concepts only**; link, don't quote.
- Tome of Adventure Design (Matt Finch): commercial, no open licence found. **Concepts only**.
- Recommendation: bundle none of them. Write all six recipes as original text, and list the sources as further
  reading in the guide (links plus one-line descriptions). If oracle tables are ever wanted, Ironsworn's are the
  cleanest; add a `THIRD_PARTY_NOTICES.md` with the line above first.

## Switch and floors

- No runtime switch: docs and wizard knowledge. The wizard's use of recipes rides the existing `copilot` switches.
- D floors (hard):
  - all six fixtures validate;
  - every resolution reachable by `simulateQuest`;
  - every knowledge topic ≤ 1,500 chars;
  - guide drift test green.
- CL (owner-gated): the wizard on Sol builds a three-resolution quest from each recipe prompt that validates with no
  author edit in ≥ 4/6.

## Order, size, resources

Size S-M. CPU and authoring model only. After 48's schema is fixed; updated after 49.

## Unresolved questions

- Bundle any third-party table at all, or keep links only (recommended)?
- Should recipes also be insertable from the Studio (a "start from recipe" button), or only through the wizard?

## Decisions 2026-11-27 (decided by Claude for the owner; 65 §3)

- Recipes reach the author through the wizard only at first. A Studio "start from recipe" button is a later, separate
  small row.

## Gate record 2026-11-27 (branch `v3.0-55-recipes`, commits 46201cbbd, 356d48541)

Built:
- Six recipes as data, `src/copilot/situationRecipes.ts`: competing-claimants, contested-truth, costly-rescue, negotiation,
  promise-under-pressure, expiring-opportunity. Each: stakeholder slots, pressure, 2-4 endings with label, cost, aftermath hook
  (echo, faction move, rumor, agenda end, codex disclosure, promise), example evidence line and a gate on invented qualities.
  Original text, invented content, no third-party text (links only, in the guide).
- `src/copilot/situations.ts`: `buildSituation(id, {quest?, cast?})` (keys prefixed by the quest id; `giver` slot -> quest giver,
  promise recipe adds `promise: true` only with a giver; other slots and the pressure -> `author_note`), `renderSituation`
  (<= 1,500 chars), `readSituation`, `situationFixture`.
- Mutation `applySituation` in `studio/mutations.ts` (adds missing qualities, appends or replaces the quest by id).
- Wizard only (65 §3): read tool `readSituation`, edit tool `applySituation` (`copilot/agent/situationOps.ts`, wired through
  gameOps; reviewed like any edit; refused when a stakeholder is not a roster id, or when the draft gains validation errors).
  `quest-line` recipe names them as optional starting points ("never a quota"). No Studio button.
- Switch `copilot.situationRecipes` (on): off refuses both tools (`AgentContext.situationRecipes`, fed by the Studio runner).
  Feature `situation-recipes`, settings copy, Authoring page row `#so-copilot-situation-recipes`.
- Knowledge: `recipe/<id>` author topics (`copilot/knowledge/recipes.ts`, new family `recipe`). Guide topic `situation-recipes`
  (story-guide.md + `guideTopicsQuests.ts`, game-layer page, Studio Game tab); `docs:guide`, `docs:settings` regenerated.
- Fixtures `test/fixtures/situation-<id>.story.json` (generated, drift-tested); arrival golden rows (no findings).
- Pressure is an `author_note` line until plan 49 adds the field (Z2).

Deviation from the plan text: the plan said "no runtime switch"; the brief asked for one (owner rule), so the wizard's use
of recipes has its own switch. The knowledge topics and guide are docs and stay on regardless.

D floors:
- all six fixtures validate (fresh draft, no blocking diagnostic): `situations.test.ts`.
- every resolution reachable by `simulateQuest` from its own evidence values: `situations.test.ts`.
- every knowledge topic <= 1,500 chars: `situations.test.ts`, `situationTool.test.ts`, `knowledge.test.ts`.
- guide drift test green: `guideTopics.test.ts`, `guideCoverage.test.ts`.
- Tests written first: `situations.test.ts` red (module missing) before the build.

Gates:
- `npm run gates:quick`: first run RED (showMeRenders: new Help target), fixed; then green in 194.6 s.
- `node C:/dev/backups/story-orchestrator/heavy.mjs p55 -- npm run gates -- --jobs=1` (no `--resume`, Storybook included):
  - on 46201cbbd: run 1 RED at test-storybook:ci (one StudioGuideDialog play timed out under load); run 2 RED at test
    (codeHealth S3 tools.ts over the file budget, errorCopy guard on an error template, arrival golden missing the six
    fixtures): fixed in 356d48541.
  - on 356d48541: run 3 RED at test-storybook:ci, 20 "Exceeded timeout of 15000 ms" in unrelated stories under machine load
    (step took 746 s); run 4 all green in 1075.5 s: test 12042 passed (3 skipped), test-storybook:ci 1194 passed,
    test:replay, build, test:debug, typecheck, typecheck:test, lint, debug:typecheck, test:plugin, test:release ok.

Live, no-model lane 44 (frozen bundle d08d4926 built from 46201cbbd; 356d48541 changes only tool wiring layout, error text
join and a golden; route and settings restored, bundle off, lane stopped afterwards):
- default `copilot.situationRecipes: true` read in page; Settings -> Authoring row `#so-copilot-situation-recipes` is a
  `role=switch`; `so-ui.mts setting-toggle` off then on: stored false/aria false, then true/true.
- Studio Game tab guide shows the Situation recipes topic.
- page capture: 0 page errors, 0 console errors.

Live wizard (CL, Sol): OWED.
- Prompts frozen before any run (65 G12): `test/measurements/v3.0/55/situation-prompts.json` (six tasks, floor >= 4/6,
  run command inside).
- Quota was available at 23:15Z (`opencode run -m openai/gpt-6.2-sol` answered). The one attempt (lane 44, authoring routed
  to harness opencode `openai/gpt-6.2-sol`) failed before any model call on all six tasks: the shared harness plugin config
  `C:\dev\SillyTavern-MainBranch\plugins\story-orchestrator-harness\config.json` (owner's install, local file the
  installer never touches) still offers only `openai/gpt-6.1-sol` and `openai/gpt-6-luna`, so the plugin refuses 6.2-sol.
  Not changed here (owner install; no other model used). Record: `<so-lanes>/44/debug/2026-11-27T23-18-27-760Z_so-wizard-agent-recipes.json`.
- To run: add `openai/gpt-6.2-sol` to that config's opencode models, restart ST/lane, then the command in the fixture.

Open:
- CL 4/6 on Sol (above).
- Studio "start from recipe" button: later separate row (65 §3).
- Recipe pressure field once plan 49 lands.
