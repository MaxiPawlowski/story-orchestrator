# Simulation Blackboard — 2026-11-27 harvest

meta: `pre-refresh-2026-11-27..62483d7` = 1 commit (1.19.0 → 1.20.0, "separate simulation connections and profile key entry"),
26 files, +1490/−50 · **AGPL-3.0: ideas only** · SECURITY.md: CLEAR → **CAUTION** (vault writer) · read: CHANGELOG/README diff,
`simulation-connection.js` (new, whole), `preset-compatibility.js` and `private-host.js` diffs · skimmed: `simulation-connection-secrets.js`
per SECURITY.md notes · skipped: tests, dashboard, settings UI · prior: `docs/plans/v3.0/extension-research-2026-11-08/simulation-blackboard.md`
(P1 evidence-source classes, P2 paraphrase weighting), `docs/plans/v2.8/extension-research-2026-10-21/`, `-2026-10-14/`.

## What changed

- 1.19.1: reasoning-tag removal in history rewritten as a forward-only scan (the old regex pair was quadratic on repeated unclosed
  `<think>` openers; an unfinished block still hides its tail) (`preset-compatibility.js:23-65`).
- 1.19.2/1.20.0: an optional "simulation connection": world preparation, dice and checks run on a saved Chat Completion profile, only
  the narration and its rewrites on the main connection (`preset-compatibility.js:235`, `private-host.js:125-127`). The profile is
  resolved without switching ST's active settings (`simulation-connection.js:64-140`), fingerprinted (SHA-256 of profile, preset,
  proxy, resolved settings, secret id), frozen into the turn's checkpoint and re-checked on Resume; a changed profile stops the turn
  instead of falling back (`private-host.js:57`, `:120`).
- A key-entry field writes the provider key into ST's secrets vault (`/api/secrets/write`, then `rotate` back), which is why SECURITY.md
  moved the repo to CAUTION.

## Patterns for SO

Nothing new to build. Two notes, both already covered:

- Per-role routes: SO resolves a route per pass role (`runtime/passProfiles.ts` `resolveRoute`) and calls the profile through Connection
  Manager, never switching ST's active connection; a routed role that does not answer is the `model-role-outage` check. Their freeze-and-
  refuse-on-change is for a resumable multi-call turn; SO has none on the play path (11-08 report, "Not worth taking").
- Forward-only reasoning strip: SO's `stripReasoningBlocks` (`src/extraction/parse.ts:58-70`) strips leading blocks only and returns
  `""` on an unterminated opener, so it has no backtracking scan over the whole history. No change.

## Host facts

- Connection Manager's Chat Completion route with `includePreset: true` starts from a clone of the ACTIVE `oai_settings` and overlays
  only the keys the profile's preset carries (`public/scripts/custom-request.js:587-592`), then fills `custom_url` profile → preset →
  active settings (`:595-598`). So a side call on a profile whose preset omits a key inherits the narrator's live value: for a `custom`
  source `custom_include_body`/`custom_exclude_body`/`custom_include_headers` (`openai.js:2922-2927`), and for any source
  `enable_web_search`, `request_images` (`openai.js:2822-2823`), `reasoning_effort`. Their code blanks exactly these before resolving
  (`simulation-connection.js:70-74`, `:83`). SO already knows the `custom_include_body` half (`src/services/stHost/hostTypes.ts:85`,
  `connectionProfiles.ts:80`); the web-search/request-images inheritance is the same mechanism. Reverse proxy is not inherited:
  `extensions/shared.js:457-458` passes `reverse_proxy: undefined`, which `createRequestData` spreads over and then deletes
  (`custom-request.js:428-452`).
- ST's logit-bias calculator reads the globally active model's tokenizer, so a bias preset on a side profile with another tokenizer
  applies the wrong token ids (their comment `simulation-connection.js:81-83`; not verified in ST, SO sends no bias).

## Not worth taking

- Key entry into ST's vault from an extension: the owner types keys into the ST UI (AGENTS.md); SO never touches secrets.
- Frozen connection fingerprint with resume refusal: no resumable multi-call play turn in SO.
- Tool-capable source allow-list: SO's authoring tool route already decides per profile (`stHost/profileToolBridge.ts`).

## Suspected SO defects

None from this diff.

## Security notes

- **CAUTION (new):** `simulation-connection-secrets.js` writes and rotates ST's secrets vault (`/api/secrets/write`, `/rotate`, masked
  `/read`, SECURITY.md). Same-origin and honest, but a vault writer: do not install for ideas, and nothing above needs it.
- `resolveSimulationConnection` imports ST's `secrets.js` to read `secret_state` (active key ids, no values) (`simulation-connection.js:144-155`).
- No agent-addressed text in the diff. Nothing proposed needs network, secrets or a server plugin.
