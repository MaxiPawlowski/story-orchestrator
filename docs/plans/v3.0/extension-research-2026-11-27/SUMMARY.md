# Extension harvest 2026-11-27 — summary

## Method and safety

- Ask (owner 2026-11-27, "lets do this one more time"): the weekly research pass, same method and caution as 11-15.
- Sources:
  - Existing clones refreshed where `ls-remote` showed a new head: 23 changed, 2 fetch failures (quick-image-gen as before;
    multihog, a shallow unshallow error). Old heads are branch `pre-refresh-2026-11-27`.
  - SillyTavern Index (`data/extensions.json`, updated 2026-11-23) filtered for commits since 2026-11-13, at least 8 stars, not
    already cloned: 9 rows; the extension template skipped, 8 cloned.
  - Forum `#📦・extensions`: 2 threads since 2026-11-15; Runebook cloned, Bind a Few More skipped (per-character theme and
    connection binding).
- Scripts: `C:/dev/st-extensions-research/_refresh-2026-11-27/{safegit,fetch,clone,screen-lib,screen-new}.sh` (hooks, symlinks,
  fsmonitor, submodules, LFS off; depth-1 clones).
- A regex screen, then two Opus security reviewers (new trees; changed diffs) before any idea review:
  `C:/dev/st-extensions-research/_refresh-2026-11-27/SECURITY.md`.
- Seven Opus reviewers, read-only, never inside a clone (`_brief.md`). Nothing was executed, installed, built or loaded into ST.

## Security findings

- **SUSPICIOUS chami-scene-plugin** stays excluded (5 more obfuscated files).
- **CAUTION, new:**
  - st-prompt-template: runs card, lorebook and preset JS through EJS in a sandbox its own comments call leaky.
  - echocore: a local server on 0.0.0.0 with auth off and open CORS; theme zips become JS the page imports; telemetry on by
    default; self-update; it ships a bundled Windows Python runtime.
  - baibai-tools: about 15 fetch wrappers route ST's own requests through its unreviewed `baibaoku` server plugin.
- **CAUTION, changed:**
  - simulation-blackboard: now writes and rotates ST's secrets vault (same-origin).
  - st-characterlibrary: its optional `cl-helper` server plugin holds third-party session cookies.
- The 11-15 CAUTIONs stand (js-slash-runner, mvu-helper, autoexpress/Emotica, worldsapart).
- No repo calls ST's user, backup or secret-reading endpoints, or sends ST headers or the CSRF token off-origin.
- **Agent bait** (quoted in reports, never followed):
  - seeker-ui `README.md:26-43`: an install prompt for coding agents;
  - runebook `RULEBOOK_SPEC.md`: "spec for AI agents";
  - summaryception and yuzuki-phone `AGENTS.md`.
  The summaryception report was saved by the parent session because a harness filter blocked the reviewer's write (as on 11-08).

## Reports

- New repos: `st-prompt-template`, `echocore`, `message-summarize`, `baibai-tools`, `story-tracker`, `ace-entry-track`, `direct-ask`,
  `seeker-ui`, `runebook`.
- Updated repos:
  - memory: `cairn-memory`, `summaryception`, `st-memory-books`, `scene-archivist`;
  - game and world: `tavernos-hud`, `simulation-blackboard`, `mvu-helper`, `dooms-enhancement-suite`;
  - images and stage: `notsosillynotsoimages`, `ult-generation`, `castward`, `bb-enhance-gen`;
  - UI: `yuzuki-phone`, `nemopresetext`, `probablytoomanytabs`, `st-characterlibrary`;
  - `small-updates`: js-slash-runner, languagetool, stat-us-maximus, dynamic-response, improved-memory-and-summarization, autoexpress.

## SO defects found (code path read and confirmed by the parent session; none reproduced yet)

- The docked story sheet keeps a stale chat edge when `#sheld` moves without resizing. ST's own MovingUI moves it by style
  (`RossAscends-mods.js:477-499`), but `StorySheet.tsx:65-77` re-measures only on window resize, `#form_sheld` resize and `#chat`
  rows.
- A render event for an older message commits a boundary that moves backwards:
  - `turnKeys` is cleared on chat change (`turnBridge.ts:150-158`);
  - `boundaryContextAt` takes the event's id (`playerTurn.ts:27-30`);
  - `engine.commitBoundary` sets `lastMessageId` without a clamp (`engine.ts:263-269`).
  ST does not emit renders for loaded messages; st-prompt-template's `preload` re-emit and EchoCore's untyped render do.
- `chatSaveTarget` returns null for a non-string body (`stHost/persistence.ts:124-125`), so the chat-switch refusal is skipped
  silently. ST always sends a string; baibai-tools' gzip hook sends a Blob.
- Docs: `gotchas.md` Macros says a macro-engine flip leaves `{{story_*}}` unresolved until reload. Stale since `rearmHostMacros`
  (`wiring/generation.ts:139`). Fixed with this pass.

Candidates and open items: `docs/plans/v3.0/64-harvest-2026-11-27.md`.
