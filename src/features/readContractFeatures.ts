import type { Feature } from "./registry";
import { settingsAt } from "./where";

export const READ_CONTRACT_FEATURES: readonly Feature[] = [
  {
    id: "neighbour-read", name: "Read sees nearby memories", area: "memory", audience: "author",
    oneLine: "The story read sees the stored memories about who and what it is reading, and can mark a line as a repeat or a change of one.",
    what: "Before each story read, up to 12 stored memories that name a person or thing in the window are listed in the read, under short labels (m1, m2...). "
      + "A memory line may then say same=m3 (nothing new: the stored memory is confirmed) or update=m3 (the new line replaces that memory, which is kept as "
      + "history). A line with no label is new, as before. Kept-out secrets are never listed, locked or decided memories are never replaced, and a swipe or "
      + "edit takes the confirmation or the replacement back. No extra model call. Measured offline; not rated yet.",
    where: settingsAt("#so-neighbour-read", "Authoring › Prompt trials"),
    settings: ["memory.neighbourRead"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "read-keys", name: "Lookup words on memories", area: "memory", audience: "author",
    oneLine: "The story read can give a memory up to three short lookup words, so it is found when the chat later uses one of them.",
    what: "A memory line may carry keys=\"word,word,word\": an object, place, nickname or theme someone might use later. Keys are stored on the memory; the "
      + "memory score counts a key named in the last messages like a trigger, and archive recall brings a memory back when the chat names one of its keys. "
      + "Secrets stay behind the same filter. No extra model call. Measured offline; not rated yet.",
    where: settingsAt("#so-read-keys", "Authoring › Prompt trials"),
    settings: ["memory.readKeys"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "permanent-facts", name: "Permanent memories with the lasting facts", area: "memory", audience: "author",
    oneLine: "A memory the story read marks expiration=permanent is kept with the lasting facts, whatever its type.",
    what: "The story read already says how long each memory matters. With this on, a revelation, scene, development or detail marked permanent is filed "
      + "with the lasting facts instead of the session details, so it is not dropped at the end of the scene or pushed out by newer details. The prompt "
      + "does not change. A durable= mark, when that trial is on, still decides first. Off by default until the memory spike measures it. Not rated yet.",
    where: settingsAt("#so-permanent-facts", "Authoring › Prompt trials"),
    settings: ["memory.permanentFacts"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "constraint-recall", name: "Rules recalled after the transcript", area: "memory", audience: "author",
    oneLine: "The story read repeats its output rules in four short numbered lines after the transcript, before the answer.",
    what: "The read's rules come before the transcript; on a long window they sit far from where the answer starts. With this on, four numbered lines after the "
      + "transcript restate the line formats, the closed vocabulary, word-for-word evidence and NO_DELTA. A few more prompt tokens, no extra model call; the "
      + "per-turn play prompt is not touched. A live-suite arm: off until its declared floors pass (64 D4). Not rated yet.",
    where: settingsAt("#so-constraint-recall", "Authoring › Prompt trials"),
    settings: ["memory.constraintRecall"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "clean-contract", name: "Clean memory read contract", area: "memory", audience: "author",
    oneLine: "The story read asks for each memory one way, and has a claim line for what a character only says.",
    what: "Durability is asked once: the memory type decides what is kept for later (with Permanent memories on, expiration=permanent decides instead). "
      + "The FACT line and the revelation and development types leave the prompt; lasting facts are MEMORY lines. What a character says, claims or reports "
      + "that the transcript does not show is a claim line, stored as \"Ana says: ...\" with the session details, never a lasting fact; a claim told in "
      + "private carries the listener's character tag. A two-line memory reminder sits after the transcript, before the direction reminder. With Three "
      + "focused story reads on, each pass gets its own closing lines. Off by default until the memory spike measures it. Not rated yet.",
    where: settingsAt("#so-clean-contract", "Authoring › Prompt trials"),
    settings: ["memory.cleanContract"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "focused-passes", name: "Three focused story reads", area: "memory", audience: "author",
    oneLine: "The story read asks three times over the same prompt, each time for one kind of line, and names who said every claim.",
    what: "One pass writes changes and facts, one who knows what and what people want, one memories, scene breaks and arcs. Each pass keeps only its own lines; "
      + "the prompt head is the same, so the prompt cache serves passes two and three. Fact and memory lines must attribute a claim to the one who made it, and "
      + "a private telling goes to the one who heard it. Three model calls a read (about 1.65x the read time). Off by default until the memory spike measures it "
      + "(a spike arm: on by default only once adopted). Not rated yet.",
    where: settingsAt("#so-focused-passes", "Authoring › Prompt trials"),
    settings: ["memory.focusedPasses"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "durable-field", name: "Durable or session on every memory", area: "memory", audience: "author",
    oneLine: "The story read marks every memory durable=yes or durable=no, and that mark decides whether it is kept with the lasting facts.",
    what: "A MEMORY line carries durable=yes when a character would need it in a later chapter (a bond, a promise, an injury, a secret learned) and durable=no "
      + "when it only matters now (a position, a gesture, a passing mood). The type still describes the memory; the mark picks the tier. Off by default "
      + "until the memory spike measures it. No extra model call. Not rated yet.",
    where: settingsAt("#so-durable-field", "Authoring › Prompt trials"),
    settings: ["memory.durableField"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "relation-rows", name: "Relations with several partners", area: "memory", audience: "author",
    oneLine: "The story read can record standing relations between two named people or things, several at once.",
    what: "A [rel:Subject:relation] Object line records a relation such as ally_of, serves or owes in the state ledger. One subject can hold the same relation to "
      + "several others at once; [rel-end:...] keeps the ended relation as history. Names fold to the cast and the story's places on both ends, and opposite "
      + "relations (ally and enemy, trusts and distrusts) are queued as a conflict for you. Shown under Current state. No extra model call. Not rated yet.",
    where: settingsAt("#so-relation-rows", "Authoring › Prompt trials"),
    settings: ["memory.relationRows"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
  {
    id: "social-acts", name: "Social acts behind feelings", area: "memory", audience: "author",
    oneLine: "A feeling change can carry what was done (helped, lied, insulted...), and story gates can count those acts over recent turns.",
    what: "When the story read moves a relationship feeling, it may add act=lied (or helped, protected, threatened, insulted, gifted, betrayed, confided). "
      + "The engine keeps a short log per pair, and a gate leaf {\"act\": \"lied\", \"by\": \"player\", \"to\": \"wren\", \"within\": 10} counts it; a "
      + "story pattern can use the act kind too. An act by you needs your own line as evidence. A swipe or edit takes it back. No extra model call. Not rated yet.",
    where: settingsAt("#so-social-acts", "Authoring › Prompt trials"),
    settings: ["memory.socialActs"], doc: "player/memory.md", status: "shipped", needs: ["story"],
  },
];
