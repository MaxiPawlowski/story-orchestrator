import { FACT_ENTRY_TYPES, MEMORY_EXPIRATIONS, SESSION_ENTRY_TYPES } from "./types";
import { retryLine, type SummaryRetry } from "./summaryRetry";
import { CLAIM_KNOWLEDGE_LINE, CLAIM_LINE_RULE, CLEAN_EXPIRATION_RULES, CLEAN_TYPE_RULES, cleanImportanceLine, cleanMemoryFormat } from "./cleanContract";

export const PROMISE_ARC_RULE = "Promises the player makes to a cast member are tracked separately as [promised] lines: never write them as arcs.";

export const renderExistingArcs = (openArcs: readonly string[]): string[] => (openArcs.length
  ? ["EXISTING OPEN ARCS (read-only context — do not copy or re-output these):", ...openArcs.map((arc) => `[arc] ${arc}`)]
  : []);

export function renderArcContractSection(openArcs: string[] = [], promisesTracked = false, listedBelow = false, deferrable = openArcs.length > 0): string {
  const existing = openArcs.length ? [...renderExistingArcs(openArcs), ""] : [];
  return [
    ...existing,
    "Track story arcs: open narrative threads still in motion — unresolved conflicts, unfulfilled promises, active goals, open mysteries, unplayed tensions. Report the few " +
      "that matter most, not every loose detail.",
    "Not arcs: tactical/logistical details, single-scene contingencies, or facts about events that already happened and are over.",
    "Output arc lines in exactly these formats:",
    `[arc] <a NEW unresolved thread introduced in this window, not already listed ${listedBelow ? "under EXISTING OPEN ARCS" : "above"}>`,
    "[resolved] <brief description of an existing open arc that this window explicitly closed>",
    "Only mark [resolved] when the window directly closes the thread (promise kept, mystery answered, conflict ended); a related revelation is not a resolution.",
    ...(promisesTracked ? [PROMISE_ARC_RULE] : []),
    ...(deferrable ? DEFERRED_ARC_LINES : []),
  ].join("\n");
}

export const DEFERRED_ARC_LINES = [
  "[deferred] <an existing open arc the player put off> | m=<message index> | \"<the player's exact words, copied character for character>\"",
  "Only write [deferred] when a line the player wrote in this window puts that topic off for now (\"later\", \"not now\", \"let's leave that\"); "
    + "a cast member saying later is not a deferral, and neither is the player simply not mentioning it.",
];

export const EPISTEMIC_MAX_ENTRIES = 20;
export const EPISTEMIC_MAX_RETIRES = 12;

export const PRIVATE_TELLING_RULE = "When a character tells another something in private (out of others' earshot, or asks them to keep it), also write " +
  "[hiding] Teller from <whoever must not hear it, or everyone> | that thing.";
export const SHARED_SUMMARY_PRIVACY_RULE = "Every character reads this summary. Leave out what one character told another in private or keeps from someone " +
  "(a confidence, a secret, a hidden plan); at most say that they spoke privately.";
export const PRIVATE_MEMORY_RULE = "Something told in private (out of others' earshot, or asked to be kept) is not shared knowledge: give its MEMORY line " +
  "the character tag of the one cast member who heard it, or leave it out.";
export const CLAIM_RULE = "A character's claim that something happened which the transcript does not show (\"she told me ...\") is not evidence " +
  "that it happened: record only that they said it (\"Ana says Ben told her ...\"), never the claimed event as known or as a fact.";

export const HEARSAY_RULE = "A rumor a character repeats (\"I heard ...\", \"they say ...\") is hearsay: never write it as a FACT, a MEMORY or a [knows] line; "
  + "at most record that they said it.";

const INTENDS_LINE ="[intends] Character | what they are trying to achieve — only when that character says or shows it in their own words or actions; never the player's";

