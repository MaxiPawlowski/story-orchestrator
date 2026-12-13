export interface SettingCopy {
  label: string;
  help: string;
}

export const copy = (label: string, help: string): SettingCopy => ({ label, help });

export const SETTING_COPY_TOOLS = {
  "diagnostics.feedback": copy(
    "Count swipes, edits and flags",
    "Each reply, swipe, edit, regenerate, delete, empty send and Flag is noted in this chat with the turn it belongs to, the place in the story "
      + "and which switches were off, so a later report can show which features draw the most swipes and edits. Flag also keeps the turn's "
      + "timings and story blocks so the moment can be replayed as a test. Nothing is sent anywhere and no prompt reads it.",
  ),
  "sidePass.loreBudget": copy(
    "Wait at most 1.5 s for the lore pick",
    "A reply waits at most 1.5 seconds a turn for the judge's lore pick. After a busy judge in the last minute it is not asked twice while you wait; "
      + "the word match stands in and the judge's late answer serves the next characters of the round.",
  ),
  "sidePass.directorSkip": copy(
    "Ask the director only when needed",
    "The speaker director's model call runs only when the judge and the rules have not already chosen and more than one character could speak. "
      + "When both are needed they run at the same time and the first answer wins.",
  ),
  "sidePass.innerWait": copy(
    "Never wait twice for the inner voice",
    "A reply waits once, at most 3 seconds, for the character's inner voice: not again for a second try, and not at all for one prepared ahead "
      + "that has been running longer than that. A late inner voice still serves the next swipe. The inner voice stays on.",
  ),
  "sidePass.sideSlot": copy(
    "Side calls on their own server slot",
    "On a plain llama.cpp server started with two or more slots, background calls go to the last slot and replies to the first, so the "
      + "reply's prompt cache is kept. Nothing changes on the local controller or a one-slot server.",
  ),
  "sidePass.cadence": copy(
    "Fewer calls nobody uses",
    "In a chat where nobody reviews curator cards, the curator runs at checkpoint changes only and lore creation only for a name no entry covers; "
      + "the living director on a local model pauses after two refused drafts at one place; shadow polish asks once a turn.",
  ),
  "sidePass.judgeLanes": copy(
    "Judge calls a reply waits on go first",
    "Judge calls the next voice or a visible reply waits on (the speaker pick, the lore pick, the continuity note, the picture cue) skip ahead of "
      + "background judge checks, and one judge slot is kept free for them. Background checks still run, just behind.",
  ),
  "sidePass.stallBackoff": copy(
    "Stall re-checks back off",
    "When the story waits at one place, the re-read of the whole stretch runs every 3 turns. With this on, a re-check that keeps finding the same "
      + "things missing waits 3, then 6, then 12 turns, and starts over when what is missing changes or a gate value moves. Fewer long model reads in a long stall.",
  ),
  "copilot.enabled": copy(
    "Enable the wizard",
    "Turns on the story wizard in the Studio and the author's suggestion tools. It uses your authoring model and costs calls only while you use it.",
  ),
  "copilot.ask": copy(
    "Ask questions",
    "Ask in Help, the wizard or /story ask. It only reads; while you play it knows only what you have seen. A few model calls per question.",
  ),
  "copilot.askStarters": copy(
    "Starter questions in Ask",
    "While you play, Ask offers \"Where am I?\", \"What happened?\" and \"What is still open?\" when the story has something to say about each. "
      + "A click fills the question box and sends nothing. Built only from what you have seen.",
  ),
  "copilot.tryLine": copy(
    "Try a line in the Studio",
    "Diagnostics in the Studio gets a box where you type one player line and see which character topics it raises and which commitment evidence it passes. "
      + "Runs in code, no model call.",
  ),
  "copilot.situationRecipes": copy(
    "Situation recipes in the wizard",
    "When you ask the wizard for a quest, it can start from one of six situation recipes (rival claims, a disputed truth, a costly rescue, a negotiation, "
      + "a promise under pressure, a chance that runs out) and asks which fits. Each arrives with invented example content for you to rename. No model call of its own.",
  ),
  "copilot.regexLint": copy(
    "Warn about risky pattern keys",
    "A lorebook key written as a pattern that can match an empty message, or that nests repeats such as (a+)+, gets a warning on the wizard's lorebook cards.",
  ),
  "worldInfo.gatingMode": copy(
    "How story lorebook entries switch on",
    "Per chat (the default): entries rest off in their lorebook files and each chat sees its own story's entries switched on. "
      + "File writes: entries are switched on and off in their lorebook files as a chat moves.",
  ),
  "worldInfo.scanMemory": copy(
    "Memory text can trigger lore",
    "Established facts, scene history and the current guidance join every lorebook scan, so an entry whose keys they mention can activate. "
      + "What characters privately know never joins it.",
  ),
  "worldInfo.lateLore": copy(
    "Per-turn lore after the history",
    "Story lorebook entries that come and go turn by turn (keyword and lore-select picks) are placed a few messages from the end of the chat instead of beside the character card. "
      + "Their text and order stay the same; the start of the prompt stays the same from turn to turn, so a local model can reuse it and answer sooner.",
  ),
  "stagecraft.curatorEnabled": copy(
    "Lorebook curator",
    "A background helper that reads what has happened and proposes changes to the story's own lorebook. It only touches the lorebooks the story lists, "
      + "keeps its changes in this chat (the book file stays as written), and never changes story progress or memory.",
  ),
  "stagecraft.acceptMode": copy(
    "Curator changes",
    "Ask me first: you approve each change. Apply on their own: every change to an existing entry lands at the next reply, constant (always-on) entries included; a new entry still waits for you. "
      + "Never apply: only show what it would do.",
  ),
  "stagecraft.meanwhileAcceptMode": copy(
    "Off-stage events",
    "For stories whose characters have plans: when the story moves on or a scene ends, the memory model proposes one short thing a character did off stage toward that plan. "
      + "Automatically: each one is accepted at once and reaches only that character at the next reply. I accept each one: it waits for you in Author view. Do not propose: no calls are made.",
  ),
  "stagecraft.livingEnabled": copy(
    "Living stories write ahead",
    "For a story with a living premise: when play reaches its last written turning point, the story director writes the next one from the premise, the canon and "
      + "the threads you opened. It never writes behind you or into memory, and a swipe takes back what a reply led to. Off: a living story stops at its last turning point.",
  ),
  "stagecraft.branchingEnabled": copy(
    "Branch when the player goes off script",
    "When what you commit to doing fits none of a turning point's ways forward (the judge says so twice in a row, or once with near certainty), the story director writes a short "
      + "branch that follows you and rejoins the story further on. Questions and refusing a route never branch by themselves. At most one branch per turning point; a swipe takes it back.",
  ),
  "stagecraft.prefetchEnabled": copy(
    "Prepare one more way forward",
    "When you reach a turning point that has ways forward, the story director writes one more way out of it in the background, before you need it, so going "
      + "off script finds a road already there. Only for the turning point you are at, never further ahead, and it counts as that turning point's one branch. "
      + "Needs branching on.",
  ),
  "stagecraft.createEnabled": copy(
    "New lorebook entries",
    "The curator may also propose a NEW keyed entry for a person, place, group or thing that at least two established facts name and no entry covers yet. "
      + "Only in the lorebooks the story lists, never beside an excluded or checkpoint-switched entry, at most the story's limit per chat. "
      + "Every new entry waits for you, whatever the curator setting, and a rollback deletes it unless you edited it. Its model is the Lore creation task.",
  ),
  "stagecraft.createRequireMeasured": copy(
    "Only on a measured model",
    "Propose new entries only when the Lore creation model has passed the create measurement. Off: any model may propose, and the card says it is unmeasured.",
  ),
  "stagecraft.wardenEnabled": copy(
    "Continuity warden",
    "After each character reply, the judge checks it against the story's established facts and scanned lore; when it breaks one, the next reply's prompt restates it once. "
      + "This switch covers only that continuity check. The other reply checks (your part, house rules, attention, voice, ideas) share the same warden call "
      + "under their own judge use switches, so warden calls can still appear with this off. "
      + "Needs the judge. Sends the reply, up to 40 facts and the tracked values.",
  ),
  "stagecraft.wardenAcceptMode": copy(
    "Warden notes",
    "Ask me first: you approve each note. Add them on their own: notes go into the next prompt without you seeing them.",
  ),
  "stagecraft.agencyAcceptMode": copy(
    "Notes about the player's part",
    "When a reply writes what only you do, say or decide, or ignores what you just said, the next reply's prompt carries a one-line reminder. "
      + "Add them on their own (the default): the reminder goes in without anyone approving it. Ask me first: it waits like the other notes. "
      + "Only replies are checked; your own messages are never changed.",
  ),
  "judge.enabled": copy(
    "Use the judge",
    "A second, fast model for yes/no and pick-one decisions. Each use can be switched off on its own and says what it sends. "
      + "It never receives character cards, persona text, other chats or the key.",
  ),
  "judge.driftSample": copy(
    "Keep a few judge answers for a drift check",
    "About 3 in 100 judge answers (at most 24 a session, 4 per check) are kept in this chat with the question they answered, so a later check can compare "
      + "the judge with a reference reader and tell whether it still meets the level it was measured at. Nothing more is sent while you play, and it never changes where a use runs.",
  ),
  "judge.uses": copy(
    "Judge uses",
    "Each use answers one kind of question for the story. Switch off any you do not want; the story falls back to its usual path.",
  ),
  "judge.provider": copy(
    "Where this use runs",
    "Which provider answers this use. A provider that was not measured for a use is refused, and the use takes its usual path. "
      + "The attention and voice checks share the warden's call, so they take the warden's provider and have none of their own.",
  ),
  "judge.expansion.variants": copy(
    "Outlines per gap",
    "Write this many outlines for each gap in the story and keep the best one. Each extra outline is another run of the story model.",
  ),
  "judge.expansion.pick": copy(
    "Best outline picked by",
    "Who picks the best outline: the judge's score, or the story model.",
  ),
  "image.enabled": copy(
    "Allow automatic illustrations on this install",
    "Lets stories and the automation below draw pictures through SillyTavern’s configured image backend. An image-prompt model is optional; without one, a template uses the current scene.",
  ),
  "image.backend": copy("Image backend", "Use SillyTavern’s configured Image Generation service, or advanced ComfyUI recipes through the optional media plugin."),
  "image.automation.mode": copy(
    "When pictures are drawn",
    "Story: at the moments each story asks for. Every N: every few of your turns, plus those moments. Model requests: when the model asks. Manual: only when you ask.",
  ),
  "image.automation.everyN": copy(
    "Every N turns",
    "Draw a picture on the first reply of every this many of your turns (the greeting never counts). Lower draws more often and keeps the GPU busier.",
  ),
  "image.automaticRoute": copy(
    "How automatic scene pictures are drawn",
    "Auto: when every visible character (one or two) has a prepared current look, draw from their reference pictures with the Qwen edit route; "
      + "otherwise SDXL from tags. SDXL: always tags. References: only from reference pictures, skipping the picture when that is not possible. "
      + "Auto is still being compared with SDXL in a blind pilot; choose SDXL to keep the earlier behaviour.",
  ),
  "image.directorProfileId": copy(
    "Image-prompt model",
    "The Connection Manager profile that turns the scene and the story's visual direction into a picture prompt. Separate from the chat model.",
  ),
  "image.comfyUrl": copy(
    "ComfyUI address",
    "Where your ComfyUI server listens. When text and image models share a GPU, use the GPU broker for your text profiles.",
  ),
  "image.safeMode": copy(
    "Avoid explicit imagery",
    "Adds safety terms to every picture prompt and skips explicit requests.",
  ),
  "image.purposes.*.checkpoint": copy("Model",
    "The ComfyUI model this kind of picture uses. Left on automatic, it uses the one installed model of the recipe family; with none or several, Setup asks you to choose."),
  "image.purposes.*.family": copy("Recipe family", "Choose the workflow family supported by your installed checkpoint. A file name alone does not identify its architecture."),
  "image.purposes.*.quality": copy("Quality", "Base is faster; hires adds an upscale pass and takes longer."),
  "image.purposes.*.aspect": copy("Shape", "The picture's proportions. Auto lets the image-prompt model choose."),
  "image.purposes.*.shot": copy("Framing", "How close the camera is: from a close-up to a wide view."),
  "image.purposes.*.placement": copy("Where it appears", "In the message, as its own message (posted before your next message, so the reply stays last), or as the chat background."),
  "image.purposes.*.candidates": copy("Pictures to choose from", "Draw this many and keep the best. Each extra one costs another render."),
  "image.purposes.*.directorMayOverride": copy("Let the image-prompt model pick another model", "The image-prompt model may switch this picture to a different image model when it fits better."),
  "image.purposes.*.extraPositive": copy("Always add", "Words added to every prompt of this kind."),
  "image.purposes.*.extraNegative": copy("Always avoid", "Words added to the avoid list of every prompt of this kind."),
  "sprites.enabled": copy(
    "Show character sprites that change expression as replies stream",
    "Shows the speaking characters on a small stage, and changes their expression with the reply. Needs a sprite pack for each character.",
  ),
  "sprites.stage": copy(
    "Show the stage",
    "With Visual Novel mode: only while SillyTavern's /vn mode is on. Always: in every chat that has sprites.",
  ),
  "sprites.profileId": copy(
    "Expression model when the judge is off",
    "Which profile picks expressions when the judge cannot. Same as the image-prompt model by default.",
  ),
  "sprites.focus": copy("Dim whoever is not speaking", "Fades the characters who are not talking, so the speaker stands out."),
  "sprites.effects": copy("Stage effects",
    "Full: characters step in and out, hop when they start speaking, react to expression changes, sway at rest, and the stage fades "
      + "between scenes, darkens with tension and shows a card on a new chapter. Calm: fades, scene transitions, the tension vignette "
      + "and the chapter card only. Off: none of it. Reduced motion in SillyTavern or your system, and a story that switches motion off, keep only short fades."),
  "sprites.breathing": copy("Idle breathing", "A slow, small movement so sprites do not look frozen. Turn it off to save a little work on slow machines."),
  "sprites.liveHead": copy("Live close-shot head",
    "Animates a close shot when this member's look has a rig: breathing, blinks, gaze, body sway, swinging hair locks and small gestures. "
      + "Expressions show the pack's own expression sprite on the same rig when it lines up with the neutral one. "
      + "Falls back to the static sprite. Reduced motion and the story's motion setting stop movement."),
  "sprites.liveHeadFrames": copy("Drawn eyes and mouth on the live head",
    "Uses this look's blink and mouth frames for closed eyes and mouth shapes on a live close shot. Without mouth frames the head moves its own lips only a little."),
  "sprites.blink": copy("Blink", "Uses eyes-closed frames when the sprite pack has them. Reduced motion switches this off."),
  "worldInfo.lorePins": copy("Lore for where you are",
    "Adds the lore entry a story binds to the current place, and to a place or person just met, to the next replies, even when no keyword names it. "
      + "An entry the story keeps switched off, or one that would give away a secret, is left out."),
  "worldInfo.seededChance": copy("Same lore on a swipe",
    "Decides a story lorebook entry's trigger chance once per turn from a seed, so swipes and replays of that turn get the same lore. Sticky entries keep SillyTavern's roll."),
  "worldInfo.budgetEvidence": copy("Record lore cut by the budget",
    "Watches each reply's World Info scan and records which story lorebook entries matched but did not fit SillyTavern's lore budget. Read only; nothing is changed."),
  "worldInfo.lexicalFallback": copy("Word-match lore when the judge is silent",
    "When the judge cannot answer in time, forces the two story lore entries whose words best match the recent chat instead of none. No model call."),
  "worldInfo.lexicalPrefilter": copy("Ask the judge about the best word matches only",
    "When a story has more than 12 lore entries to choose from, asks the judge only about the 12 whose words best match the recent chat. "
      + "Fewer judge questions; may miss an entry the words do not name. Off: in testing it dropped about half of the judge's picks."),
  "worldInfo.lexicalTiebreak": copy("Break lore ties by word match",
    "When the judge rates two lore entries the same, the one whose words better match the recent chat goes first."),
  "worldInfo.holdRound": copy("Keep the lore picks for a round",
    "Asks the judge about lore once per message of yours and keeps the answer while the other characters reply, unless the checkpoint changes or a new entry is named. Fewer judge calls."),
  "worldInfo.preferKnown": copy("Prefer lore you have met",
    "Lowers a lore entry about a person, place or thing you have not met yet a little in the judge's ranking, and never forces it by word match. Characters can still know it."),
  "worldInfo.loreLifetime": copy("Lore ends with its chapter",
    "Lore a checkpoint switches on ends when the story leaves that checkpoint's chapter, or at the checkpoint the story names, unless the story marks it lasting. "
      + "Off: it stays on until a checkpoint switches it off."),
  "worldInfo.loreWhile": copy("Lore while a gate holds",
    "A story's lore_while rows switch lorebook entries while their gate holds and back when it stops. Off: those entries stay off, as if no gate held."),
  "worldInfo.loreState": copy("Tell the lore pick where you are",
    "Adds the place, who is on stage (with their other names), open quests and what you have met to the lore judge's question and to the word match. No extra model call."),
  "worldInfo.loreAliases": copy("Nicknames find lore",
    "A lore entry keyed on a character's or place's name also fires when the chat uses one of its other names from the story. Only for this story's lorebooks, never written to the files."),
  "worldInfo.editorMerge": copy("Keep story lore when you edit a lorebook",
    "SillyTavern's lorebook editor saves a whole book from the copy it shows. With this on, a save from the editor keeps any change the story wrote to that book "
      + "since the editor opened it: the two are merged entry by entry, and where both changed the same entry the editor's version wins. Affects every lorebook."),
  "memory.historyNotes": copy("Time and place notes (trial)",
    "Adds a short note of the day and place to the first message after the scene or the time of day changed, in the prompt only. On since its blind rating passed."),
  "memory.outwardNarration": copy("Narrate only what can be seen (trial)",
    "Asks a narrator that sees the cast's private aims to show feelings through speech and action, never as reported thoughts. On since its blind rating passed."),
  "memory.memberWorldLine": copy("Members leave the world to the narrator (trial)",
    "When a story has a narrator in the group, each other member is told, last in its prompt, that the narrator tells who or what arrives, how an attempt "
      + "turns out and what anything becomes, so the member writes its own words, actions and what it notices. Off until it is rated."),
  "memory.placeSceneBreak": copy("A confirmed move ends the scene (trial)",
    "When two story reads agree the party moved to a new place and neither reported a scene break, the scene ends where the move was first seen "
      + "and gets its summary. No extra model call beyond that summary. Off until it is rated."),
  "memory.meanwhileAway": copy("Off-stage lines only while away (trial)",
    "A character is told what they did off stage toward their plan only while their schedule puts them somewhere other than the party; a "
      + "character who is with the party gets none of those lines. Other characters' public steps are unchanged. No model call. Off until it is "
      + "rated."),
  "memory.placeExpiry": copy("Drop scene details after a move",
    "A session detail about the scene (where things stand, the room, the light) made before the party last moved is left out of the prompt; the "
      + "row stays in memory and comes back if that move is undone. Pinned rows and rows you decided always stay. No model call. On by default."),
  "memory.toldRetires": copy("A secret told is no longer kept (trial)",
    "When a story read says a character now knows what another was concealing from them, or what they were marked unaware of, that concealing or "
      + "unaware row is retired, so the secret stops being kept from them, and a new concealing row the same read writes for someone it says knows it is "
      + "not added. Pinned rows stay. No model call. Off until it is rated."),
  "memory.removalHold": copy("Removals need evidence (trial)",
    "Changing a stored tracked state needs one scene message holding the new value's words; a relationship step down, a mood change or a value that would "
      + "fail an open quest needs a quote of at least two words. Otherwise the old value stays. Raising a value is unchanged. No model call. Off until it is rated."),
  "memory.tellingCheck": copy("Summaries checked for private tellings (trial)",
    "Before a recent-events or scene summary is stored, the memory model lists what in it one character told another in private; a summary restating "
      + "that, or a secret already kept, is written again without it once, then any sentence still restating it is dropped. One or two model calls per summary. "
      + "Off until it is rated."),
  "memory.recapOutsideWindow": copy("Recap only what left the prompt (trial)",
    "Leaves out a session detail, recent-events or scene summary while every message it sums up is still in the prompt word for word. No model call. Not rated yet."),
  "memory.mentionLedger": copy("Hold back what a character just said (trial)",
    "Leaves a memory a character just restated out of that character's next six replies unless your latest message names it. No model call. Not rated yet."),
  "memory.strengthRetention": copy("Keep the memories the story uses (trial)",
    "A full memory tier moves its weakest memory to the archive instead of deleting the oldest; a memory a reply used gets stronger. No model call. Not rated yet."),
  "memory.stickyRecall": copy("Keep a recalled memory for the scene (trial)",
    "A memory a reply used in this scene scores a little higher for the next eight turns, until the scene ends. Needs memory strength on. No model call. Not rated yet."),
  "memory.retrievalQuery": copy("Pick memories from the last few messages (trial)",
    "Scores memories against the last four messages, the speaking character and who is on stage, on one scale, with recency from the chat. Not rated yet."),
  "memory.neighbourRead": copy("Read sees nearby memories (trial)",
    "The story read is shown up to 12 stored memories about who and what the window names, and may mark a line as a repeat or a change of one "
      + "instead of adding a near copy. Not rated yet."),
  "memory.readKeys": copy("Lookup words on memories (trial)",
    "The story read may give each memory up to three short lookup words (an object, place or nickname), so scoring and recall find it when the chat uses that word. Not rated yet."),
  "memory.relationRows": copy("Relations with several partners (trial)",
    "The story read may record standing relations between two named people or things; one can hold a relation to several others, an ended one "
      + "stays as history, opposites are queued as a conflict. Not rated yet."),
  "memory.permanentFacts": copy("Permanent memories with the lasting facts (trial, off)",
    "A memory the story read marks expiration=permanent is kept with the lasting facts whatever its type (a revelation, a detail). Same prompt, no extra "
      + "model call; only where the memory is kept changes. Off until the memory spike measures it. Not rated yet."),
  "memory.cleanContract": copy("Clean memory read contract (trial, off)",
    "The story read asks for memory one way (type, or expiration with Permanent memories on), drops the FACT line and adds a claim line "
      + "(\"Ana says ...\") for what a character only says. Same model calls. Off until the memory spike measures it."),
  "memory.constraintRecall": copy("Rules recalled after the transcript (trial, off)",
    "The story read repeats its output rules in four short numbered lines after the transcript, so a long window does not push them out of the model's "
      + "attention. A few more prompt tokens, no extra model call. Off until the live suite measures it. Not rated yet."),
  "memory.focusedPasses": copy("Three focused story reads (trial, off)",
    "The story read asks three times over the same prompt, each time for one kind of line: changes and facts, who knows what, then memories and arcs; "
      + "fact and memory lines must name who said a claim, and a private telling stays with the one who heard it. Three model calls a read (about 1.65x the read "
      + "time with the prompt cache). Off until the memory spike measures it. Not rated yet."),
  "memory.durableField": copy("Durable or session on every memory (trial, off)",
    "The story read marks each memory durable=yes or durable=no (would a character need it in a later chapter?) and that mark, not the memory's type, "
      + "decides whether it is kept with the lasting facts. Off until the memory spike measures it. Not rated yet."),
  "memory.socialActs": copy("Social acts behind feelings (trial)",
    "The story read may tag a feeling change with what was done (helped, lied, insulted...); story gates can count those acts over recent turns. "
      + "Your acts need your own line as evidence. Not rated yet."),
  "pacing.pathArc": copy("Pace by the road ahead (trial)",
    "The story's dramatic shape counts the turning points left on the shortest way to an ending and how long the current scene has run, "
      + "and after a climax eases off for three replies. No model call. Not rated yet."),
  "stagecraft.livingLeads": copy("Several ways into a written turning point (trial)",
    "The living director gives each turning point it writes two or three different leads (a place, a person, an object or a choice), any one of which heads "
      + "the story there, instead of one. Still one move per reply. No extra model call. Not rated yet."),
  "stagecraft.livingCandidates": copy("Answer the player's acts first (trial)",
    "Before the living director writes a turning point, code lists what the world could answer now (a consequence of your act, a relationship that moved, "
      + "room to recover after a peak) and picks one with fixed weights and a seeded tie-break; the director writes that answer. Author view only. "
      + "No extra model call. Not rated yet."),
  "pacing.stuckLadder": copy("Help a stuck player with leads (trial)",
    "When no exit of a gated scene has moved for a few of your turns, the narrator gets the scene's authored leads one at a time as world pressure, "
      + "then one general nudge. It never moves the story on for you. No model call. Not rated yet."),
  "pacing.holdStepDown": copy("Ease the pacing note after a long hold (trial)",
    "When the tension has sat near a beat's target for six readings in a row at the same checkpoint, the pacing note stops restating the level "
      + "(\"keep the tension near peak\") and asks for one concrete development instead. No model call. Off until it is rated."),
  "pacing.holdThreshold": copy("Hold the next scene's threshold (trial)",
    "While an exit of the current scene is one step away, the narrator's private direction names the next scene by its public name: bring you up to it, "
      + "and leave what happens there to that scene instead of resolving it early. Not on urgent exits; skipped when the name is someone or somewhere you have not met. "
      + "No model call. Not rated yet."),
  "memory.truthAuthority": copy(
    "Keep names a reply made up out of the story's record",
    "A memory read from a narrator's or a character's line that names someone or something no story source knows (the story, its lorebooks, the cast's cards, "
      + "or your own words) stays in the next replies' memory but is kept out of the canon, chapter records, the continuity check's facts and the World Info mirror. "
      + "It joins them once you name it yourself, or when you lock or edit it in Review. The living director may not build a new turning point on such a name. "
      + "No model call.",
  ),
  "pacing.decisiveAct": copy("Leave the decisive act to the player (trial)",
    "At a climax (a beat whose tension target is critical or peak, or one with a check) the narrator's private direction and each companion's private aim say "
      + "that companions may help set the decisive act up but the act that settles the scene is yours. A beat's agency.decisive_act overrides it. "
      + "No model call. Not rated yet."),
  "pacing.discoveries": copy("Hand out discoveries by effort (trial)",
    "A beat can list codex facts to be found in order. Once your turns in the beat show more effort (a question or an investigation) than facts already found, "
      + "the narrator's private direction offers the next one: let you find it if your effort earns it, and nothing beyond it. One fact at a time, kept on offer "
      + "until it is found; never one that names someone you have not met or restates a secret. No model call. Not rated yet."),
  "pacing.engagement": copy("Tell a stalled scene from an engaged one (trial)",
    "Before pushing a quiet scene on, pacing looks at why it is quiet: a relationship scene or an aftermath is left alone, a question gets information instead of "
      + "pressure, and only a scene repeating itself gets the usual nudge. The strongest pull names a real pressure or the stretch's turn limit, never invented urging. "
      + "No model call. Not rated yet."),
  "talk.chunkTrim": copy("Drop old messages in chunks to keep the prompt start (trial)",
    "When a long chat no longer fits, the oldest messages leave the reply prompt in one chunk (about a fifth of the context) instead of one per turn, "
      + "so the start of the prompt stays the same for many turns and a local backend reuses its cache instead of reading the whole chat again. "
      + "Only messages the story has already read leave early. No model call. Off until it is rated."),
  "talk.swipeContrast": copy("Swipes see the reply they replace (trial)",
    "When you swipe for a new reply, the visible text of the reply you threw away is shown once, marked as rejected, so the new reply differs. Off until it is rated."),
  "sprites.cardOverlay": copy("Current character state in replies",
    "Adds this story’s applied public changes to the next reply prompt. Character cards and personas stay unchanged."),
  "sprites.poses": { label: "Pose library", help: "Choose body poses from scene directions, sticky keywords and reply picks. Bodies render when needed." },
  "sprites.onDemand": copy("Generate changed looks when needed",
    "Uses the Studio builder’s saved reference setup to edit the current expression when a public look changes. Needs the media plugin and ComfyUI. The current sprite stays visible while rendering."),
  "sprites.mouth": copy("Mouth movement",
    "Moves the speaking character’s mouth with the words while replies stream (English text read as mouth shapes, no audio). "
      + "Simple, the default, opens the closed/open frames on vowels. Smooth also uses the pack's half-open, rounded (oh) and wide (ee) frames, nearest frame when one is missing. "
      + "Off keeps the mouth still. Reduced motion switches this off."),
  "sprites.renderPreset": copy("Render preset",
    "The size and steps the Studio sprite builder starts with. Standard renders at 1024 px with 25 steps; Fast preview at 512 px with 20 steps, quicker but softer."),
} as const satisfies Record<string, SettingCopy>;
