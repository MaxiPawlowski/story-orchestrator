# Direct Ask — 2026-11-27 harvest

meta: virgilianshailer/direct-ask · head `79fe8d1` (v1.0.6, 2026-11-22, one squashed commit) · **MIT** · new repo · read: README,
`index.js` 1-152 (prompts, call helpers, token estimate), 316-600 (targets, `askLLM`, narration, chat inject), the function index
for 600-1599 (UI, caption, ComfyUI/AutoIllustrator visualize, slash commands) · skipped: modal DOM, drag/resize, translation,
ComfyUI workflow filling · SECURITY-new.md: CLEAR.

## What it is

A floating panel beside the chat with two targets:
- **OOC assistant**: "break character and answer as the player's helper", with or without the RP context (last N messages, budgeted).
- **Character interview**: pick a chat member, who answers in character, out of scene.

Extras:
- shortcut buttons (Time, Location, POV, Weather, Who's here, Summary, Mood);
- two INJECT shortcuts (Random Event, Plot Twist) that generate a narrator scene and push it into the chat;
- an image caption for attached pictures;
- an AutoIllustrator/ComfyUI "visualize this reply";
- slash commands `/ask`, `/direct`, `/inject-event`.

Q&A history lives only in the panel; nothing it answers is saved to the chat, except injects.

## How it works

- **OOC path avoids the character pipeline** (`index.js:98-113`, `:529-541`). `generateRaw` sends only the system prompt plus its
  own prompt. Their stated reason: `generateQuietPrompt` brings card, persona, post-history "stay in character" and `force_name2`,
  which sit after the OOC instruction and pull the reply back into voice. The interview path uses `generateQuietPrompt` on purpose.
- **Reminder last** (`PROMPT_OOC_REMINDER`, `:24-28`, appended after the question, `:504`). The comment says "the last thing a
  model reads wins".
- **Player-perspective clause in groups** (`:416-424`): answer POV/location from the player's character, "everyone else are NPCs".
- **History budget** (`:443-491`). It walks the chat newest-first under `maxPromptTokens` with ST's `getTokenCount` (char/4
  fallback). It never trims the card or system prompt; it warns instead.
- **API shape probe** (`:84-91`). ST moved `generateRaw`/`generateQuietPrompt` to a single options object; `fn.length === 0`
  detects it, avoiding a retry that re-ran generation on any error.
- **Inject** (`:557-593`). Narration via `generateQuietPrompt`, then `chat.push` + `addOneMessage` + `saveChatConditional`, as
  `name: "Narrator"`, `extra.type: "narrator"`, `is_system: false`. **No `MESSAGE_RECEIVED`/`CHARACTER_MESSAGE_RENDERED` is
  emitted.**
- **Interview target list** (`daChatTargets`, `:316-341`): group members by avatar, else the open character.

## Patterns for SO

### P1. Starter questions in player Ask, answered from state first — feature · Ask / player UI · our state: absent · value 2 · effort S
- What: one-click questions ("Where am I, who is here?", "What happened so far?", "What is still open?").
- Their evidence: `DEFAULT_SHORTCUTS` `:44-54`.
- Our state:
  - Player Ask has a free-text box only (`components/studio/AskBox.tsx:59` placeholder).
  - Its tools are `searchKnowledge`, `readKnowledge`, `readPlayed` (`copilot/agent/ask.ts:37`).
  - The answers already exist in code: `runtime/playerProjection.ts` sections now/recently/threads/quests via `narrative.ts`.
- Sketch:
  - Three chips under the player AskBox.
  - Each renders the matching projection section directly, with no model call; the free box stays for anything else.
  - Player-safe by construction (the projection is the only source), "fewer chores".
- Overlaps the Play page tabs; the chip value is inside the Help panel mid-turn.
- Skip if the owner finds the Play tabs enough.

### P2. Out-of-scene character interview — feature · player / talk · our state: absent (neighbour: plan 63) · value 2 · effort M
- What: the player asks one member a question outside the scene. The member answers in character; the answer never enters the chat,
  memory or a boundary.