export function renderEpistemicContractSection(clean = false): string {
  return [
    "On a high-signal knowledge shift (a secret revealed, a lie told, a character learns or is deliberately kept from a fact), also emit per-character knowledge lines:",
    "[knows] Character | fact they now have direct knowledge of",
    "[unaware] Character | fact they do not know that others do",
    "[suspects] Character | something they sense without proof",
    "[believes] Character | something they hold as true that is actually false",
    "[hiding] Concealer from Target | what they are actively concealing",
    INTENDS_LINE,
    "Use each name exactly as it appears in the transcript. Emit these only when the transcript establishes the knowledge — never infer.",
    PRIVATE_TELLING_RULE,
    clean ? CLAIM_KNOWLEDGE_LINE : CLAIM_RULE,
  ].join("\n");
}

const knownEntitiesLine = (entities: readonly string[]) => `Known entities: ${entities.join(", ")}.`;

export interface MemoryTagRules {
  keys?: boolean;
  relations?: boolean;
  durable?: boolean;
  clean?: boolean;
  permanent?: boolean;
}

export const RELATION_RULES = [
  "When the window shows a standing relation between two named people, groups or things, emit one relation line per pair:",
  "[rel:Subject:relation] Object",
  "relation is a short snake_case verb phrase (ally_of, enemy_of, married_to, serves, owes, trusts, distrusts, rival_of). One subject may hold the same "
    + "relation to several objects: write one line each. When the window ends a relation, write [rel-end:Subject:relation] Object instead.",
];

export const KEYS_FIELD = ' [keys="k1,k2,k3"]';
export const KEYS_RULE = "keys: up to 3 short lookup words someone may later use to ask about this memory (an object, place, nickname or theme), "
  + "not names already in entity.";

export function renderLedgerContractSection(entities: string[] = [], relations = false): string {
  const known = entities.length ? [knownEntitiesLine(entities)] : [];
  return [
    ...known,
    "When an entity's current physical or operational state is explicitly shown, emit state lines:",
    "[state:EntityName:type] field=value | field=value",
    "type is one of character|object|place|faction. Include only fields explicitly stated or directly shown; omit anything unknown (never write field=unknown).",
    ...(relations ? RELATION_RULES : []),
  ].join("\n");
}

const TIER_TYPE_RULES = [
  `Facts tier types (${FACT_ENTRY_TYPES.join(", ")}) — durable, cross-session:`,
  "- fact: an established truth about a character or the world.",
  "- relationship: the current state of the bond between participants.",
  "- preference: something the user demonstrably enjoys (tone, pacing, content).",
  "- event: a significant event that occurred and should be recalled.",
  `Session tier types (${SESSION_ENTRY_TYPES.join(", ")}) — finer within-chapter specifics:`,
  "- scene: a current/recent scene detail (location, atmosphere, time, layout).",
  "- revelation: something revealed or discovered in this exchange.",
  "- development: how a relationship or situation changed.",
  "- detail: a specific fact, name, object, or physical detail mentioned.",
];

export const DURABLE_FIELD = " durable=<yes|no>";

export const DURABLE_RULES = [
  `Memory types (${[...FACT_ENTRY_TYPES, ...SESSION_ENTRY_TYPES].join(", ")}) only describe the item: fact, relationship, preference, event, scene, revelation, `
    + "development or detail.",
  "durable decides where it is kept. Ask: would a character need this in a later chapter to act or speak correctly?",
  "- durable=yes: it stays true or keeps mattering after this scene: who someone is, a bond or its change, a promise or debt, an injury, an owned or lost "
    + "object, a decision, a secret learned, a place's lasting state, a plan agreed.",
  "- durable=no: it matters only now: where someone stands, a gesture, a passing mood, the current errand or route, the atmosphere, what is in a hand this moment.",
  "Decide durable for each line on its own; a scene, revelation, development or detail can be durable=yes, an event can be durable=no.",
];

