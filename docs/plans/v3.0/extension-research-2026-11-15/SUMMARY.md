# Extension harvest 2026-11-15 — summary

## Method and safety

- Ask (owner 2026-11-15): another weekly research pass over third-party extensions. Same caution as 2026-10-30 and 11-08.
- Sources:
  - Existing clones refreshed where `ls-remote` showed a new head: 13 changed, 1 fetch failed (quick-image-gen, as before).
    Old heads are branch `pre-refresh-2026-11-15`.
  - SillyTavern Index (`data/extensions.json`, updated 2026-11-09) filtered for commits since 2026-11-01, at least 8 stars, not in the
    corpus: 9 rows; the extension template skipped, 8 cloned.
  - Forum `#📦・extensions`: 5 threads since 2026-11-08; 2 cloned (ST Deslopper, Ult_Generation); skipped Leitmotif (music), Nested
    Emphasis Fixer, Unstable ST Context (a developer library).
- Scripts: `C:/dev/st-extensions-research/_refresh-2026-11-15/{safegit,fetch,clone,screen}.sh` (hooks, symlinks, fsmonitor, submodules,
  LFS off; depth-1 clones).
- Regex screen, then an Opus security reviewer over every new repo and diff before any idea review:
  `C:/dev/st-extensions-research/_refresh-2026-11-15/SECURITY.md`.
- Six Opus reviewers, read-only, never inside a clone (`_brief.md`). Nothing was executed, installed, built or loaded into ST.

## Security findings

- **SUSPICIOUS chami-scene-plugin (not read for ideas):** nearly all code obfuscated, URLs split to dodge search
  (`'https://ap'+'i.allorigi'+'ns.win/raw'`, `'https://co'+'rs.eu.org/'`), a hard-coded raw IP in `modules/tag-market-ui.js`, bundled
  crypto-js, one "Add files via upload" commit. No proof of theft; unreadable code fails closed. Verified by hand.
- **CAUTION js-slash-runner (Tavern Helper):** card scripts run unsandboxed with full page access and get `installExtension`, regex
  and character writes; iframes load unpinned jsDelivr scripts.
- **CAUTION worldsapart:** optional `deploy-plugin.mjs` sets `enableServerPlugins: true` and the plugin reloads code from the
  extension folder on every start; language packs fetched from an unpinned GitHub branch.
- **CAUTION autoexpress (now Emotica), mvu-helper:** 11-08 reasons stand; Emotica adds an MCP server that reads local files.
- The rest CLEAR (tavernos-hud adds a same-origin `window.fetch` wrapper for translation). No repo calls ST secret, user or backup
  endpoints.
- **Agent bait** (quoted in reports, never followed): yuzuki-phone `AGENTS.md` (read a file outside the repo), Emotica (rent GPUs,
  drop AI attribution, MCP instructions), worldsapart `.claude/agents/*` (auto-loaded subagents).

## Reports

`js-slash-runner`, `mvu-helper`, `st-deslopper`, `deep-swipe`, `cairn-memory`, `worldsapart`, `worldhopper`, `scene-archivist`,
`ult-generation`, `notsosillynotsoimages`, `autoexpress`, `bb-enhance-gen`, `yuzuki-phone`, `tavernos-hud`, `bb-visual-novel-engine`,
`st-gamemaster`, `small-updates` (stat-us-maximus, ztracker, castward, dooms, nemopresetext, st-characterlibrary).

## SO defects found (verified in code)

- Weak check success reads "succeeds, at a cost" (`runtime/storyCheckDraws.ts:95`) while the header says "do not add costs the list
  does not name" (`:100`).
- Guide says twist when "two or more dice match" (`docs/authoring/story-guide.md:659`); code needs all dice equal
  (`engine/storyChecks.ts:44`).
- Player promise card shows the quoted deadline text forever (`memory/promises/state.ts:74` drops `dueDay`) while the promisee is
  told it is overdue (`memory/promises/impl.ts:215`).

Candidates and open items: `docs/plans/v3.0/56-harvest-2026-11-15.md`.
