import type { Feature } from "./registry";
import { authorGuideDoc } from "./guideLinks";
import { settingsAt } from "./where";

export const GROUNDING_FEATURES: readonly Feature[] = [
  {
    id: "copier-filter", name: "Secrets kept out of Summarize and Vector Storage", area: "characters", audience: "author",
    oneLine: "SillyTavern's summary and recalled messages reach each character without the secrets kept from them.",
    what: "SillyTavern's Summarize and Vector Storage put the chat summary and recalled past messages into every character's prompt. Before each character "
      + "replies, a line there that restates a secret kept from that character is left out of that character's prompt, by the same rule as the story's own memory. "
      + "The summary, the stored vectors and the chat are not changed. Other extensions that copy the chat (VectFox) are still named in Repair.",
    where: settingsAt("#so-copier-filter", "Models › Knowledge tracking"),
    settings: ["memory.copierFilter"], doc: authorGuideDoc("drives-motives"), status: "shipped", needs: ["memory-profile", "group-chat"],
    isOn: (settings) => settings.memory.copierFilter !== false && settings.memory.epistemicLedgerCapable,
  },
  {
    id: "row-audience", name: "Private memories stay private", area: "characters", audience: "author",
    oneLine: "A memory tagged as one character's own reaches only that character.",
    what: "The reading model can tag a memory as belonging to one character (something only they saw or were told). Such a row goes only into that character's "
      + "prompt, in every memory tier, and never into the shared prompt, the World Info mirror, the canon, chapter records or the player's Memory tab. "
      + "A tag that names nobody in the cast hides the row from everyone. Author view still lists every row.",
    where: settingsAt("#so-row-audience", "Models › Knowledge tracking"),
    settings: ["memory.rowAudience"], doc: authorGuideDoc("private-memories"), status: "shipped", needs: ["memory-profile", "group-chat"],
    isOn: (settings) => settings.memory.rowAudience !== false && settings.memory.enabled !== false,
  },
  {
    id: "truth-authority", name: "Names a reply made up stay provisional", area: "characters", audience: "author",
    oneLine: "A name only a narrator or character line introduced stays local until the player uses it or the author settles it.",
    what: "Each memory row records whether it came from the player's, a character's or the narrator's line. A row from a narrator or character line that carries a "
      + "proper name no story source knows (story record, its lorebooks and this chat's curator overlay, cast cards, persona) is provisional: it still reaches "
      + "the next replies' memory, but not the canon, chapter records, the continuity check's facts or the World Info mirror. A later player line naming it, or "
      + "the author's lock or edit, promotes it (a rollback past that line undoes the promotion). The living director's drafts may not name a proper noun outside "
      + "the story's sources and settled memory (refused and retried). No model call, no prompt change.",
    where: settingsAt("#so-truth-authority", "Models › Knowledge tracking"),
    settings: ["memory.truthAuthority"], doc: authorGuideDoc("private-memories"), status: "shipped", needs: ["memory-profile"],
    isOn: (settings) => settings.memory.truthAuthority !== false && settings.memory.enabled !== false,
  },
  {
    id: "lore-pins", name: "Lore for where you are", area: "world", audience: "author",
    oneLine: "The lore entry for the current place, and for whoever was just met, is in the next reply.",
    what: "A story can bind a lorebook entry to each place and to the people on its People page. The entry for where the party is now, and for a place or person met "
      + "in the latest exchange, joins the next replies even when no keyword names it. An entry the story keeps switched off, or one that would give away a secret, is left out.",
    where: settingsAt("#so-wi-lore-pins", "World & lore › Lore for where you are"),
    settings: ["worldInfo.lorePins"], guideTopic: "requirements", doc: authorGuideDoc("requirements"), status: "shipped", needs: ["story"],
  },
  {
    id: "history-notes", name: "Time and place notes in the history", area: "characters", audience: "author",
    oneLine: "Messages where the scene or the time changed carry a short note of the day and place.",
    what: "On since its blind rating passed. The first message after the place or the time of day changed carries a note such as [Day 2, evening, the docks] in the prompt; "
      + "the chat itself is not changed. A place the player has not learned is left out, and a note written once stays as it was. A reply that repeats a note has it taken out.",
    where: settingsAt("#so-history-notes", "Authoring › Prompt trials"),
    settings: ["memory.historyNotes"], guideTopic: "story-time", doc: authorGuideDoc("story-time"), status: "shipped", needs: ["story"],
  },
  {
    id: "outward-narration", name: "Narrate only what can be seen", area: "characters", audience: "author",
    oneLine: "The narrator shows other characters' feelings through what they say and do.",
    what: "On since its blind rating passed. A narrator that sees the cast's private aims is also asked to narrate only what the player could see or hear: "
      + "no reported thoughts, explained motives or feelings stated as fact. What the narrator is told is unchanged.",
    where: settingsAt("#so-outward-narration", "Authoring › Prompt trials"),
    settings: ["memory.outwardNarration"], guideTopic: "roster", doc: authorGuideDoc("roster"), status: "shipped", needs: ["story"],
  },
  {
    id: "member-world-line", name: "Members leave the world to the narrator", area: "characters", audience: "author",
    oneLine: "Group members are told that arrivals and outcomes are the narrator's to tell.",
    what: "A trial, off until it is rated. With a narrator in the group, each other member is told last in its prompt that the narrator tells who or what "
      + "arrives, how an attempt turns out and what anything becomes, so the member writes its own words, actions and what it notices. The reply repair "
      + "that removes such sentences from a member's reply runs either way.",
    where: settingsAt("#so-member-world-line", "Authoring › Prompt trials"),
    settings: ["memory.memberWorldLine"], guideTopic: "roster", doc: authorGuideDoc("roster"), status: "off-by-default", needs: ["story", "group-chat"],
  },
  {
    id: "swipe-contrast", name: "A swipe sees the reply it replaces", area: "characters", audience: "author",
    oneLine: "A new swipe is told which reply you threw away, so it writes something else.",
    what: "A trial, off until it is rated. When you swipe for a new reply in a story chat, the swiped-away reply is shown to the model once, marked as rejected, "
      + "so the new one does not repeat it. Only the visible reply is shown, never its thinking, and only for that one reply.",
    where: settingsAt("#so-swipe-contrast", "Authoring › Prompt trials"),
    settings: ["talk.swipeContrast"], doc: "player/playing.md", status: "off-by-default", needs: ["story", "group-chat"],
  },
  {
    id: "chunk-trim", name: "Old messages leave in chunks", area: "memory", audience: "author",
    oneLine: "A full chat drops its oldest messages a chunk at a time, so the prompt start stays cached.",
    what: "A trial, off until it is rated. Once a chat no longer fits the reply prompt, SillyTavern drops one old message every turn, so the prompt changes "
      + "right after its opening and a local backend reads the whole chat again for every reply. With this on, the oldest messages leave in one chunk of about "
      + "a fifth of the context, so the start stays the same until the next chunk. Only messages the story has already read leave early; the memory tiers carry them.",
    where: settingsAt("#so-chunk-trim", "Authoring › Prompt trials"),
    settings: ["talk.chunkTrim"], doc: "player/memory.md", status: "off-by-default", needs: ["story", "group-chat"],
  },
];
