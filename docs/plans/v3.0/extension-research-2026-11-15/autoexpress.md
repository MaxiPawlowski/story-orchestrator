# autoexpress (now Emotica) — 2026-11-15 harvest

meta: https://github.com/deepratna-awale/Emotica (was AutoExpress) · `pre-refresh-2026-11-15..41b4c8c` (15 commits, 241 files, mostly
renames + dependency bumps) · **MIT** · SECURITY.md verdict **CAUTION (stands)** · read: `git log`, `diff -M --stat`, full diff of
`sillytavern/index.js` and `manifest.json`, `emotica_core/live2d/fixed_pose.py` header and function list · skipped (security note
only): `emotica_mcp/*`, `skills/emotica/SKILL.md`, `AGENTS.md`, backends, frontend, undress/garments chain (adult content) ·
prior: `docs/plans/v3.0/extension-research-2026-11-08/autoexpress.md` (P1 expression prompt craft, P2 intensity/denoise, loop keying).

## What changed

- Rename to Emotica. The ST extension diff is identifiers, copy and a settings fallback to the old key
  (`sillytavern/index.js:56` `all[MODULE] || all.autoexpress`); behaviour unchanged, still a thin client to the local app.
- App side: MCP server + agent skill, `sdmux` for the WebUI layer, classic-UI parity, docs.
- Live2D: build a kit from one picture by "undressing" it in its own pose, a fixed-pose runtime with 28 emotions and touch reactions
  (`emotica_core/live2d/fixed_pose.py`, new).

Nothing in the extension diff changes the 11-08 verdicts; the prior P1/P2 stand as written.

## How it works (new, worth knowing)

- Fixed-pose runtime (`fixed_pose.py:1-19`): a model that keeps the picture's pose never drives arm/hand/leg parameters
  (`POSE_PREFIXES`, `:28`), only head, body lean/sway, breathing, eyes, brows, mouth.
- Every emotion **resets all face parameters it does not set** (`RESET`, `:33-37`; `build_expression`, `:126-127`), so nothing from
  one emotion sticks into the next.
- `happy_eyes` (`:267-268`): "the eyes close first, the smile switch fades in only while the lids are shut, then they reopen" — an art
  swap hidden under a blink instead of a visible cross-fade.
- Idle (`:342`): breathing alternating shallow and deep, slow sway, blinks; reactions eased pose to pose (`_ease`, `:159-172`).

## Patterns for SO

### P1. Swap live-head expression art under a blink — pattern · sprites (39 motion / live head) · absent · value 2 · effort S
What: hide the change of drawn expression art inside a forced blink rather than cross-fading two faces. Their evidence:
`fixed_pose.py:267-268`. Our state: `src/sprites/liveHead/drawn.ts:240-244` cross-fades the previous drawn art over
`drawnConfig.crossfadeMs`; the blink driver (`src/sprites/liveHead/drivers.ts:30-32`) runs on its own seeded schedule. During a
cross-fade both eye sets show at partial alpha (double-exposed eyes/brows). Fit: presentation only, deterministic (blink timing is
already seeded per cycle). Sketch: when `showLook` changes art and `cut` is false, drive `eyeOpen` to 0 over ~80 ms, switch at the
closed frame with no fade, reopen; keep the cross-fade for mouth-only changes. Rate it blind against today's cross-fade before
adopting (sprite quality is rated, not assumed). Not applicable to SDXL still sprites.

### P2. Reset unspecified face channels per expression — test-idea · live head · probably present · value 1 · S
Their evidence: `fixed_pose.py:33-37,126-127`. SO's live head selects one texture per label (`expressionTexture`,
`src/sprites/liveHead/expressions.ts:31-39`) rather than stacking parameter sets, so stacking cannot happen today. Keep as a test idea
if per-expression parameter offsets are ever added: a test that label A → B → neutral returns every parameter to rest.

## Not worth taking

- Live2D undress/garment layering: adult content chain; SO's live head builds layers from accepted art, not by removing clothing.
- MCP server / agent skill: drives the companion app and remote GPUs; SO's GPU work goes through the broker and the owner's "resume".
- Touch reactions (boop/pat/poke): Live2D-player feature; SO's stage has no pointer interaction model and no story reason for one.

## Suspected SO defects

None from this diff.

## Security notes

- Companion app unchanged risks (SECURITY.md): `EMOTICA_HOST=0.0.0.0` default, unhashed frontend zip download from GitHub releases
  (falls back to `latest`), `emotica_core/civitai_key.py` key scavenging, install/RunPod scripts.
- New `emotica_mcp/`: refuses non-loopback binds without a token and has DNS-rebinding protection, but `EMOTICA_MCP_LOCAL_FILES`
  defaults **on**: its image tool accepts a local file path or any http(s) URL and uploads it to the app (which may drive a remote
  WebUI).
- Agent-addressed text (not acted on): `AGENTS.md` keeps "Don't run them on a laptop or a shared desktop: rent one" and "don't add AI
  attribution lines, co-author trailers"; `skills/emotica/SKILL.md` and the MCP `instructions` string steer agents to drive the app and
  remote GPUs.
- The ST extension file alone is fine (talks only to the local app). P1/P2 need nothing from the app, no network, no secrets.
  MIT: reuse allowed with notice; nothing copied.
