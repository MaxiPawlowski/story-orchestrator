# WorldsApart — 2026-11-15 harvest

meta: github.com/siliconlotus/st-worldsapart · head `ddf262a` (1.1.0) · **MIT** · new repo · **SECURITY.md: CAUTION** (optional server plugin;
`deploy-plugin.mjs` flips `enableServerPlugins`; loader re-imports code from the extension folder each start) · read: `README.md`,
`docs/matching-architecture.md:1-100, 219-250`, `docs/keyword-suggestions.md:1-60`, `docs/matching.md:29-100` (normalisation),
`worldsapart.js` grep (getSortedEntries, keywordActivations, selectAndActivate), `extension/keyword-audit.mjs` exports, heads of
`CLAUDE.md` and `.claude/agents/scene-relevance.md` (as data) · skipped: plugin code beyond the security note, eval/, tests, Studio UI ·
no prior review.

## What it is

Takes over ST's World Info **selection**: activation by key (its own matcher) and by vector similarity, then a relevance score decides
where the budget cuts, instead of ST's order-ish walk. Adds SmartKeys (per-term case/whole-word, boolean, proximity), quote/diacritic
folding, CCv3 decorators (`@@depth`, `@@activate_only_after`, latches), `@@promote`, and a Lorebook Studio with key audit, key
suggestion and a Key Lab that tests keys against real chats.

## How it works

- **Ownership of the scan** (`docs/matching-architecture.md:15-36`): interceptor computes key + similarity activations and emits one
  `WORLDINFO_FORCE_ACTIVATE`; at `WORLDINFO_ENTRIES_LOADED` on a scan it owns it **blanks every keyword entry's keys** and sets
  `ignoreBudget: true` (stashing the originals); at the last `WORLDINFO_SCAN_DONE` it scores, cuts, rewrites `order`, and deletes everything
  else from core's `activated` map. Its own `getSortedEntries` calls (`worldsapart.js:641`, `:714`, `:770`, `:927`) each fire
  `WORLDINFO_ENTRIES_LOADED` again.
- **Run serialisation** (`:38-48` of the doc): one run per generation, token-checked; documents that core gives a scan no generation
  identity and keeps force-activations in one map, so a superseded generation's scan can consume a newer run's activations.
- **Latches** (`:68-76`): `chat_metadata.worldsApart.fired` maps entry → first chat length it held; read with `firedUpTo(len)` so a
  rewind/swipe un-latches. Same shape as SO's latch keys, at chat-length granularity.
- **Layout/delivery** (`:231-247`): durable (armed sticky, fired keep-latch) > constant > promoted > dynamic; every cap is a prefix cut of
  that order; constants exempt from budget by default (core cuts them: world-info.js:5021, :5061).
- **Folding** (`docs/matching.md:29-100`): curly/straight apostrophes and quotes, NFC, dash variants folded on haystack and keys;
  regexes not folded; JS `\b`/`\w` are ASCII-only, so `/\bAndré\b/` fails.
- **Key audit** (`docs/keyword-suggestions.md:9-27`, `extension/keyword-audit.mjs:27`, `:107`, `:146`): orthographic precision (key is a
  substring of unrelated words), per-key hit counts over the open chat; suggester ranks entry terms by tf·idf against the book + chat.

## Patterns for SO

### P1. Register WorldsApart as a known scan conflict — host-fact/check · WI gating · our state: absent · value 3 · effort S
WA blanks the keys of every keyword entry on the scan copies, sets `ignoreBudget`, and deletes non-selected entries from core's
`activated` map at scan-done. SO's per-scan gate view, story-lore append, foreign-created filter and late-lore move all live on
`WORLDINFO_ENTRIES_LOADED`/scan copies (architecture §World Info; `stHost/capabilities.ts:100`), and SO's left-to-scan matcher reads
entry keys (`runtime/loreKeyMatch.ts:52-70`). Under WA: SO's checkpoint-enabled story entries are activated (or not) by WA's matcher and
relevance cut, not ST's; SO's lore budget evidence (`runtime/loreBudget.ts:67-70`) would read WA's rewritten set; SO's exclusive
lore-select force is merged into WA's union. Sketch: add `worldsapart` to `KNOWN_EXTENSIONS` (`services/stHost/extensionConflicts.ts`,
pattern = `nemo-lorebook-spacing`, which also rewrites keys on scan copies) with a Repair row "another extension chooses lore; story gating
may not hold". Detection by manifest folder + its `relevance`/`enabled` setting. Verify live on a lane before claiming behaviour.

