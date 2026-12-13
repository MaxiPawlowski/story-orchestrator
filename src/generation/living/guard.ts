import type { DirectorDraft } from "./types";

const PLAYER_ACTS = [
  "accept", "accepts", "accepted", "agree", "agrees", "agreed", "decide", "decides", "decided", "choose", "chooses", "chose", "refuse", "refuses", "refused",
  "say", "says", "said", "tell", "tells", "told", "go", "goes", "went", "walk", "walks", "walked", "take", "takes", "took", "feel", "feels", "felt",
  "realize", "realizes", "realise", "realises", "join", "joins", "joined", "promise", "promises", "promised", "attack", "attacks", "attacked",
  "kill", "kills", "killed", "kiss", "kisses", "kissed", "betray", "betrays", "betrayed", "sign", "signs", "signed", "follow", "follows", "followed",
  "leave", "leaves", "left", "answer", "answers", "answered", "reveal", "reveals", "revealed", "confess", "confesses", "confessed",
  "keep", "keeps", "kept", "break", "breaks", "broke", "broken", "fulfil", "fulfill", "fulfills", "fulfilled", "release", "releases", "released",
  "surrender", "surrenders", "surrendered", "give", "gives", "gave", "obey", "obeys", "obeyed", "submit", "submits", "submitted", "trust", "trusts", "trusted",
  "yield", "yields", "yielded", "swear", "swears", "swore", "conclude", "concludes", "concluded", "believe", "believes", "believed",
  "understand", "understands", "understood",
];

const ACTS = PLAYER_ACTS.join("|");

const subjects = (names: readonly string[]): string[] => [
  "\\{\\{user\\}\\}", "the player", "the player character", "you",
  ...names.map((name) => name.trim()).filter((name) => name.length > 1).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
];

export const narratesPlayer = (text: string, playerNames: readonly string[] = []): boolean => {
  const lead = "(?:^|[.;:!?,]\\s*|\\b(?:and|then|so|until|when|after)\\s+)";
  const adverbs = "(?:[a-z]+ly,?\\s+(?:and\\s+)?){0,3}";
  const modal = `${adverbs}(?:must\\s+|will\\s+|has\\s+|have\\s+|is\\s+going\\s+to\\s+|can(?:'|’)?t\\s+help\\s+but\\s+|cannot\\s+help\\s+but\\s+)?${adverbs}`;
  const pattern = new RegExp(`${lead}(?:${subjects(playerNames).join("|")})\\s+${modal}(?:${ACTS})\\b`, "i");
  return pattern.test(text.trim());
};

const SPEECH_ACTS = [
  "ask", "asks", "asking", "asked", "say", "says", "saying", "said", "tell", "tells", "telling", "told", "request", "requests", "requesting", "requested",
  "mention", "mentions", "mentioning", "mentioned", "suggest", "suggests", "suggesting", "suggested", "propose", "proposes", "proposing", "proposed",
  "want", "wants", "wanting", "wanted", "wish", "wishes", "wishing", "intend", "intends", "intending", "intended", "plan", "plans", "planning", "planned",
  "consider", "considers", "considering", "considered", "think", "thinks", "thinking", "wonder", "wonders", "wondering", "try", "tries", "trying", "tried",
  "pursue", "pursues", "pursuing", "pursued", "seek", "seeks", "seeking", "talk", "talks", "talking", "discuss", "discusses", "discussing",
  "express", "expresses", "expressing", "inquire", "inquires", "inquiring", "hope", "hopes", "hoping", "interested", "curious", "willing", "eager",
];

export const SPEECH_ACT_ISSUE = "asks what the player says, asks, wants or intends; ask for an observable state instead (a place reached, a person met, an object in hand)";

export const speechActRubric = (rubric: string, playerNames: readonly string[] = []): boolean => {
  const aux = "(?:is|are|was|were|does|do|did|has|have|had|will|would)";
  const softeners = "(?:(?:still|now|actually|really|openly|already|seriously)\\s+)?";
  const pattern = new RegExp(`\\b${aux}\\s+(?:${subjects(playerNames).join("|")})\\s+${softeners}(?:${SPEECH_ACTS.join("|")})\\b`, "i");
  return pattern.test(rubric.trim());
};

export interface DraftGuardDeps {
  playerNames: readonly string[];
  restatesSecret: (text: string) => boolean;
  namesUnknown?: (texts: readonly string[]) => string[];
}

export const DIRECTOR_NAMES_UNKNOWN = "director-names-unknown";

export function guardDraft(draft: DirectorDraft, deps: DraftGuardDeps): string[] {
  const issues: string[] = [];
  const fields: Array<[string, string]> = [
    ["name", draft.anchor.name],
    ["objective", draft.anchor.objective],
    ...(draft.opensWhen.kind === "new" ? [["opens_when rubric", draft.opensWhen.rubric] as [string, string]] : []),
    ...draft.newQualities.map((quality) => [`rubric of ${quality.key}`, quality.rubric] as [string, string]),
    ...(draft.chapterTitle ? [["chapter title", draft.chapterTitle] as [string, string]] : []),
  ];
  fields.forEach(([label, value]) => {
    if (deps.restatesSecret(value)) issues.push(`the ${label} restates something a character keeps private`);
  });
  if (narratesPlayer(draft.anchor.objective, deps.playerNames)) issues.push("the objective narrates the player's own act");
  if (narratesPlayer(draft.anchor.name, deps.playerNames)) issues.push("the name narrates the player's own act");
  const prose = fields.filter(([label]) => label !== "name" && label !== "chapter title").map(([, value]) => value);
  const unknown = deps.namesUnknown?.(prose) ?? [];
  if (unknown.length) issues.push(`${DIRECTOR_NAMES_UNKNOWN}: the draft names ${unknown.map((name) => `'${name}'`).join(", ")}, which neither the story, its lore `
    + "nor the established memory knows (a name only a reply made up is not a source); use a name the story already has, or describe it without a new name");
  return issues;
}
