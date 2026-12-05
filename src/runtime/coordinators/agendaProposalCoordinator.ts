import type { EngineState, NormalizedStory } from "@engine/index";
import { askText, type ModelCall } from "@extraction/modelRoute";
import { fnv1a } from "../hash";
import { createAgendaProposals, decideProposal, PROPOSAL_RING_CAP, repeatsHeldLine, type AgendaProposalsState, type MeanwhileProposal } from "../agendaProposals";
import { buildMeanwhilePrompt, meanwhileTarget, parseMeanwhile, type MeanwhileParse } from "../meanwhilePrompt";
import { beginRun, type RunOwnership } from "../runToken";

export const MEANWHILE_MAX_TOKENS = 300;

export interface AgendaProposalDeps {
  getStory: () => NormalizedStory | null;
  getState: () => EngineState | null;
  getProposals: () => AgendaProposalsState | undefined;
  setProposals: (next: AgendaProposalsState) => void;
  window: (from: number, to: number) => Array<{ speaker: string; text: string }>;
  model: () => ModelCall;
  ownership: RunOwnership;
  journal: (summary: string, note: string) => void;
  persist: () => Promise<void>;
  notify: () => void;
  agendas?: () => boolean;
}

export type ProposeOutcome = { ok: true; added: MeanwhileProposal[]; refused: MeanwhileParse["refused"] } | { ok: false; reason: string };

export class AgendaProposalCoordinator {
  constructor(private readonly deps: AgendaProposalDeps) {}

  private get state(): AgendaProposalsState {
    return this.deps.getProposals() ?? createAgendaProposals();
  }

  async propose(debugResponse?: string): Promise<ProposeOutcome> {
    const story = this.deps.getStory();
    const state = this.deps.getState();
    if (!story?.life?.members.some((member) => member.agenda.length) || !state) return { ok: false, reason: "this story has no agendas" };
    const window = { from: Math.max(0, state.lastMessageId - 7), to: state.lastMessageId };
    const run = beginRun(this.deps.ownership, window);
    const on = this.deps.agendas?.() ?? true;
    const values = state.blackboard.values;
    const prompt = buildMeanwhilePrompt(story, values, this.deps.window(window.from, window.to), on);
    const reply = await askText(this.deps.model(), prompt, { role: "curator", pass: "curator", maxTokens: MEANWHILE_MAX_TOKENS, signal: run.signal, debugResponse });
    if (!run.stillOwns()) return { ok: false, reason: `the chat moved on (${run.lapsed()})` };
    const parsed = parseMeanwhile(reply, story, (memberId, agendaId) => !meanwhileTarget(story, values, memberId, agendaId, on));
    const added = parsed.proposals.map((proposal): MeanwhileProposal => ({
      ...proposal, ...meanwhileTarget(story, values, proposal.memberId, proposal.agendaId, on),
      id: fnv1a(`${state.boundary}:${proposal.memberId}:${proposal.agendaId}:${proposal.text}`), public: false,
      reason: "proposed by the meanwhile curator", sourceWindow: window, boundary: state.boundary, status: "proposed",
    }));
    const known = new Set(this.state.proposals.map((proposal) => proposal.id));
    const fresh = added.filter((proposal) => !known.has(proposal.id) && !repeatsHeldLine(this.state, proposal));
    this.deps.setProposals({ ...this.state, proposals: [...this.state.proposals, ...fresh].slice(-PROPOSAL_RING_CAP) });
    if (parsed.refused.length) this.deps.journal(`${parsed.refused.length} meanwhile line(s) refused`, parsed.refused.map((entry) => `${entry.reason}: ${entry.line}`).join("\n"));
    await this.deps.persist();
    if (run.stillOwns()) this.deps.notify();
    return { ok: true, added: fresh, refused: parsed.refused };
  }

  async decide(id: string, status: "accepted" | "rejected", reason = ""): Promise<boolean> {
    const run = beginRun(this.deps.ownership);
    const proposal = this.state.proposals.find((entry) => entry.id === id && entry.status === "proposed");
    const next = decideProposal(this.state, id, status, reason);
    if (!proposal || !next) return false;
    this.deps.setProposals(next);
    if (status === "rejected") this.deps.journal(`Meanwhile event rejected for ${proposal.memberId}`, reason || proposal.text);
    await this.deps.persist();
    if (run.stillOwns()) this.deps.notify();
    return true;
  }
}
