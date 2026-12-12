import type { FeatureArea } from "./registry";
import { copy, SETTING_COPY_TOOLS, type SettingCopy } from "./settingsCopyTools";

export type { SettingCopy } from "./settingsCopyTools";

export const SETTING_COPY = {
  "extraction.enabled": copy(
    "Let the story move forward on its own",
    "After replies, a second model reads the chat and moves the story on when what it needs has happened. Leave it on unless you want to move the story by hand. "
      + "Costs one call to the memory model every few messages.",
  ),
  "extraction.profileId": copy(
    "Memory model",
    "The Connection Manager profile that reads the chat after replies to track the story and remember what happened. It does not replace your chat model. "
      + "Pick a fast, cheap model; every chat uses this choice.",
  ),
  "extraction.fallbackProfileId": copy(
    "Fallback when it is down",
    "When the memory model stops answering, its work goes to this profile until it answers again; it is checked every few minutes and switched back on its own. "
      + "Leave it empty and the work waits for the memory model.",
  ),
  "extraction.replyEffort": copy(
    "Reply thinking",
    "How long your chat model may think before each reply in a story chat. Medium is a good default: as clean as no limit, and replies start sooner. "
      + "Only applies to llama.cpp setups that think; other backends are left alone.",
  ),
  "extraction.cadence": copy(
    "Read the chat every … messages",
    "How often the memory model reads the chat. Lower reacts faster but calls the memory model more often; higher saves calls and reacts later.",
  ),
  "extraction.stabilityLag": copy(
    "Wait before reading the newest messages",
    "Leave the newest messages out of a read, in case you often re-roll them. 0 reacts to the newest message straight away; re-rolls are undone either way.",
  ),
  "extraction.profiles": copy(
    "Model for this task",
    "Send this task to a different Connection Manager profile than the memory model, for example a faster model for frequent work or a stronger one for summaries. "
      + "Left on \"Same as memory model\", it uses the memory model; the wizard's task uses opencode gpt-6.2-sol when the harness plugin offers it, else a DeepSeek profile when there is one."
      + " Claude Code claude-sonnet-5-5 is the other wizard route.",
  ),
  "extraction.readLayout": copy(
    "Story read line order",
    "A measurement arm: the story read lists its fixed instructions first and the lines that change from read to read (the current scene, what happened, "
      + "open threads and promises, known names, the questions) after them, so a local server can reuse the start of each read. The same lines in a new order. "
      + "Off, today's order, until a live test on the GPU shows the read scores within 0.02 of today's: an exception to every feature being on by default. "
      + "No control yet: a measurement run switches it on.",
  ),
  "extraction.promiseAddressee": copy(
    "Name who a promise to \"you\" is for",
    "A measurement arm: adds one line to each story read, saying that a promise said to \"you\" right after a character spoke is for that character. "
      + "Off until a GPU run shows it helps: an exception to every feature being on by default. No control yet: a measurement run switches it on.",
  ),
  "extraction.routes.*.route.options.effort": copy(
    "Thinking for this task",
    "How long the model may think on this task. Default sends nothing extra; higher can be more careful and costs time and tokens.",
  ),
  "extraction.routes.*.onFailure.profileId": copy(
    "If the harness fails",
    "What happens when the harness cannot answer: pause this task, or send it to a Connection Manager profile instead.",
  ),
  "display.inline.level": copy(
    "Notes under messages",
    "Small icons under the replies: where the story moved, what it remembered, which lore it used. Story shows the basics and Behind the scenes a little more; "
      + "neither shows spoilers. Off hides them.",
  ),
  "display.inline.categories": copy(
    "Show this kind of note",
    "Untick a kind of note to leave its words out of the line under the messages.",
  ),
  "display.inline.window": copy(
    "Only the last … messages",
    "Notes show under this many of the newest messages. Lower keeps long chats light.",
  ),
  "display.announceTransitions": copy(
    "Also post a chat note when the story moves on",
    "Posts a short note in the chat when the story reaches a new turning point. The note lands just before the next reply, so you can still swipe or regenerate the reply that moved the story.",
  ),
  "display.briefing": copy(
    "Show the story briefing when a story starts",
    "The first time a story starts in a chat, a page shows the author's briefing: the world, who you are, who is with you and how to play. You can re-open it from This chat → Play.",
  ),
  "display.briefingDraft": copy(
    "Write a briefing when a story has none",
    "The wizard's model writes one for this chat from the story's opening only, never what comes later. One call per new story in a chat.",
  ),
  "display.playerSetup": copy(
    "Ask who you are when a story starts",
    "When a story says who you play, its start page asks once: keep, choose or create a persona. Off: your current one is kept.",
  ),
  "display.presence.listBadges": copy(
    "Mark story groups in the lists",
    "A small icon beside each group, recent chat and past chat that plays a story. A saga, a story its author marks as one, gets its own icon.",
  ),
  "display.presence.continueList": copy(
    "Your stories list",
    "Under Continue: the chats that play a story, newest first, with where each one is. One click opens the chat.",
  ),
  "display.presence.groupCard": copy(
    "Story card on hover",
    "Hovering or focusing a group's story icon shows the story, its chapter and when you last played it.",
  ),
  "display.presence.chapterCard": copy(
    "Chapter title cards",
    "A full-width card under the message where a new chapter opens, instead of a small note.",
  ),
  "display.presence.wand": copy(
    "Story entries in the wand menu",
    "Story recap, flag this moment, the story sheet, the story briefing (when the story has one), the story window and Help and Ask, from the extensions wand beside where you type.",
  ),
  "display.presence.rollChips": copy(
    "Dice chips under messages",
    "A check a story makes public shows its roll under the message it decided (\"Climb: 15 + 4 vs 12, success\"). "
      + "Author view also shows every other roll and background draw, here and in the Activity panel.",
  ),
  "display.presence.journal": copy(
    "Journal",
    "A page of the story sheet with the story's quests: the main line you have reached, side quests and their steps, and a log of what happened. It shows only what you have found.",
  ),
  "display.presence.statSheet": copy(
    "Stat sheet",
    "A page of the story sheet with what the story keeps count of in the open: what you carry and the meters the author made public.",
  ),
  "display.presence.widgets": copy(
    "Story panels",
    "Extra panels a story adds, such as a clock that fills or a board of quests. Only what the author made public shows.",
  ),
  "display.presence.htmlWidgets": copy(
    "Story-made panels",
    "Some stories bring a panel page of their own. It runs shut off from SillyTavern: it cannot read your chats or settings or fetch anything, it sees only what its plain panel shows, "
      + "and it can only put one of the story's own lines in the box where you type. A panel that tries to open another page is closed at once. Switch this off to see the plain panel instead.",
  ),
  "display.presence.suggestions": copy(
    "What could I do?",
    "The story sheet's Ideas page, the Ideas chip and the Now tab on This chat → Play ask the memory model for a few things you could try next. A suggestion goes into the box where you type; "
      + "nothing is sent until you send it. The request sees only what you have already seen in the story.",
  ),
  "display.hudEnabled": copy(
    "Show story status above the chat input",
    "A one-line strip above where you type: where the story is and how tense things are. Click it for the story card.",
  ),
  "display.yourMove": copy(
    "Show \"Your move.\" when the story hands the turn back",
    "A small chip in the status strip when the characters have finished and handed the turn to you, for the reply now on screen. A swipe or an edit of that reply takes it away.",
  ),
  "display.regenerateOwnRows": copy(
    "Regenerate removes the story's own note or picture first",
    "In a group chat, SillyTavern's Regenerate stops at a system row. When the last rows are the story's own scene note or picture, Regenerate removes them first, "
      + "so the reply above them is regenerated instead of a new round being added under them. Rows you or other extensions posted are left alone.",
  ),
  "display.strayScriptRepair": copy(
    "Take stray words in another script out of English replies",
    "Right after a reply arrives, a short run of Chinese, Japanese or Korean characters inside otherwise English prose is removed. "
      + "When the model followed it with an English meaning in brackets, that meaning stays, without the brackets. "
      + "A single capital letter stuck to the end of a word by mistake is taken out too. "
      + "A reply mostly in another script and the model's thinking are never changed.",
  ),
  "display.compactThoughts": copy(
    "Show the model's thinking as a small pill",
    "SillyTavern's \"Thought for …\" bar above a reply becomes a small rounded label at its top left. Click it to open or close the thinking as before; "
      + "its buttons show only while it is open. Switch this off for SillyTavern's own full-width bar. Affects every chat, not only story chats.",
  ),
  "display.backdrop.enabled": copy(
    "Animated backdrop behind the chat",
    "The scene's background comes alive behind the chat: weather, light and slow movement drawn over it, following the story (rain when it rains, night at night). "
      + "Switch it off for SillyTavern's own still background. Your system's reduce-motion setting shows the still; SillyTavern's own Reduced motion option does not change it.",
  ),
  "display.backdrop.effects": copy(
    "Weather and light effects",
    "Rain, snow, embers, dust, fireflies, fog, flickering light, water shimmer and a slow camera drift, chosen from the story's weather, time of day and tension, or set by the story.",
  ),
  "display.backdrop.parallax": copy(
    "Depth movement",
    "Gives the background depth so near and far parts move apart slightly as it drifts and as the pointer moves. A depth map is made once per background.",
  ),
  "display.backdrop.loops": copy(
    "Moving backgrounds",
    "How the background itself moves. Still motion animates only parts of the picture (water, sky, fire); Lite and Full make short seamless video loops of the story's key places "
      + "on your GPU when it is idle or at story setup, Full sharper and smoother. A tier the machine cannot run steps down by itself. Until a loop is ready the still is used. "
      + "Off (still images) by default: on a one-GPU machine making a loop unloads the text model for minutes.",
  ),
  "display.backdrop.intensity": copy(
    "Backdrop strength",
    "How strong and busy the backdrop effects are, from barely there to full. Lower is calmer and lighter on the machine.",
  ),
  "display.backdrop.dimBehindChat": copy(
    "Dim the backdrop behind the chat",
    "Darkens and softens the backdrop behind the chat column so the messages stay easy to read.",
  ),
  "display.inChat.dividers": copy(
    "Scene and time dividers between messages",
    "A thin line with a label above the message where the story's clock moves on (\"Day 3, evening\") or a new scene starts.",
  ),
  "display.inChat.because": copy(
    "\"Because you…\" under the reply where your choice landed",
    "When something you did clearly made a story step happen, a short line says so under the reply where it happened. When it is not sure, it shows nothing.",
  ),
  "display.inChat.chips": copy(
    "Ideas for your next move at the end of the chat",
    "Under the last reply: the story's own suggestions for what you could do here, \"Your move\" when the turn is yours, and Ideas. "
      + "Clicking a suggestion puts it in the box where you type; nothing is sent.",
  ),
  "display.inChat.questAccept": copy(
    "Accept chips for offered quests",
    "Under the last reply, while a quest is offered to you: \"Accept: <quest>\". Clicking it puts \"I'll take it: <quest>.\" in the box where you type; "
      + "nothing is sent, and the story still reads your acceptance from the reply.",
  ),
  "display.inChat.discovery": copy(
    "Journal cards when you learn something new",
    "A small card under the reply where a person or place first goes into your journal, or where you learn more about one. Open shows it in the story sheet.",
  ),
  "display.inChat.gateMeter": copy(
    "Gate meter under each reply (Author view)",
    "Author view only: under each reply, how close each way out of the checkpoint was after it (\"2 of 3\"), what is still missing, and where the story moved.",
  ),
  "memory.chapters.recap": copy(
    "Show \"Previously…\" when a chat opens after a chapter ended",
    "When you come back to a chat whose story finished a chapter, a short recap of that chapter is shown first.",
  ),
  "memory.chapters.seal": copy(
    "Write a record when a chapter ends",
    "For stories that declare chapters: when a chapter ends, its memories are written up as one record. Costs a few memory model calls per chapter.",
  ),
  "memory.chapters.storySoFar": copy(
    "Add the story so far to every prompt",
    "The chapter records ride every prompt as a fixed-size story so far, so long stories keep their past. Uses the budget below.",
  ),
  "memory.chapters.fold": copy(
    "Leave ended chapters' messages out of the prompt",
    "Older chapters are represented by their record instead of their messages, which keeps prompts short in long stories.",
  ),
  "memory.chapters.compact": copy(
    "Drop old messages in large chunks near the context limit",
    "When a long chat nears the model's context, the oldest messages the story has already read and summarised leave the prompt in one large step instead of one at a time, "
      + "so the start of the prompt stays the same for many turns and a local backend can reuse its cache. On by default since its blind rating passed.",
  ),
  "memory.chapters.chronicleTokens": copy(
    "Story so far budget",
    "How many tokens the story so far may take in each prompt. Larger keeps more of the past, and leaves less room for the chat.",
  ),
  "memory.epistemicLedgerCapable": copy(
    "Track what each character knows",
    "The memory model also notes who knows what, and what each character is hiding, so characters do not know things they never saw. "
      + "Turn it off when the self-test says this model cannot do it.",
  ),
  "memory.copierFilter": copy(
    "Keep secrets out of Summarize and Vector Storage",
    "SillyTavern's Summarize summary and Vector Storage's recalled messages go into every character's prompt. With this on, a line that restates a secret "
      + "is left out of the prompt of each character it was kept from. The summary and the chat stay as they are.",
  ),
  "memory.rowAudience": copy(
    "Keep a character's private memories to that character",
    "A memory the reading model tags as one character's own reaches only that character's prompt, in every memory tier, and never the shared prompt, "
      + "the World Info mirror, the canon or the player's Memory tab. A tag that names nobody in the cast hides the row from everyone instead of sharing it.",
  ),
  "memory.harvestReasoning": copy(
    "Read characters' reasoning for what they intend",
    "When a reply carries the character's reasoning, it is also read for what that character means to do. Needs knowledge tracking. Not measured yet.",
  ),
  "memory.innerBeat": copy(
    "Prepare a private inner beat for each speaker",
    "When you send a line, the memory model writes a short private note of what each likely speaker wants, built on your line and handed only to "
      + "that character; one the guess missed gets its note when its turn comes. A narrator's note is about the world only. At most three extra "
      + "calls a turn before the replies, plus one for each speaking character drafted without a note. Not measured yet.",
  ),
  "characters.delivery": copy(
    "Tell each character how they word things",
    "A story's voice sheets reach only the character they describe, before that character speaks: how they talk, words that are theirs, words they would not use, "
      + "a rhythm and a line for their mood. Wording only, never what happens. No model call.",
  ),
  "characters.deliveryRepetition": copy(
    "Steer characters off phrases they keep repeating",
    "Phrases a character used in several of their own last six replies, and the habits a story lists for them, are named back to that character alone as something to vary. "
      + "Read from the chat each time, so a swipe or edit changes it. No model call.",
  ),
  "characters.deliveryOpeners": copy(
    "Name each character's recent spoken openers",
    "Each character is told privately how their last few replies began speaking (up to four different openings) and asked to begin the next one another way. "
      + "Read from the chat each time. A prompt change, so off until it is rated. No model call.",
  ),
  "characters.polish": copy(
    "Check replies for off-voice wording",
    "When a reply uses a word its character would not use or keeps repeating a phrase, one call to the Reply polish model rewrites only those sentences, and code checks "
      + "nothing else changed. Never the play model. In this build the result is only recorded for the author; the chat is not changed.",
  ),
  "characters.polishMode": copy(
    "Reply polish mode",
    "Shadow runs the check and records what would change, without touching the chat. Off sends nothing. The automatic rewrite is not built yet.",
  ),
  "characters.polishConstructions": copy(
    "Vary stock constructions too",
    "A stock construction such as \"not X, but Y\" that a character used in two of their last six replies and again in the newest is handed to Reply polish "
      + "as one more thing to vary, with the words it matched. Off, only off-voice words, habits and repeated phrases are. No model call of its own.",
  ),
  "characters.polishMaxPerHour": copy(
    "Polish calls per hour",
    "At most this many Reply polish calls in an hour, so a subscription route is not used up. Replies past the cap stay as written.",
  ),
  "characters.cues": copy(
    "Give characters the cues a story authors",
    "When an event a story names happens, or you ask a character directly about one of its topics, that character alone is handed one short cue it may use in its own words. "
      + "Never a posted message and never your actions. No model call.",
  ),
  "characters.echoes": copy(
    "Let past events come back later",
    "When a story names an event and a delay, the character or narrator it names is handed one short cue about it once the delay has passed and the story still fits. "
      + "Used at most once per chat, never a posted message and never your actions. No model call.",
  ),
  "characters.agendas": copy(
    "Let characters change how they pursue their plans",
    "When a story gives a plan several ways, the character takes the first that fits and switches when the story blocks it, never going back to one it gave up. "
      + "A plan can end, and a character can hold a promise to another character. Only that character is told. Off pauses those plans. No model call.",
  ),
  "memory.promises": copy(
    "Remember promises you make",
    "When you promise a character something, the story keeps your exact words and reminds only that character, when the scene touches it. "
      + "Adds a few lines to each story read. Not measured yet.",
  ),
  "memory.compactionTokens": copy(
    "Count real tokens when dropping old messages",
    "When old messages leave the prompt in chunks, measures them with the model's own tokenizer instead of a length estimate, so the cut lands where SillyTavern "
      + "would otherwise start trimming. Only matters while chunked dropping is on. A few token counts per new message, no model call.",
  ),
  "memory.summaryGuard": copy(
    "Keep the recent summary from losing names",
    "A new rolling summary of recent messages is refused, and the previous one kept, when it drops a person, place or thing the old summary named that no other "
      + "memory still holds, or when it shrinks below 60% of the old one. A summary that dropped names is asked for once more, naming them (one more model call); "
      + "a name whose line would restate a kept secret is never named. After a refusal the next try waits for 12 more messages, and once 36 messages have "
      + "gone unsummarized the next summary is kept even if it drops names or is short, so the summary never goes stale. When the old summary is already past "
      + "the asked 3-5 sentences (or near its room), a shorter update that drops names is kept at once with an author journal note.",
  ),
  "memory.citedCanon": copy(
    "Build the story so far from cited memories",
    "The story so far is written as short statements (8, plus 2 per finished chapter, at most 16), each naming the memories it rests on; a statement that names "
      + "none, or one it was not given, is dropped. Each rewrite starts from the last one, so a corrected fact stays corrected. A statement leaves play when a "
      + "memory it names is corrected, withheld as a kept secret or taken back by a swipe or edit, without a new model call. Off: one prose summary as before.",
  ),
  "memory.removalEvidence": copy(
    "Retire what a character knows only on words from the scene",
    "The knowledge read may retire something a character knew, believed or kept hidden only by copying the words of the scene that show the change; a "
      + "retire without such words, or with words the scene does not contain, is ignored and the row kept, so one weak read cannot end a kept secret. "
      + "Adding knowledge is unchanged. No extra model call.",
  ),
  "memory.shorterRetry": copy(
    "Ask a cut or overlong summary again, shorter",
    "When the recent summary, the story so far or a chapter record comes back cut off at its length limit or longer than allowed, it is asked for once more "
      + "with a smaller word target (about two thirds of the cut draft, or of the room it had). One more model call, only after such a refusal; a summary refused "
      + "for another reason is not asked again by this. Not measured yet.",
  ),
  "memory.supersedeVerdicts": copy(
    "Settle unclear old-versus-new memories while idle",
    "When two memories might be an old and a new version of the same thing, asks the memory model one short batched question while nothing is being written, "
      + "and applies the answers at the next reply: the old memory is retired, or both are kept. A swipe or edit takes it back. A locked memory is never retired.",
  ),
  "memory.placeFold": copy(
    "Match places and things to the story's names",
    "When the story read names a place, group or thing that the story itself names (its place pages, place lore, scene places, factions), "
      + "it is recorded under the story's spelling, so \"the old mill\" and \"Old Mill\" are one entry. Exact matches only; an unclear name stays as written. No model call.",
  ),
  "memory.deferrals": copy(
    "Notice threads you put off",
    "When you put a topic off in your own words (\"later\", \"not now\"), the story marks that thread as put off: it is no longer offered as the current thread, "
      + "your thread list says so, and it is picked up again as soon as you mention it. A character saying later never counts. Adds two lines to each story read. Not measured yet.",
  ),
  "memory.deferredOutOfPrompt": copy(
    "Leave put-off threads out of the prompt",
    "Also leaves a thread you put off out of the open threads the characters are given, until you mention it again. "
      + "Off until a blind rating of the replies passes: it changes what the characters see.",
  ),
  "memory.witness": copy(
    "Note who heard each message",
    "Each story read also names the characters who heard or saw each message, and says unknown when it cannot tell. Nothing uses the record until it is measured. "
      + "Adds a few lines to each story read. Not measured yet.",
  ),
  "memory.rumors": copy(
    "Let rumors travel between characters",
    "In a story that declares rumors, news passes between characters along the channels it authors, after a delay, as hearsay the receiver may doubt. "
      + "No model call. A secret travels only to the one person a story's leak names.",
  ),
  "memory.patterns": copy(
    "Notice story patterns",
    "In a story that declares patterns, an order of events the player saw (two favours for one patron, a failed climb then a successful one) shows the story's own "
      + "callback line in What changed and a hint to the narrator. No model call. A line naming someone not yet met, or a secret, is withheld.",
  ),
  "memory.innerFanOut": copy(
    "Inner beats for",
    "Prepare beats for the round's two likeliest speakers, or its three likeliest. Three costs one more call per turn.",
  ),
  "talk.enabled": copy(
    "Speaker direction in group chats",
    "In a group chat, the story picks the character the scene calls for instead of rotating through everyone. This switch is for this chat only.",
  ),
  "talk.chain.enabled": copy(
    "Several characters may answer one message",
    "In a group chat, more than one character can reply to a single message; the story picks each next speaker and stops when it is your turn. "
      + "Off: one voice per turn.",
  ),
  "talk.keepLastQuestion": copy(
    "Keep one question when a character asks you",
    "When a character is told to turn to you with one question, such as the line right after a story's opening, and the reply asks several, "
      + "only the last question is kept and the rest of the line stays as written. A reply the trim would break is left alone, and thinking is never changed.",
  ),
  "talk.crossVoiceTrim": copy(
    "Cut lines written for someone else",
    "When a character's reply goes on to a line headed with another character's name or yours, the reply is cut where that line begins. "
      + "A reply that opens with such a line loses only that line and the spoken lines right under it; the rest stays. "
      + "A paragraph where the reply puts quoted words in the mouth of a cast member who is in the group and speaks on their own turn is removed too; "
      + "in the narrator's reply that includes a quote right after that member's own line (Name shrugs. \"Fine,\" he says), with the line that leads into it. "
      + "The narrator's reply also loses a sentence where such a member acts (Name nods and steps onto the road; Name's head turns), with a He or She sentence that goes on with it; "
      + "a sentence that only says where they are, or where someone else acts on them, stays. "
      + "When the group has a narrator, a member's reply loses a sentence that tells how the world answers (an arrival, whether a blow lands, what something "
      + "becomes), which is the narrator's to tell, and the narrator's reply loses a sentence that retells what a member already told since your last message. "
      + "A reply the cut would leave nearly empty is kept as written, and thinking is never changed. "
      + "A reply that opens with its speaker's own name just before the action, as in Name *walks in*, gets the name moved inside the action.",
  ),
  "talk.gazeRepair": copy(
    "Fewer looks and stares",
    "Right after a reply arrives, a look tacked onto the end of a sentence (\"…, her gaze fixed on the door\") is cut, so the sentence ends at its action. "
      + "Looks that are the sentence itself stay, and spoken lines and thinking are never changed.",
  ),
  "talk.dashRepair": copy(
    "Fewer dashes",
    "Right after a reply arrives, its narration keeps one dash (or one pair); the others become commas, or a full stop where a new sentence starts. "
      + "Spoken lines, a dash that cuts a line short and thinking are never changed.",
  ),
  "talk.historyRepair": copy(
    "Clean past replies in the prompt",
    "Older replies get the looks and dashes repairs switched on above in the copy sent with each new reply, so habits from before stop teaching the model. "
      + "Saved replies, your lines, the opening greetings and the newest message are never changed.",
  ),
  "talk.dryNames": copy(
    "Protect names from the repetition penalty",
    "Adds the cast's names and yours to the DRY repetition penalty's sequence breakers for each reply, so names are not bent into misspellings. "
      + "Only when the reply request already uses DRY; your preset is not changed.",
  ),
  "talk.skipAhead": copy(
    "Let me skip ahead",
    "Adds Skip ahead to the story card and /story skip: the narrator tells travel, waiting or routine in one reply, up to the next part of the day, "
      + "and stops where you are needed. One reply per skip. Off until its blind rating passes.",
  ),
  "talk.chain.max": copy(
    "Voices per turn at most",
    "The most characters that may answer one of your messages. Higher makes busier scenes and longer waits.",
  ),
  "pacing.hintEnabled": copy(
    "Steer the tension",
    "Adds a quiet note to the prompt that nudges the reply toward the story's intended tension: build it up, or let it cool down.",
  ),
  ...SETTING_COPY_TOOLS,
} as const satisfies Record<string, SettingCopy>;

