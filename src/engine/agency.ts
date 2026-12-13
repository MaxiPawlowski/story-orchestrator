import type { AgencyPolicy, Checkpoint, NormalizedStory, ObjectiveKind, Story } from "./schema";

export type DecisiveAct = NonNullable<AgencyPolicy["decisive_act"]>;
import { openPhase } from "./stretch";

// The policy is the defaults, not "absent = today's phrasing": every story that
// does not declare `agency` gets these, which is a deliberate behaviour change (spec addendum
// §Agency). An author who wants escalation phrased the old way sets the booleans false.
export const DEFAULT_AGENCY: AgencyPolicy = {
  protect_player_choice: true,
  never_narrate_player_action: true,
  objective_kind: "world_pressure",
  player_attempts_only: false,
};

export const OBJECTIVE_KINDS: readonly ObjectiveKind[] = ["world_pressure", "player_action"];

export const agencyFor = (checkpoint: Checkpoint | null | undefined): AgencyPolicy => ({ ...DEFAULT_AGENCY, ...(checkpoint?.agency ?? {}) });

export const agencyForCheckpoint = (story: NormalizedStory | null | undefined, checkpointId: string | null | undefined): AgencyPolicy =>
  agencyFor(checkpointId ? story?.checkpointById[checkpointId] : null);

export const PLAYER_REF = "{{user}}";

const CLIMAX_TENSION = new Set(["critical", "peak"]);

export const decisiveActFor = (story: Pick<Story, "transitions"> | null | undefined, checkpoint: Checkpoint | null | undefined): DecisiveAct => {
  if (!checkpoint) return "any";
  if (checkpoint.agency?.decisive_act) return checkpoint.agency.decisive_act;
  const climax = CLIMAX_TENSION.has(checkpoint.tension_target ?? "") || Boolean(checkpoint.checks?.length)
    || (story?.transitions ?? []).some((transition) => transition.from === checkpoint.id && Boolean(transition.check));
  return climax ? "player" : "any";
};

export const DECISIVE_ACT_LINE = `This scene turns on ${PLAYER_REF}'s own decisive act: companions may help set it up (an opening, a warning, a hand), `
  + `but the act that settles it is ${PLAYER_REF}'s; no one else lands it, wins it or ends it.`;

/** The clause every prompt and hint carries when the player's own acts are not narration's to write. */
export const PLAYER_ACTION_CLAUSE = `${PLAYER_REF}'s own words and decisions are theirs to write: do not narrate ${PLAYER_REF} acting, accepting, agreeing or refusing.`;

export const PLAYER_MIND_CLAUSE = `Never decide how ${PLAYER_REF} feels, what ${PLAYER_REF} believes or what ${PLAYER_REF} concludes: characters may guess at it, never settle it.`;

/**
 * How the world may press, given which kind of objective this is. A `player_action` objective still
 * has stakes, but the move belongs to the player — so the world sets the situation up and stops.
 */
export const NO_CLOSING_QUESTION_CLAUSE = `End on something that just happened or a character's move, not on scenery or mood, and never on a question asking ${PLAYER_REF} what they do.`;

export const objectiveClause = (kind: ObjectiveKind): string =>
  kind === "player_action"
    ? `This objective needs ${PLAYER_REF}'s own act: present the situation and the choice, then stop — do not resolve it for them. ${NO_CLOSING_QUESTION_CLAUSE}`
    : `This objective is world pressure: the world presses, answers and escalates on its own, without requiring ${PLAYER_REF} to comply.`;

export const NO_SKIP_CLAUSE = `Stay in the present moment and place: never skip ahead in time or move ${PLAYER_REF} and their party somewhere new unless ${PLAYER_REF} chose to go.`;

export const PLAYER_ATTEMPTS_CLAUSE = `${PLAYER_REF}'s message states an attempt; decide its outcome from the world — it may fail.`;

export const agencyClauses = (policy: AgencyPolicy): string[] => [
  objectiveClause(policy.objective_kind),
  ...(policy.protect_player_choice ? [`Never narrate ${PLAYER_REF} accepting what they refused, or going where they declined to go.`] : []),
  ...(policy.never_narrate_player_action ? [PLAYER_ACTION_CLAUSE, PLAYER_MIND_CLAUSE] : []),
  ...(policy.player_attempts_only ? [PLAYER_ATTEMPTS_CLAUSE] : []),
];

export const renderAgencyPolicy = (policy: AgencyPolicy): string => agencyClauses(policy).map((clause) => `- ${clause}`).join("\n");

export const OBJECTIVE_BLOCK_MODES = ["auto", "off"] as const;

export const OBJECTIVE_LINE_HEADER = "Objective:";

export const authorsOwnNote = (checkpoint: Checkpoint | null | undefined): boolean => {
  const note = checkpoint?.effects?.author_note;
  if (typeof note === "string") return note.trim().length > 0;
  if (note && typeof note === "object" && !Array.isArray(note)) {
    const text = (note as { text?: unknown }).text;
    return typeof text === "string" && text.trim().length > 0;
  }
  return false;
};

export const objectiveLineApplies = (story: Pick<Story, "objective_block"> | null | undefined, checkpoint: Checkpoint | null | undefined, playerTurns = 0): boolean =>
  Boolean(story && checkpoint) && story?.objective_block !== "off" && Boolean(checkpoint?.objective?.trim()) && !authorsOwnNote(checkpoint) && !openPhase(checkpoint, playerTurns);

export const objectiveLine = (checkpoint: Checkpoint, policy: AgencyPolicy): string => `${OBJECTIVE_LINE_HEADER} ${checkpoint.objective.trim()} ${objectiveClause(policy.objective_kind)}`;