- Theirs: `:395`, `:526-529`.
- For SO this collides with the privacy rules:
  - an in-character answer needs that member's private block, which holds secrets the member keeps from the player;
  - "out of scene" framing invites the member to tell the truth;
  - the owner plays the campaign blind.
- Safe shape: build only from what that member said on screen plus the card's public look (`publicLook`), never their private
  block, quest or codex. That cuts fidelity a lot.
- Better home: plan 63 (off-stage messages, phone tab, reply chip). A player reply there is in-story and goes through the normal
  turn and read path, so no new privacy surface.
- Fold as a 63 unresolved question ("may the player start a thread?"), not a new row.

### P3. Conflict/fixture: messages added with no turn event — test-idea · TurnBridge / extension conflicts · our state: unknown · value 2 · effort S
- Their inject adds a real chat row with `addOneMessage` and no `MESSAGE_RECEIVED`/`RENDERED` (`:569-593`). Other extensions do the
  same (Deep Swipe, 58 G3).
- SO commits only at rendered reply boundaries (`runtime/turnBridge.ts:16-20`). So the narrator row is first seen inside the next
  boundary's window. That is right for reads, if `chatLength` accounting and rollback detection tolerate a row that appeared between
  boundaries without an event.
- Fixture (no-model lane, page JS):
  1. Append a narrator row the same way.
  2. Send a real turn.
  3. Expect one boundary whose window includes the row, no rollback, no `chatLength` mismatch warning.
  4. Then delete the row, expecting one rollback.
- Fold into 58 G3's fixture (same shape: a silent chat mutation).
- An extension-conflict row is not warranted unless the fixture fails.

### P4. Last-position reminder for role adherence — test-idea · side-call prompts · our state: n/a · value 1 · effort S
- SO's own side calls go through Connection Manager with their own message arrays (`services/stHost/modelReply.ts:177`), not ST's
  character pipeline, so the drift they fight does not apply.
- The idea only matters for any SO quiet run that keeps the character pipeline. None found: no `generateQuietPrompt` or
  `generateRaw` in `src/` outside the generated guide text.

## Host facts

- `generateQuietPrompt` runs the full character pipeline (card, persona, post-history instructions, `force_name2`). `generateRaw`
  sends only the given system prompt + prompt and skips extension prompts and interceptors. Author claim (`:93-113`); consistent with
  ST's quiet path.
- In a group, a quiet generation drafts the last speaker (or the first member), not the character named in the prompt
  (`public/scripts/group-chats.js:1008-1013`, verified). So Direct Ask's "interview member B" runs with member A's card whenever A
  spoke last. This is their bug, but it matters for anything SO might build on quiet runs.
- `generateRaw`/`generateQuietPrompt` take one options object in current ST; old positional builds report a non-zero `length`
  (`:84-91`, author claim).

## Not worth taking

- INJECT Random Event / Plot Twist from the player panel: a player-driven twist bypasses the director and checkpoint graph. Author
  "Nudge" already exists for steering; the owner plays fresh.
- OOC assistant over the full raw chat: SO's player Ask must stay on `playerProjection` (held secrets, unreached names withheld).
- Image caption of an uploaded picture, translate button, floating window: no SO need.
- Its own ComfyUI client (`:1231-1270`): SO's image path goes through the media plugin and GPU broker.

## Security notes

- CLEAR (SECURITY-new.md). It uses same-origin `/api/backends/chat-completions/generate` and `/api/extra/caption`
  (`:1115-1153`), probes `/api/translate*` and `/api/plugins/translate*` (`:200-205`), and GETs `/csrf-token` for its own POSTs
  (`:217`).
- ComfyUI `/prompt`, `/history`, `/view` go to a user-set URL or ST's `sd.comfy_url` (`:1172`, `:1233-1263`). A non-loopback
  ComfyUI URL would send prompts off the machine; that is user configuration.
- `injectToChat` saves the chat with `saveChatConditional` right after pushing. ST binds a save to the chat open when it runs
  (gotchas), so an inject racing a chat switch could write into the wrong chat. This is an integrity risk of the extension, not a
  security one.
- Nothing in the repo is addressed to an AI agent. "You are a helpful AI assistant" is its own model prompt.
- Ideas above need no network, secrets or server plugin.
