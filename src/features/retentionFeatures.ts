import type { Feature } from "./registry";
import { settingsAt } from "./where";
import { READ_CONTRACT_FEATURES } from "./readContractFeatures";

export const RETENTION_FEATURES: readonly Feature[] = [
  {
    id: "mention-ledger", name: "Hold back what a character just said", area: "memory", audience: "author",
    oneLine: "A memory a character just brought up is left out of that character's next few replies, unless you raise it.",
    what: "After each reply the extension checks, in code, which memories, open threads and private lines the reply restated. A memory the character said "
      + "is left out of that character's own memory block for the next six turns, so the same callback is not offered every reply; it comes back at once when "
      + "your latest message names it. Other characters still get it. A swipe or edit takes the note back. No model call. Not rated yet.",
    where: settingsAt("#so-mention-ledger", "Authoring › Prompt trials"),
    settings: ["memory.mentionLedger"], doc: "player/memory.md", status: "shipped", needs: ["story", "group-chat"],
  },
  {
    id: "strength-retention", name: "Keep the memories the story uses", area: "memory", audience: "author",
    oneLine: "When a memory tier is full, the weakest memory leaves instead of the oldest, and it can still be recalled later.",
    what: "A memory a reply used gets stronger, and strength fades over turns, more slowly for important and lasting memories and after spaced uses. "
      + "When a tier is full, the weakest memory that is not pinned, locked or decided by you moves to the archive instead of the oldest one being deleted; "
      + "archive recall brings it back when the chat names it. A swipe or edit takes the use back. No model call. Not rated yet.",
    where: settingsAt("#so-strength-retention", "Authoring › Prompt trials"),
    settings: ["memory.strengthRetention"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "sticky-recall", name: "Keep a recalled memory for the scene", area: "memory", audience: "author",
    oneLine: "A memory a reply used in this scene stays a little ahead in the memory pick until the scene ends.",
    what: "When a reply uses a memory, that memory scores a small bonus for the next eight turns while the scene lasts, so the memory block does not swap "
      + "a detail the characters are still talking about for a slightly higher-scoring one. A scene break, or eight turns without a use, ends the bonus. "
      + "It changes the order of the pick only, never how many memories reach the prompt. Needs memory strength on (it records the uses). "
      + "A swipe or edit takes the use back. No model call. Not rated yet.",
    where: settingsAt("#so-sticky-recall", "Authoring › Prompt trials"),
    settings: ["memory.stickyRecall"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "retrieval-query", name: "Pick memories from the last few messages", area: "memory", audience: "author",
    oneLine: "Which memories each reply gets is decided by the last few messages, the speaking character and who is on stage, not the last line alone.",
    what: "The memory score reads the last four messages, newer ones weighing more, plus the drafted character and the characters in the scene, and puts every "
      + "score term on the same scale before weighing them. A memory counts as recent when the chat last mentioned it, never because it was in a prompt. "
      + "Archive recall reads the last three messages the same way. No model call. Measured offline; not rated yet.",
    where: settingsAt("#so-retrieval-query", "Authoring › Prompt trials"),
    settings: ["memory.retrievalQuery"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "recap-outside-window", name: "Recap only what left the prompt", area: "memory", audience: "author",
    oneLine: "A summary of messages that are still in the prompt word for word is left out until those messages leave it.",
    what: "After each reply the extension notes the oldest chat message SillyTavern kept in the prompt. A session detail, the recent-events summary or a scene "
      + "summary whose messages all sit after it (with a four-message margin) is left out of the next prompts; once SillyTavern trims those messages, the summary "
      + "comes back. Pinned rows and rows you decided always stay. Saves prompt tokens and prefill time before a long chat fills the context. No model call. Not rated yet.",
    where: settingsAt("#so-recap-outside-window", "Authoring › Prompt trials"),
    settings: ["memory.recapOutsideWindow"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "place-scene-break", name: "A confirmed move ends the scene", area: "memory", audience: "author",
    oneLine: "A move to a new place that two reads agree on closes the scene and summarizes it.",
    what: "A trial, off until it is rated. Scene summaries come from scene breaks the story read reports, and the read often misses a move made over a "
      + "few small reads. With this on, when a second read confirms a new place and no read reported a break, the scene ends at the message where the "
      + "move was first seen, so the old scene gets its summary and the next prompts stop carrying details of the place the party left.",
    where: settingsAt("#so-place-scene-break", "Authoring › Prompt trials"),
    settings: ["memory.placeSceneBreak"], doc: "player/memory.md", status: "off-by-default", needs: ["story"],
  },
  {
    id: "meanwhile-away", name: "Off-stage lines only while away", area: "memory", audience: "author",
    oneLine: "A character who is with the party is not told what they did off stage.",
    what: "A trial, off until it is rated. A character's private block lists what they did off stage toward their plan, which contradicts the scene "
      + "when that character has been with the party all along. With this on, those lines reach a character only while the story's schedule puts them "
      + "somewhere other than the party. Public steps everyone knows are unchanged. No model call.",
    where: settingsAt("#so-meanwhile-away", "Authoring › Prompt trials"),
    settings: ["memory.meanwhileAway"], doc: "player/memory.md", status: "off-by-default", needs: ["story"],
  },
  {
    id: "place-expiry", name: "Drop scene details after a move", area: "memory", audience: "author",
    oneLine: "Details of a place the party left stop reaching the prompt.",
    what: "A session detail of type scene describes where things stand right now. Such a detail made before the party's last confirmed move to a new "
      + "place is held back from the prompt, whatever expiration the read gave it, so the characters are not told the party is still somewhere it "
      + "left. The row stays in memory; a rollback past the move brings it back. Pinned rows and rows you decided always stay. No model call.",
    where: settingsAt("#so-place-expiry", "Authoring › Prompt trials"),
    settings: ["memory.placeExpiry"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "told-retires", name: "A secret told is no longer kept", area: "memory", audience: "author",
    oneLine: "A secret a read shows was told to its target stops being kept from that target.",
    what: "A trial, off until it is rated. A row saying one character conceals something from another, or that a character is unaware of something, "
      + "keeps that text away from them until a knowledge pass retires it with words quoted from the chat. With this on, a story read line saying the "
      + "target now knows the same thing retires the row at once; a rollback past that message brings it back. Pinned rows stay. No model call.",
    where: settingsAt("#so-told-retires", "Authoring › Prompt trials"),
    settings: ["memory.toldRetires"], doc: "player/memory.md", status: "off-by-default", needs: ["story"],
  },
  {
    id: "removal-hold", name: "Removals need evidence", area: "memory", audience: "author",
    oneLine: "A read that changes a tracked state, lowers a relationship, changes a mood or fails a quest needs evidence; otherwise the old value stays.",
    what: "A trial, off until it is rated. Reads change tracked states (who is where, hurt, carrying what, allied with whom) and the story values. With this on, "
      + "changing a stored state needs one scene message holding the new value's words, and a relationship step down, a mood change or a value that would "
      + "fail an open quest needs a quote of at least two words; otherwise the old value stays, the journal says so, and a later read can try again. No model call.",
    where: settingsAt("#so-authoring-removal-hold", "Authoring › Prompt trials"),
    settings: ["memory.removalHold"], doc: "player/memory.md", status: "off-by-default", needs: ["story"],
  },
  {
    id: "summary-privacy-read", name: "Summaries checked for private tellings", area: "memory", audience: "author",
    oneLine: "Before a recent-events or scene summary is stored, the memory model lists what in it was told in private, and that is left out.",
    what: "A trial, off until it is rated. Every character reads the shared summaries, and a secret only reaches the kept-secret list when a knowledge pass "
      + "records it, which can miss a private telling. With this on, each summary write asks the memory model one more question: what in this summary was "
      + "told in private or kept from someone. If the summary restates one of those, or a secret already kept, it is written again without it once, and any "
      + "sentence that still restates it is dropped. One or two model calls per summary.",
    where: settingsAt("#so-authoring-summary-privacy", "Authoring › Prompt trials"),
    settings: ["memory.tellingCheck"], doc: "player/memory.md", status: "off-by-default", needs: ["story"],
  },
  ...READ_CONTRACT_FEATURES,
];