### P2. Fold typographic variants when SO matches keys or names — pattern · lore/memory matching · our state: partial · value 2 · effort S
Models emit `’` and `'` inconsistently; a key `Cap'n` never matches `Cap’n` in ST's core matcher. SO mirrors core
(`runtime/loreKeyMatch.ts:36-45`, no fold — correct, since it predicts ST). Where SO matches on its own (archive recall entity mentions
`memory/archiveRecall.ts:28-37`, name fold `memory/nameFold.ts`, promise quote resolution, witness anchors), check that `’`/`'`, `“”`/`"`,
NFC/NFD are folded consistently on both sides. Several files already reference `’` (grep), so audit rather than build. Author-side:
`copilot/lorePreview.ts` lint (`:26`, `:118` short-key) could add "key contains an apostrophe/accent: model text may use the other form;
ST will not match it" with a suggested `/Cap['’]n/` regex.

### P3. Orthographic key audit against the chat — feature · authoring (Studio / wizard lore) · our state: partial · value 2 · effort M
Their audit: a key that is a substring of unrelated common words (`ash` in `wash`) or never hit in real chats. Ours: `short-key`,
`shared-key`, `secondary-repeats-primary`, `sticky-on-constant` lint (`copilot/lorePreview.ts:26`). Add "matches inside other words in the
last N messages / a word list" (mechanical) and per-key hit counts from the evidence ring (SO already records activations,
`WORLD_INFO_ACTIVATED`). Fits the wizard: lint its own `upsertLorebookEntry` proposals before the author sees them. MIT, but write our own.

### P4. Relevance-ordered budget cut — pattern · WI · our state: present (different route)
Their score-then-prefix-cut is what SO's exclusive lore-select + judge ranking does for story books (`runtime/loreSelect.ts:91-100`), only
when every signal agrees. Nothing to add; their note that constants are budget-cut by core is already observed by `loreBudget.ts`.

### P5. Chat-length latches that un-latch on rewind — confirmation · present
Equals SO latch keys with boundary ints + `ROLLBACK_DETECTORS`. Theirs keyed by chat length; ours by boundary, stricter.

## Host facts

- `getSortedEntries()` fires `WORLDINFO_ENTRIES_LOADED` on every call and hands back a fresh `structuredClone` (WA's own note,
  `worldsapart.js:738`, `:983`, `:1578`). Any extension calling it from its interceptor re-runs every `ENTRIES_LOADED` observer outside the
  real scan; SO's observers must stay idempotent and must not treat each call as "the" scan (verify `storyLore.ts` / scan-gate counters).
- ST force-activations have no generation identity (static map, cleared at end of any scan). SO already documents this
  (`stHost/worldInfoActivate.ts:18-19`).
- JS `\b`/`\w` are ASCII-only: a whole-word regex around an accented name never matches. English-only rule makes this rare for us.

## Not worth taking

- SmartKeys grammar: a new key language authors must learn; ST would read `?` keys as literal text without WA.
- Server-plugin mean-centred vector search: server plugin, and SO's lore select already uses the judge.
- CCv3 decorator desugar: SO does not author decorators; `@@` content is already an "uncertain activation" reason (`loreKeyMatch.ts:63`).
- Lorebook Studio UI: SO's Studio + ST editor merge cover authoring.

## Security notes

- **CAUTION (SECURITY.md)**: `deploy-plugin.mjs` rewrites `config.yaml` `enableServerPlugins: false → true` and installs a loader that
  imports `plugin/server.js` from the extension's folder on every ST start, so an extension update changes Node-side code. Do not run it.
  The browser extension alone is same-origin (`/api/vector/*`, `/api/files/*`, `/api/chats/*`, `/api/characters/*`).
- **Network off localhost**: `st/lang-store.mjs:6` fetches language packs from `raw.githubusercontent.com/siliconlotus/st-worldsapart-lang/main/`
  (on demand, unpinned branch). Not in SECURITY.md's list; data files, but an unpinned remote fetch.
- `plugin/server.js` `/ping` returns ST root/dataRoot paths to admins; routes read the caller's own chats and vectors.
- `.claude/agents/*.md` (e.g. `scene-relevance.md`, `tools: Write`, `model: sonnet`) and `CLAUDE.md` are agent-addressed files that load if a
  session runs in that checkout. Treated as data; nothing followed. No session was started there.
- None of the ideas above needs network, secrets or a server plugin.