export type SettingCopyKey = keyof typeof SETTING_COPY;

export const settingCopy = (key: SettingCopyKey): SettingCopy => SETTING_COPY[key];

export const settingHelp = (key: SettingCopyKey): string => SETTING_COPY[key].help;

export interface SettingsAreaCopy {
  label: string;
  oneLine: string;
  doc: string;
}

export const SETTINGS_AREA_COPY: Record<FeatureArea, SettingsAreaCopy> = {
  play: { label: "Playing", oneLine: "Which story this chat plays, and what you see while you play.", doc: "player/playing.md" },
  memory: { label: "Memory", oneLine: "The memory model that reads the chat, and what the story remembers.", doc: "setup/memory-model.md" },
  characters: { label: "Characters", oneLine: "Who answers your messages in a group, and how many at once.", doc: "player/playing.md#who-answers-in-a-group" },
  world: { label: "World", oneLine: "How a story's lorebooks are switched on, and the lorebook helper.", doc: "setup/README.md#story-lorebooks" },
  images: { label: "Images", oneLine: "Optional pictures and character sprites; both need your own image setup.", doc: "setup/images.md" },
  judge: { label: "Judge", oneLine: "An optional fast model for small choices; it never blocks a reply.", doc: "setup/judge.md" },
  authoring: { label: "Authoring", oneLine: "Tools for writing stories.", doc: "author/README.md" },
  setup: { label: "Setup", oneLine: "What SillyTavern features were found, and a copy for a bug report.", doc: "setup/README.md" },
};

export const settingsGuideLabel = (area: FeatureArea): string => `Read the guide: ${SETTINGS_AREA_COPY[area].label}`;
