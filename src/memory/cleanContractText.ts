import type { MemoryEntryType, MemoryExpiration } from "./types";

export const EXPIRATION_FOR_ENTRY_TYPE: Record<MemoryEntryType, MemoryExpiration> = {
  fact: "permanent",
  relationship: "permanent",
  preference: "permanent",
  event: "permanent",
  scene: "scene",
  revelation: "session",
  development: "session",
  detail: "session",
  claim: "session",
};

const TYPE_LINES = [
  "- fact: something that stays true: who someone is, a condition or injury, an owned or lost thing, a decision, a secret learned, a place's lasting state.",
  "- relationship: the standing bond between two people, or how it changed.",
  "- event: something that happened and will matter later, or how a situation changed.",
  "- preference: something the user demonstrably enjoys (tone, pacing, content).",
];

const NOW_LINES = [
  "- scene: where and when, the atmosphere.",
  "- detail: a passing specific: a gesture, what is in a hand, the current errand.",
  "- claim: what a character says that the transcript does not show (the claim rule below).",
];

export const CLEAN_TYPE_RULES = [
  "Memory types kept for later (they stay true or keep mattering in a later chapter):",
  ...TYPE_LINES,
  "Memory types kept only for now:",
  ...NOW_LINES,
];

export const CLEAN_EXPIRATION_RULES = [
  "Memory types only describe the item:",
  ...TYPE_LINES,
  ...NOW_LINES,
  "expiration decides where it is kept. Ask: would a character need this in a later chapter to act or speak correctly?",
  "- expiration=permanent: a character will need it in a later chapter to act or speak correctly.",
  "- expiration=session: it matters for this chapter.",
  "- expiration=scene: it matters only now.",
  "A claim line is never kept with the lasting facts, whatever its expiration.",
];

const IMPORTANCE = "Rate importance 1-3 (1=atmospheric/minor, 2=useful context, 3=critical/defining)";
export const cleanImportanceLine = (expiration: boolean) => `${IMPORTANCE}${expiration ? " and set expiration as above" : ""}.`;

export const CLAIM_LINE_RULE = "What a character says, claims, reports or accuses happened or is true, which the transcript does not show, is a claim line "
  + "naming them (type=claim speaker=\"<name>\"), never a fact and never a [knows]. A cast member's own plan or goal stays [intends]; a promise the player "
  + "makes stays [promised]; a cast member's promise is not a claim. A private telling is a claim line only if it claims something, with character= of "
  + "the one who heard it.";

export const CLAIM_KNOWLEDGE_LINE = "What someone only claims is not [knows] for anyone; write it as a claim line.";

export const CLEAN_HEARSAY_RULE = "A rumor a character repeats (\"I heard ...\", \"they say ...\") is hearsay: never write it as a MEMORY line (a claim line "
  + "included) or a [knows] line.";

export const CLEAN_NEIGHBOUR_RULE = "A MEMORY line about one of them may add same=m<n> before text= when the window only repeats it (nothing new is stored), "
  + "or update=m<n> when the window changes it (your line replaces that memory). A line without either is new.";

export const CLEAN_RECALL_LINE = "4. Write a memory line only for what the transcript shows; if nothing changed, output NO_DELTA.";

const CLAIM_RECAP = "What a character only says is a claim line naming them, never a fact; a private telling carries character= of the one who heard it.";

export const MEMORY_RECAP_TYPE = [
  "Memory: fact, relationship, event and preference are kept for later; scene and detail only for now.",
  CLAIM_RECAP,
];

export const MEMORY_RECAP_EXPIRATION = [
  "Memory: expiration=permanent only for what a character will need in a later chapter; session for this chapter, scene only for now.",
  CLAIM_RECAP,
];

export const memoryRecap = (expiration: boolean): readonly string[] => (expiration ? MEMORY_RECAP_EXPIRATION : MEMORY_RECAP_TYPE);

export const cleanMemoryFormat = (expiration: boolean, keysField: string): string[] => {
  const tail = `${expiration ? " expiration=<scene|session|permanent>" : ""} [entity="Name1,Name2"] [character="<roster id>"]`;
  return [
    `MEMORY type=<type> importance=<1|2|3>${tail}${keysField} text="memory text" evidence="exact quote from transcript"`,
    `MEMORY type=claim speaker="<name as in the transcript>" importance=<1|2|3>${tail} text="<Speaker> says ..." evidence="exact quote from transcript"`,
  ];
};

export const cleanMemoryRules = (permanent: boolean, keys: boolean, [task, entity, privacy, keysField, keysRule]: readonly string[], scene: readonly string[]): string[] => [
  task,
  ...(permanent ? CLEAN_EXPIRATION_RULES : CLEAN_TYPE_RULES),
  cleanImportanceLine(permanent),
  entity,
  privacy,
  CLAIM_LINE_RULE,
  "Output additional lines in this exact format:",
  ...cleanMemoryFormat(permanent, keys ? keysField : ""),
  ...(keys ? [keysRule] : []),
  ...scene,
];

const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const claimText = (speaker: string, text: string): string => {
  const said = text.replace(new RegExp(`^${escaped(speaker.trim())}\\s+(?:says|said|claims|claimed)\\b[:,]?\\s*`, "i"), "").trim();
  return `${speaker.trim()} says: ${said || text.trim()}`;
};

export const reattributedClaim = (text: string, from: string, to: string): string => {
  const prefix = `${from.trim()} says: `;
  return claimText(to, text.startsWith(prefix) ? text.slice(prefix.length) : text);
};