const MEMORY_TASK = "Also extract memory notes worth keeping across turns, report scene breaks, and track story arcs.";
const ENTITY_RULE = "Optionally tag involved named entities (proper nouns only) as entity=\"Name1,Name2\". Add character=\"<roster id from the Cast line>\" only "
  + "when the memory is private to that one cast member (only they saw, know or feel it); a tagged memory is shown to that member alone, so shared "
  + "knowledge carries no character tag.";
const SCENE_LINES = ["Then report whether a scene break occurred in this window:", "SCENE_BREAK at=<message index> reason=<time_skip|location|divider|cast>",
  "If no scene break occurred, output SCENE_NONE.", ""];

const cleanMemoryRules = (tags: MemoryTagRules) => [
  MEMORY_TASK,
  ...(tags.permanent ? CLEAN_EXPIRATION_RULES : CLEAN_TYPE_RULES),
  cleanImportanceLine(tags.permanent === true),
  ENTITY_RULE,
  PRIVATE_MEMORY_RULE,
  CLAIM_LINE_RULE,
  "Output additional lines in this exact format:",
  ...cleanMemoryFormat(tags.permanent === true, tags.keys ? KEYS_FIELD : ""),
  ...(tags.keys ? [KEYS_RULE] : []),
  ...SCENE_LINES,
];

const memoryRules = (tags: MemoryTagRules = {}) => (tags.clean ? cleanMemoryRules(tags) : [
  MEMORY_TASK,
  ...(tags.durable ? DURABLE_RULES : TIER_TYPE_RULES),
  `Rate importance 1-3 (1=atmospheric/minor, 2=useful context, 3=critical/defining) and classify expiration as one of ${MEMORY_EXPIRATIONS.join("|")}.`,
  ENTITY_RULE,
  PRIVATE_MEMORY_RULE,
  CLAIM_RULE,
  "Output additional lines in this exact format:",
  `MEMORY type=<type>${tags.durable ? DURABLE_FIELD : ""} importance=<1|2|3> expiration=<scene|session|permanent> [entity="Name1,Name2"] [character="<roster id>"]${tags.keys ? KEYS_FIELD : ""} `
    + 'text="memory text" evidence="exact quote from transcript"',
  ...(tags.keys ? [KEYS_RULE] : []),
  ...SCENE_LINES,
]);

export function renderMemoryContractAddendum(openArcs: string[] = [], capable = false, entities: string[] = [], promises: string | null = null,
  tags: MemoryTagRules = {}): string {
  return [
    ...memoryRules(tags),
    renderArcContractSection(openArcs, promises !== null),
    ...(promises ? ["", promises] : []),
    ...(capable ? ["", renderEpistemicContractSection(tags.clean), "", renderLedgerContractSection(entities, tags.relations)] : []),
  ].join("\n");
}

export interface MemoryContractParts {
  rules: string;
  context: string[];
}

export interface PromiseContractParts {
  rules: string;
  open: string;
}

export function renderMemoryContractParts(openArcs: string[] = [], capable = false, entities: string[] = [], promises: PromiseContractParts | null = null,
  tags: MemoryTagRules = {}): MemoryContractParts {
  return {
    rules: [
      ...memoryRules(tags),
      renderArcContractSection([], promises !== null, true, openArcs.length > 0),
      ...(promises?.rules ? ["", promises.rules] : []),
      ...(capable ? ["", renderEpistemicContractSection(tags.clean), "", renderLedgerContractSection([], tags.relations)] : []),
    ].join("\n"),
    context: [
      ...(openArcs.length ? [renderExistingArcs(openArcs).join("\n")] : []),
      ...(promises?.open ? [promises.open] : []),
      ...(capable && entities.length ? [knownEntitiesLine(entities)] : []),
    ],
  };
}

export const SUMMARY_TASK = "Write plain TEXT ONLY. Do NOT continue the roleplay or speak as any character.";

const NAMES_RULE = "Use every name exactly as written. Invent nothing.";

