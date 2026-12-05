import { CLOCK_STORY_TIME_KEY, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { agendaPlan } from "@engine/life/agendaPlan";
import { isRecord } from "@utils/guards";

export const PROPOSAL_RING_CAP = 40;
export const MEANWHILE_PASS_CAP = 64;
export const MEANWHILE_MIN_GAP = 8;
export const PROPOSAL_STATUSES = ["proposed", "accepted", "applied", "rejected"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];
export const MEANWHILE_ACCEPT_MODES = ["auto", "review", "off"] as const;
export type MeanwhileAcceptMode = (typeof MEANWHILE_ACCEPT_MODES)[number];
export const DEFAULT_MEANWHILE_ACCEPT_MODE: MeanwhileAcceptMode = "auto";

export interface ProposalLanding {
  boundary: number;
  messageId: number;
}

export interface MeanwhileProposal {
  id: string;
  memberId: string;
  agendaId: string;
  methodId?: string;
  step?: number;
  text: string;
  public: false;
  reason: string;
  sourceWindow: { from: number; to: number };
  boundary: number;
  status: ProposalStatus;
  decision?: string;
  appliedAt?: ProposalLanding;
}

export interface MeanwhilePass extends ProposalLanding {
  reason: string;
  storyTime?: number;
}

export interface AgendaProposalsState {
  proposals: MeanwhileProposal[];
  passes: MeanwhilePass[];
}

export const createAgendaProposals = (): AgendaProposalsState => ({ proposals: [], passes: [] });

export const isMeanwhileAcceptMode = (value: unknown): value is MeanwhileAcceptMode => MEANWHILE_ACCEPT_MODES.some((mode) => mode === value);

const readWindow = (value: unknown): MeanwhileProposal["sourceWindow"] | null =>
  (isRecord(value) && Number.isInteger(value.from) && Number.isInteger(value.to) ? { from: value.from as number, to: value.to as number } : null);

const readLanding = (value: unknown): ProposalLanding | null =>
  (isRecord(value) && Number.isInteger(value.boundary) && Number.isInteger(value.messageId) ? { boundary: value.boundary as number, messageId: value.messageId as number } : null);

const readProposal = (value: unknown): MeanwhileProposal | null => {
  if (!isRecord(value)) return null;
  const window = readWindow(value.sourceWindow);
  const text = (key: string) => (typeof value[key] === "string" ? (value[key] as string) : null);
  const status = PROPOSAL_STATUSES.find((entry) => entry === value.status);
  const [id, memberId, agendaId, body, reason] = ["id", "memberId", "agendaId", "text", "reason"].map(text);
  if (!id || !memberId || !agendaId || !body || reason === null || !window || !status || !Number.isInteger(value.boundary)) return null;
  const decision = text("decision");
  const methodId = text("methodId");
  const landing = readLanding(value.appliedAt);
  if (status === "applied" && !landing) return null;
  return {
    id, memberId, agendaId, ...(methodId ? { methodId } : {}), ...(Number.isInteger(value.step) ? { step: value.step as number } : {}),
    text: body, public: false, reason, sourceWindow: window, boundary: value.boundary as number, status,
    ...(decision ? { decision } : {}), ...(status === "applied" && landing ? { appliedAt: landing } : {}),
  };
};

const readPass = (value: unknown): MeanwhilePass | null => {
  const landing = readLanding(value);
  if (!landing || !isRecord(value) || typeof value.reason !== "string") return null;
  return { ...landing, reason: value.reason, ...(Number.isInteger(value.storyTime) ? { storyTime: value.storyTime as number } : {}) };
};

export const sanitizeAgendaProposals = (value: unknown): AgendaProposalsState | undefined => {
  if (!isRecord(value) || !Array.isArray(value.proposals)) return undefined;
  return {
    proposals: value.proposals.map(readProposal).filter((entry): entry is MeanwhileProposal => entry !== null).slice(-PROPOSAL_RING_CAP),
    passes: (Array.isArray(value.passes) ? value.passes : []).map(readPass).filter((entry): entry is MeanwhilePass => entry !== null).slice(-MEANWHILE_PASS_CAP),
  };
};

const unland = (proposal: MeanwhileProposal): MeanwhileProposal => {
  const next: MeanwhileProposal = { ...proposal, status: "accepted" };
  delete next.appliedAt;
  return next;
};

export const rollbackAgendaProposals = (state: AgendaProposalsState, messageId: number): AgendaProposalsState => {
  const kept = state.proposals.filter((proposal) => proposal.sourceWindow.to < messageId);
  const proposals = kept.map((proposal) => (proposal.appliedAt && proposal.appliedAt.messageId >= messageId ? unland(proposal) : proposal));
  const passes = state.passes.filter((pass) => pass.messageId < messageId);
  const changed = kept.length !== state.proposals.length || proposals.some((proposal, index) => proposal !== kept[index]) || passes.length !== state.passes.length;
  return changed ? { proposals, passes } : state;
};

export const STALE_PROPOSAL = "dropped at landing: that way was given up, the plan ended or it is paused";

export const landAcceptedProposals = (
  state: AgendaProposalsState, at: ProposalLanding, stale: (proposal: MeanwhileProposal) => boolean = () => false,
): AgendaProposalsState => {
  if (!state.proposals.some((proposal) => proposal.status === "accepted")) return state;
  return {
    ...state,
    proposals: state.proposals.map((proposal): MeanwhileProposal => {
      if (proposal.status !== "accepted") return proposal;
      return stale(proposal) ? { ...proposal, status: "rejected", decision: STALE_PROPOSAL } : { ...proposal, status: "applied", appliedAt: { ...at } };
    }),
  };
};

export const proposalStale = (story: NormalizedStory | null, values: Readonly<Record<string, PrimitiveValue>>, proposal: MeanwhileProposal, on = true): boolean => {
  const member = story?.life?.members.find((entry) => entry.id === proposal.memberId);
  const agenda = member?.agenda.find((entry) => entry.id === proposal.agendaId);
  if (!member || !agenda) return true;
  const plan = agendaPlan(member.id, agenda, values, on);
  return Boolean(plan.ended || plan.paused || (plan.adaptive && plan.method?.id !== proposal.methodId));
};

export const recordMeanwhilePass = (state: AgendaProposalsState, pass: MeanwhilePass): AgendaProposalsState =>
  ({ ...state, passes: [...state.passes, pass].slice(-MEANWHILE_PASS_CAP) });

export const decideProposal = (state: AgendaProposalsState, id: string, status: "accepted" | "rejected", reason = ""): AgendaProposalsState | null => {
  const proposal = state.proposals.find((entry) => entry.id === id && entry.status === "proposed");
  if (!proposal) return null;
  return { ...state, proposals: state.proposals.map((entry) => (entry === proposal ? { ...entry, status, ...(reason ? { decision: reason } : {}) } : entry)) };
};

const lineKey = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const sameLine = (left: string, right: string): boolean => {
  const [a, b] = [lineKey(left), lineKey(right)];
  return Boolean(a && b) && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `));
};

export const repeatsHeldLine = (state: AgendaProposalsState, proposal: Pick<MeanwhileProposal, "memberId" | "agendaId" | "text">): boolean =>
  state.proposals.some((held) => held.status !== "rejected" && held.memberId === proposal.memberId && held.agendaId === proposal.agendaId && sameLine(held.text, proposal.text));

export const landedMeanwhile = (state: AgendaProposalsState | undefined, memberId: string): string[] =>
  (state?.proposals ?? []).filter((proposal) => proposal.status === "applied" && proposal.memberId === memberId).map((proposal) => proposal.text)
    .reduce<string[]>((lines, text) => {
      const at = lines.findIndex((line) => sameLine(line, text));
      if (at < 0) return [...lines, text];
      return text.length > lines[at].length ? lines.map((line, index) => (index === at ? text : line)) : lines;
    }, []);

export const hasOpenAgenda = (story: NormalizedStory | null, values: Readonly<Record<string, PrimitiveValue>>, on = true): boolean =>
  (story?.life?.members ?? []).some((member) => member.agenda.some((agenda) => agendaPlan(member.id, agenda, values, on).moving));

export interface MeanwhileDueInput {
  mode: MeanwhileAcceptMode;
  boundary: number;
  openAgenda: boolean;
  storyTime?: number;
  event?: boolean;
}

export const storyTimeOf = (values: Readonly<Record<string, PrimitiveValue>>): number | undefined => {
  const time = values[CLOCK_STORY_TIME_KEY];
  return typeof time === "number" ? time : undefined;
};

export const meanwhileDue = (state: AgendaProposalsState | undefined, input: MeanwhileDueInput): boolean => {
  if (input.mode === "off" || !input.openAgenda) return false;
  if (state?.proposals.some((proposal) => proposal.status === "proposed")) return false;
  const last = state?.passes.at(-1);
  const timePassed = input.storyTime !== undefined && last?.storyTime !== undefined && input.storyTime > last.storyTime;
  const event = input.event !== false;
  return !last ? event : timePassed || (event && input.boundary - last.boundary >= MEANWHILE_MIN_GAP);
};
