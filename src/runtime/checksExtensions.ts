import type { Check } from "./checks";
import type { ExtensionConflict } from "./extensionConflicts";
import type { RuntimeSnapshot } from "./types";

const has = (snapshot: RuntimeSnapshot, id: ExtensionConflict): boolean => Boolean(snapshot.extensionConflicts?.includes(id));

export const EXTENSION_SETTINGS_SELECTORS = {
  steppedThinking: "#stepthink_settings",
  presence: "#presence_settings",
  vectors: ".vectors_settings",
} as const;

export const EXTENSION_DEGRADE_CHECKS: readonly Check[] = [
  {
    id: "tunnelvision-story-lore", area: "extension", scope: "story", audience: "author", severity: "degrades", feature: "story-lorebooks",
    detect: (snapshot) => {
      const books = snapshot.tunnelVisionBooks ?? [];
      if (!books.length) return null;
      const suppressed = books.filter((book) => book.suppressesScan).map((book) => book.name);
      const writable = books.filter((book) => book.canWrite).map((book) => book.name);
      return {
        consequence: "TunnelVision manages lorebooks this story uses, so it can hide story lore or change entries outside the story's control.",
        detail: [
          ...(suppressed.length ? [`Normal keyword scanning suppressed: ${suppressed.join(", ")}. Enable keyword triggers or native injection in TunnelVision.`] : []),
          ...(writable.length ? [`Shared write access: ${writable.join(", ")}. TunnelVision does not enforce Story Orchestrator's protected spans; `
            + "disable TunnelVision for these books to keep its writers out. Read-only permission alone does not stop every background writer."] : []),
        ].join(" "),
      };
    },
  },
  {
    id: "stepped-thinking-separated", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "memory",
    detect: (snapshot) => (has(snapshot, "stepped-thinking-separated") ? {
      consequence: "Stepped Thinking posts each character's thoughts as chat messages, so the story treats a thought as something that happened: it can remember it and move on because of it.",
      detail: "Stepped Thinking is on in its deprecated \"Separated\" mode, which writes every thought into the chat as its own message. Each one counts as a reply here: "
        + "the memory model reads it with the scene, and a turning point can open on it. Switch Stepped Thinking's Mode to \"Embedded\" (thoughts stay out of the chat), "
        + "or switch Stepped Thinking off while this story plays.",
      player: "Stepped Thinking posts characters' thoughts as chat messages, so the story treats a thought as something that happened. "
        + "Set its Mode to \"Embedded\" in SillyTavern's extensions, or switch it off.",
      target: { kind: "st-extensions", selector: EXTENSION_SETTINGS_SELECTORS.steppedThinking },
    } : null),
  },
  {
    id: "presence-hides-chat", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "memory",
    detect: (snapshot) => (has(snapshot, "presence") ? {
      consequence: "Presence hides most of the chat while a character is about to speak, so the story's memory can read the chat as that one character saw it and miss what happened.",
      detail: "Presence is enabled and switched on. While a group member is drafted it hides every message that member did not witness, and a memory read "
        + "that runs in that moment sees one member's view of the scene. Story Orchestrator already keeps track of who knows what; "
        + "untick \"Enable Presence\" in its settings while this story plays.",
      player: "Presence hides parts of the chat from each character, and the story's memory can read the chat while it is hidden, so it may miss what happened. "
        + "Switch Presence off in SillyTavern's extensions while this story plays.",
      target: { kind: "st-extensions", selector: EXTENSION_SETTINGS_SELECTORS.presence },
    } : null),
  },
  {
    id: "prompt-inspector-on", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "stories",
    detect: (snapshot) => (has(snapshot, "prompt-inspector") ? {
      consequence: "Prompt Inspector is inspecting prompts, so every reply waits for you to confirm its prompt in a popup before it is sent.",
      detail: "Prompt Inspector is enabled and its inspect toggle is on (kept in this browser). It opens its editor before every reply SillyTavern generates, "
        + "so a group turn waits once per character and the story waits with it. Choose \"Stop Inspecting\" in SillyTavern's extensions menu (the magic wand) to play without the pauses.",
      player: "Prompt Inspector is on, so every reply waits for you to confirm its prompt in a popup. "
        + "Choose \"Stop Inspecting\" in SillyTavern's extensions menu (the magic wand) to play without the pauses.",
    } : null),
  },
  {
    id: "two-polishers", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "reply-polish",
    detect: (snapshot) => (has(snapshot, "recast-autorun") && snapshot.features?.polish.enabled !== false ? {
      consequence: "Recast also rewrites every reply, so the story may read a reply that changed after it.",
      detail: "Recast's Auto-run is on. Untick it while this story plays.",
      player: "Recast rewrites every reply. Untick its Auto-run while you play.",
    } : null),
  },
  {
    id: "worldsapart-lore", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "story-lorebooks",
    detect: (snapshot) => (has(snapshot, "worldsapart") ? {
      consequence: "WorldsApart chooses which lorebook entries are sent, so this story's lore switching may not hold: lore can reach a reply before its turning point, or stay out after it.",
      detail: "WorldsApart is enabled. On each scan it takes activation over from SillyTavern: it blanks keyword entries' keys, lifts their budget and drops what it did not select. "
        + "The story's per-turning-point lore, its own lorebooks and late lore then follow WorldsApart's selection, not the story's path. "
        + "Switch WorldsApart's Enabled setting off while this story plays.",
      player: "Another extension chooses which lore is sent, so this story's lore may not follow the story. Switch WorldsApart off in SillyTavern's extensions while you play.",
    } : null),
  },
  {
    id: "deslopper-rewrites-saved", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "stories",
    detect: (snapshot) => (has(snapshot, "deslopper-rewrite-saved") ? {
      consequence: "ST Deslopper rewrites saved replies, so the story rewinds to the earliest reply it changes and reads the story again from there.",
      detail: "ST Deslopper's \"Rewrite saved messages\" mode is on. It writes its cleaned text into every saved reply when a chat opens or a setting changes, and saves with no edit event. "
        + "The story finds those changes at the next reply and steps back to the earliest one. Turn \"Rewrite saved messages\" off: the default display-only cleaning is safe.",
      player: "Another extension rewrites saved replies, and the story rewinds to the earliest one it changes. Turn off ST Deslopper's \"Rewrite saved messages\" while you play.",
    } : null),
  },
  {
    id: "deep-swipe-rewinds", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "stories",
    detect: (snapshot) => (has(snapshot, "deep-swipe") ? {
      consequence: "Deep Swipe can swipe an older message, and showing a new version of it rewinds the story to that message.",
      detail: "Deep Swipe is enabled. A deep swipe cuts the chat back to the message, generates with what the story knows now and puts the rest back. "
        + "The story ignores the reply made while the chat is cut; when the new version is shown (auto-advance, or by swiping to it) the story steps back to that message at the next reply. "
        + "Swipe only the newest reply, or switch Deep Swipe off, to keep later progress.",
      player: "Swiping an older message rewinds the story to it.",
    } : null),
  },
  {
    id: "echocore-appends", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "memory",
    detect: (snapshot) => (has(snapshot, "echocore") ? {
      consequence: "EchoCore adds call transcripts and voice tags into replies, so the story reads them as part of the scene and may remember what was never said there.",
      detail: "EchoCore (SillyTavern-GPT-SoVITS) is loaded. It appends phone-call and eavesdrop transcripts to the last reply and re-renders it, which the story reads as an edit: "
        + "it steps back and reads that reply again with the transcript inside. A swipe carries the old transcript into the new reply, "
        + "and its voice-tag prompt puts [Name, emotion] tags into every reply. "
        + "Disable EchoCore while this story plays, or switch off its prompt injector and call features.",
      player: "A voice extension adds call transcripts and voice tags into replies, and the story reads them as part of the scene. Disable EchoCore while you play.",
    } : null),
  },
  {
    id: "ejs-template-runs", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "memory",
    detect: (snapshot) => (has(snapshot, "ejs-template") ? {
      consequence: "Prompt Template runs code it finds in prompts and saved replies. "
        + "The story keeps its own text from running, but a reply that Prompt Template rewrites makes the story rewind to it.",
      detail: "ST-Prompt-Template is enabled. It runs <% %> templates in every prompt, including the story's own blocks, which are built from what the characters and the player wrote. "
        + "While it is loaded the story makes any template delimiter in its own blocks, macros and memory lorebook inert, so they print as text and never run. "
        + "Its \"permanent evaluation\" (on by default) rewrites saved replies that contain templates with no edit event; the story finds that at the next reply and steps back. "
        + "Switch that option off, or disable the extension while this story plays.",
      player: "Another extension runs code it finds in prompts and replies. The story keeps its own text from running, but replies that extension rewrites make the story rewind. "
        + "Disable Prompt Template while you play.",
    } : null),
  },
  {
    id: "reply-tracker-footer", area: "extension", scope: "story", audience: "player", severity: "degrades", feature: "memory",
    detect: (snapshot) => (has(snapshot, "reply-tracker-footer") ? {
      consequence: "Simply LoreAndTracker makes every reply end in a status block, and the story's memory may read its place, time and mood lines as things that happened.",
      detail: "Simply LoreAndTracker's extraction prompt is on. It tells the model to append a footer (date, location, weather, characters present with mood, a summary) to every reply, "
        + "and the footer stays in the chat. The memory model reads it with the scene, so a footer line can become a remembered fact or a scene change, "
        + "and in a group every character sees it. Untick its extraction prompt, or disable the extension, while this story plays.",
      player: "Another extension adds a status block to every reply; the story's memory may take it as fact. Switch off Simply LoreAndTracker's prompt while you play.",
    } : null),
  },
];