export function buildArcSummaryPrompt(arcContent: string, sceneSummaries: string, memories: string): string {
  const sceneSection = sceneSummaries ? `\nSCENE SUMMARIES:\n${sceneSummaries}\n` : "";
  const memSection = memories ? `\nKEY MEMORIES FROM THIS ARC:\n${memories}\n` : "";
  return [
    SUMMARY_TASK,
    "Write a single paragraph summarising the story arc below from opening to resolution.",
    `Write in past tense, narrative style. Cover what happened, who was involved, and how it resolved. Be concise — 3-5 sentences. ${NAMES_RULE}`,
    "Output only the paragraph, no labels or commentary.",
    "",
    `ARC: ${arcContent}${sceneSection}${memSection}`,
  ].join("\n");
}

export interface EpistemicPassEntry {
  tag: string;
  subject: string;
  content: string;
  hiddenFrom?: string;
}

export const RETIRE_LINE = "After your new entries, output [retire] <number> for each existing entry that this scene explicitly supersedes, contradicts, or resolves. ";
export const QUOTED_RETIRE_LINE = "After your new entries, output [retire] <number> | \"words copied exactly from the scene that show the change\" for each existing entry "
  + "that this scene explicitly supersedes, contradicts, or resolves. A retire without words copied from the scene is ignored. ";

export function buildEpistemicPassPrompt(sceneText: string, participants: string[], existingEntries: EpistemicPassEntry[] = [], reasoning = "", quoteRetire = false): string {
  const participantHint = participants.length ? `Characters present in this scene: ${participants.join(", ")}.` : "";
  const existingBlock = existingEntries.length
    ? [
        "Existing knowledge entries (do not repeat these as new entries):",
        ...existingEntries.map((entry, index) => {
          const label = entry.tag === "hiding" && entry.hiddenFrom ? `[hiding] ${entry.subject} from ${entry.hiddenFrom} | ${entry.content}` : `[${entry.tag}] ${entry.subject} | ${entry.content}`;
          return `[${index + 1}] ${label}`;
        }),
        `${quoteRetire ? QUOTED_RETIRE_LINE : RETIRE_LINE}Only retire on an explicit change — never on inference. Output at most ${EPISTEMIC_MAX_RETIRES} [retire] lines.`,
        "",
      ]
    : [];
  return [
    "[EPISTEMIC EXTRACTION TASK — output structured data only. Do NOT continue the roleplay.]",
    "Build a knowledge map: for each named character, what do they know, what do they falsely believe, what do they suspect, and what are they concealing?",
    "Output one entry per character per fact, using these tags:",
    "[knows]    Character | fact they have direct knowledge of",
    "[unaware]  Character | fact they do not know (but others do)",
    "[suspects] Character | incomplete belief — they sense something but lack proof",
    "[believes] Character | something they hold as true that is actually false",
    "[hiding]   Concealer from Target | what they are actively concealing",
    INTENDS_LINE,
    "Rules:",
    "- Only record what the scene establishes — do not infer beyond what is shown.",
    "- Use each character's name exactly as it appears. One character and one fact per line. No duplicates.",
    "- ASYMMETRY ONLY: record knowledge only where the characters differ. Never record what every character present directly saw, heard or was told together (the setting, " +
      "shared events, things said to the whole group).",
    "- WITNESS: if the scene states that only some of the characters present observed something, you MUST output a [knows] line for each of them.",
    "- DECEPTION: when a character makes a false statement, write [hiding] for the liar; if a listener accepts it unchallenged, also write [believes] for them with the false content.",
    "- KNOWS vs SUSPECTS: a character explicitly told a fact [knows] it; reserve [suspects] for a feeling without direct information.",
    "- BELIEVES is ONLY for demonstrably false beliefs — never for correct conclusions or mere feelings.",
    `- PRIVATE: ${PRIVATE_TELLING_RULE}`,
    `- CLAIMS: ${CLAIM_RULE}`,
    `- LENGTH: output at most ${EPISTEMIC_MAX_ENTRIES} entries, the most important asymmetries first, one short sentence each. Then stop.`,
    "If nothing is established, output NONE.",
    "",
    ...existingBlock,
    participantHint,
    "Scene:",
    sceneText,
    ...(reasoning ? ["", reasoning] : []),
    "",
    "Output:",
  ].filter((line) => line !== "").join("\n");
}

