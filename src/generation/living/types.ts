import type { Chapter, Checkpoint, GateNode, LivingAutonomy, PrimitiveValue, Quality, TensionLevel, Transition } from "@engine/index";
import type { SceneTestRecord } from "./sceneTest";
import type { DirectorChoice } from "./candidates";

export const LIVING_MAX_NEW_QUALITIES = 2;
export const LIVING_CHAPTER_CAP_WITHOUT_SEALS = 3;
export const LIVING_PROPOSAL_LIMIT = 12;
export const LIVING_OP_CAP = 400;
export const LIVING_STUB_SUFFIX = "_way";
export const LIVING_PACE_TURNS = 3;
export const LIVING_STUB_TURNS = 1;
export const LIVING_BEAT_TURNS = 2;
export const LIVING_BRANCH_LATE_TURNS = 6;
export const LIVING_CHAPTER_PREFIX = "liv_ch_";
export const LIVING_BRANCH_PREFIX = "liv_b";
export interface DivergenceState {
  checkpointId: string | null;
  streak: number;
  lastBoundary: number;
  lastTurn: number;
  last: DivergenceReading | null;
  branchedFrom: string[];
  outrun?: BranchOutrun;
}

export interface BranchOutrun {
  checkpointId: string;
  stubId: string;
  reason: string;
}

export interface DivergenceReading {
  turn: number;
  none: boolean;
  p: number;
  commits: number | null;
  boundary: number;
}

export const createDivergenceState = (): DivergenceState => ({ checkpointId: null, streak: 0, lastBoundary: -1, lastTurn: -1, last: null, branchedFrom: [] });

export const LIVING_PREFETCH_WHY = "prepared ahead: one more way forward the player might take instead of the written ones";

export type LivingOpPayload =
  | { kind: "add-checkpoint"; checkpoint: Checkpoint }
  | { kind: "add-stub"; checkpoint: Checkpoint }
  | { kind: "add-transition"; transition: Transition }
  | { kind: "add-quality"; quality: Quality }
  | { kind: "add-chapter"; chapter: Chapter }
  | { kind: "retire-branch"; stubId: string; from: string };

export type LivingOp = LivingOpPayload & {
  id: string;
  boundary: number;
  messageId: number;
  proposalId: string;
};

export interface LivingAuthored {
  raw: Record<string, unknown>;
  hash: string;
}

export interface DirectorAnchorDraft {
  name: string;
  objective: string;
  tension: TensionLevel;
  snapshot: Record<string, PrimitiveValue>;
  final: boolean;
}

export type DirectorOpening =
  | { kind: "reuse"; gate: GateNode }
  | { kind: "new"; key: string; rubric: string };

export interface DirectorDraft {
  anchor: DirectorAnchorDraft;
  opensWhen: DirectorOpening;
  alsoOpensWhen?: DirectorOpening[];
  newQualities: Array<{ key: string; type: "bool" | "int"; rubric: string }>;
  buildsOn: string | null;
  newChapter: boolean;
  chapterTitle?: string;
  reason: string;
  repaired?: string[];
  changed?: string[];
  advances?: string;
  candidate?: string;
}

export type RefusalStage = "parse" | "ops" | "guard" | "critic" | "capped";

export interface RefusalReason {
  code: string;
  field: string | null;
}

export interface DirectorRefusal {
  stage: RefusalStage;
  reasons: RefusalReason[];
}

export type ProposalStatus = "proposed" | "accepted" | "applied" | "rejected" | "withdrawn" | "failed";

export interface DirectorProposal {
  id: string;
  status: ProposalStatus;
  epoch: string;
  frontierId: string;
  anchorId: string;
  draft: DirectorDraft | null;
  ops: LivingOpPayload[];
  issues: string[];
  refusal?: DirectorRefusal;
  reason: string;
  boundary: number;
  messageId: number;
  attempts: number;
  autonomy: LivingAutonomy;
  kind?: "branch";
  prepared?: boolean;
  convergeTo?: string;
  why?: string;
  appliedAt?: { boundary: number; messageId: number };
  at: string;
}

export interface LivingRuntimeState {
  authored: LivingAuthored | null;
  folded: LivingOp[];
  ops: LivingOp[];
  proposals: DirectorProposal[];
  epochBumps: number;
  passes: number;
  lastPass: { boundary: number; frontierId: string; at: string } | null;
  divergence?: DivergenceState;
  sceneTests?: SceneTestRecord[];
  choices?: DirectorChoice[];
}

export const createLivingState = (): LivingRuntimeState => ({ authored: null, folded: [], ops: [], proposals: [], epochBumps: 0, passes: 0, lastPass: null });