export const EXTENSION_INFO_CHECKS: readonly Check[] = [
  {
    id: "cc-filler-after-reply", area: "extension", scope: "story", audience: "player", severity: "info", feature: "stories",
    detect: (snapshot) => (has(snapshot, "cc-send-if-empty") ? {
      consequence: "SillyTavern adds a filler line after a reply before a character answers another character, in the prompt only, "
        + "so the story's own replies may read it as something the player said.",
      detail: "The Chat Completion preset sets \"Replace empty message\" (send_if_empty). When the prompt ends on a character's reply, "
        + "SillyTavern appends that text as a user message; "
        + "this story's NPC replies are triggered right after other replies, so they carry it. It never reaches the chat. Clear the field in the preset if the replies answer it.",
      player: "SillyTavern adds a filler line after a character's reply, in the prompt only: you will not see it in the chat.",
    } : null),
  },
  {
    id: "nemo-lorebook-keys", area: "extension", scope: "story", audience: "author", severity: "info", feature: "story-lorebooks",
    detect: (snapshot) => (has(snapshot, "nemo-lorebook-spacing") ? {
      consequence: "NemoPresetExt rewrites lorebook keys of more than one word while SillyTavern scans, so key previews and the story's own key matching may differ from what fires.",
      detail: "NemoPresetExt turns every key of two or more words into a pattern that also matches its own word separator, on SillyTavern's scan copies only: "
        + "the saved lorebooks are unchanged. A multiword key that names a character may stop counting as that character's own entry in lore select. "
        + "Use single-word keys for names, or disable NemoPresetExt while this story plays.",
    } : null),
  },
  {
    id: "story-tracker-clock", area: "extension", scope: "story", audience: "player", severity: "info", feature: "character-life",
    detect: (snapshot) => (has(snapshot, "story-tracker") ? {
      consequence: "Story Tracker also tells the model the time and place every turn, so it can disagree with the story's own clock.",
      detail: "Story Tracker is enabled with \"inject to context\" on. It adds its own guessed time, location and positions near the end of every prompt, and this story keeps its own time of day. "
        + "When they disagree the model gets two times and two places. Switch off Story Tracker's injection while this story plays.",
      player: "Another extension also tells the model the time and place; it can disagree with the story's clock.",
    } : null),
  },
  {
    id: "ptmt-layout", area: "extension", scope: "story", audience: "player", severity: "info", feature: "stories",
    detect: (snapshot) => (has(snapshot, "ptmt-layout") ? {
      consequence: "ProbablyTooManyTabs rearranges the chat column, so the story sheet can sit behind its floating windows and scene backdrops can land in a different place.",
      detail: "ProbablyTooManyTabs is loaded. Its floating windows sit above the story sheet, it can move or float the chat column, and it moves the background layer into the chat column, "
        + "so where the story's backdrop lands depends on which extension started first. Pop the story sheet out into its own panel if it is covered.",
      player: "Another extension rearranges the chat column; the story sheet may sit behind it. Pop the sheet out if it does.",
    } : null),
  },
  {
    id: "seeker-persona-stage", area: "extension", scope: "story", audience: "player", severity: "info", feature: "sprites",
    detect: (snapshot) => (has(snapshot, "seeker-persona-stage") && snapshot.features?.sprites.enabled !== false ? {
      consequence: "The seeker theme draws your persona on its own stage, which can cover the story's character stage.",
      detail: "seeker's persona sprites are on (also in group chats). The story hides SillyTavern's own sprite holders for its stage, so seeker lays your persona out alone "
        + "in its own holder, over the area the story's stage uses. Switch seeker's persona sprites off, or untick \"Show in group chats\", while this story plays.",
      player: "Another theme draws your persona on its own stage; it can cover the story stage.",
    } : null),
  },
  {
    id: "vectors-world-info", area: "extension", scope: "story", audience: "author", severity: "info", feature: "judge-use-lore-exclusive",
    detect: (snapshot) => (has(snapshot, "vectors-world-info") ? {
      consequence: "Vector Storage can switch on lorebook entries by itself, so this story's exclusive lore choice stays off and every matching entry still reaches the prompt.",
      detail: "This story sets lore_select.exclusive, which holds back the lore the judge did not pick only while Vector Storage's \"Enable for World Info\" is off. "
        + "With it on, the picks are still forced, but nothing is held back. Untick \"Enable for World Info\" under Vector Storage's World Info settings to use exclusive lore.",
      target: { kind: "st-extensions", selector: EXTENSION_SETTINGS_SELECTORS.vectors },
    } : null),
  },
];