export interface LedgerPassEntity {
  name: string;
  type: string;
}

export function buildLedgerPassPrompt(excerpt: string, entityList: LedgerPassEntity[] = []): string {
  const entityLines = entityList.length ? entityList.map((entity) => `- ${entity.name} (${entity.type})`).join("\n") : "- (no list: use the entities the excerpt names)";
  return [
    "[STATE EXTRACTION TASK — do NOT continue the roleplay. Output structured data only.]",
    "Track the current physical and operational state of known entities.",
    "Known entities:",
    entityLines,
    "Available fields by type:",
    "- character: location, injuries, outfit_disguise, mood, active_goal, carried_items",
    "- object: owner, location, condition, status",
    "- place: occupants, hazards, political_control, damage, accessibility",
    "- faction: leadership, objective, alliances, hostility_level",
    "Output one line per entity, the tag first then all known fields separated by |:",
    "[state:EntityName:type] field=value | field=value",
    "STRICT RULES:",
    "- Include ONLY fields explicitly stated or directly shown. Never infer.",
    "- Omit any uncertain field entirely — never write field=unknown or a placeholder.",
    "- An entity not mentioned in the excerpt produces no line.",
    "If nothing is known about any entity, output NONE.",
    "",
    "Excerpt:",
    excerpt,
    "",
    "Output:",
  ].join("\n");
}

export function buildSceneSummaryPrompt(sceneText: string): string {
  return [
    SUMMARY_TASK,
    "Write a 2-3 sentence summary of the following scene for use as scene history.",
    `Write in past tense, narrative style. Capture what happened, where, and the emotional tone. Be concise. ${NAMES_RULE}`,
    SHARED_SUMMARY_PRIVACY_RULE,
    "Output only the summary text. No notes, no commentary, no disclaimers.",
    "",
    "SCENE:",
    sceneText,
  ].join("\n");
}

export function buildSceneReducePrompt(partsText: string): string {
  return [
    "The scene below was too long to summarize at once, so each part was summarized in order.",
    SUMMARY_TASK,
    "Combine the part summaries into one 2-3 sentence summary of the whole scene for use as scene history.",
    `Write in past tense, narrative style. Keep what happened, where, and the emotional tone. Be concise. ${NAMES_RULE}`,
    SHARED_SUMMARY_PRIVACY_RULE,
    "Output only the summary text. No notes, no commentary, no disclaimers.",
    "",
    "PART SUMMARIES:",
    partsText,
  ].join("\n");
}

export function buildShortTermSummaryPrompt(previousSummary: string | null, recentText: string, retry: SummaryRetry | null = null): string {
  const asked = retry?.kind === "keep" ? (previousSummary && retry.names.length ? retry : null) : retry;
  return [
    SUMMARY_TASK,
    "Maintain a rolling 3-5 sentence summary of recent play; it complements scene history during long scenes.",
    previousSummary
      ? "Update the existing summary with the new messages: keep what still matters, fold in what changed, drop what the new messages made irrelevant."
      : "Write the summary from the messages below.",
    `Write in past tense, narrative style. ${NAMES_RULE} Output only the updated summary text. No notes, no commentary.`,
    SHARED_SUMMARY_PRIVACY_RULE,
    ...(asked ? [retryLine(asked)] : []),
    ...(previousSummary ? ["", "EXISTING SUMMARY:", previousSummary] : []),
    "",
    "NEW MESSAGES:",
    recentText,
  ].join("\n");
}
