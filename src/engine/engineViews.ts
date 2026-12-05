import type { AppliedKey } from "./applyQueue";
import type { PrimitiveValue } from "./schema";

export interface DerivedQualityView {
  boundary: number;
  activeCheckpointId: string;
  checkpointStartedBoundary: number;
  checkpointStartedMessageId: number;
  lastMessageId: number;
  windowFrom?: number;
  values: Readonly<Record<string, PrimitiveValue>>;
  versions?: Readonly<Record<string, number>>;
  applied?: Readonly<Record<string, AppliedKey>>;
  offers?: import("./life/offers").OfferEvidence;
  agendas?: boolean;
}

export interface EntryView {
  boundary: number;
  lastMessageId: number;
  activeCheckpointId: string;
  values: Readonly<Record<string, PrimitiveValue>>;
  fired?: import("./schema").Transition | null;
}
