# ST CharacterLibrary — 2026-11-27 harvest

meta: https://github.com/Sillyanonymous/SillyTavern-CharacterLibrary · `pre-refresh-2026-11-27..51fbd08` (2 commits, 7.2.2 → 7.2.4,
11 files +174/−71) · **AGPL-3.0: ideas only** · read: full diff outside `extras/`; `extras/cl-helper/index.js` diff skimmed only for
what it talks to · prior: `docs/plans/v2.4/extension-research/st-characterlibrary.md`.

## What changed

- JanitorAI renamed its session cookie (`sb-auth-auth-token` → `sb-<project>-auth-token`); UI hints, toasts and parsers updated
  (`app/library.html`, `app/library.js`, `modules/providers/*`).
- `cl-helper` server plugin learns the new cookie name, decodes the JWT for user claims, injects a session into its headless
  browser, reports Cloudflare Turnstile failures (`extras/cl-helper/index.js` +207/−71).

## Patterns for SO

None. The change is third-party card-site login plumbing; SO creates cards through the wizard and never browses card sites.

## Host facts

None new.

## Not worth taking

- All of it: provider auth, cookie parsing, headless-browser session injection.

## Suspected SO defects

None from this repo.

## Security notes

- SECURITY.md: **CAUTION** (moved from CLEAR this refresh). `extras/cl-helper/` is an optional ST **server plugin** that spawns a
  headless Chromium/Edge with `--remote-debugging-port` (`index.js:2771`, `:2935`), logs into several card sites on the user's
  behalf, stores their session cookies/tokens, and proxies requests to those sites. The diff deepens the JanitorAI cookie handling.
  Tokens go only to janitorai.com; no ST secrets, no ST headers off-origin.
- Do not install the plugin. Nothing above would need it; nothing is proposed.
- No agent-addressed text in the diff.
