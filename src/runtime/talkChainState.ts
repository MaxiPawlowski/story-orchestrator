import type { Decision } from "./talkDirector";
import type { VoicePlan } from "./talkPacing";
import type { SpeechReservation } from "./speechLedger";
import type { ChainEndReason } from "./chainEnds";
import type { RunGuard } from "./runToken";

export interface PassState {
  loud: boolean;
  forced: boolean;
  spoke: boolean;
  key: string | null;
  resume: boolean;
}

export interface SpokenVoice {
  messageId: number;
  lastSpeaker: string | null;
}

export interface CachedDecision {
  key: string;
  decision: Decision;
  run: RunGuard;
  messageId: number;
  checkpointId: string;
}

export interface Reconciled {
  key: string;
  run: RunGuard | null;
}

export interface PendingDecision {
  key: string;
  promise: Promise<Decision>;
  run: RunGuard;
}

// One player turn's chain: how many voices have answered, which checkpoint it began in, and
// whether it should stop. `aborted` is set by a player STOP; `hold` remembers whether extraction
// was parked so it is lifted exactly once.
export interface ChainState {
  key: string;
  chatId: string;
  checkpointId: string;
  spokeCount: number;
  aborted: boolean;
  hold: boolean;
  speakers: string[];
  offScript: number;
  expected: string | null;
  reservation: SpeechReservation | null;
  plan: VoicePlan | null;
  first: VoicePlan | null;
  firstEligible?: string[];
  release: (() => void) | null;
  endAfter: boolean;
  why: ChainEndReason | null;
  voice: { messageId: number; rosterId: string | null } | null;
  recovering: SpokenVoice | null;
}
