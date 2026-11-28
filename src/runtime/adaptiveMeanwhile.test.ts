import { agendaLeftKey, agendaMethodKey, agendaStepKey, methodStepKey, parseStoryOrThrow, type PrimitiveValue } from "@engine/index";
import { buildMeanwhilePrompt, meanwhileTarget, parseMeanwhile } from "./meanwhilePrompt";
import { STALE_PROPOSAL, hasOpenAgenda, landAcceptedProposals, proposalStale, sanitizeAgendaProposals, type AgendaProposalsState, type MeanwhileProposal } from "./agendaProposals";

const is = (key: string) => ({ q: key, op: "==", v: true });

const STORY = parseStoryOrThrow({
  title: "Meanwhile lab", description: "Ways for the proposer.",
  roster: [
    { id: "arin", name: "Arin", agenda: [{
      id: "debt", goal: "Repay the smuggler", pace: "per_n_boundaries", every: 1,
      methods: [
        { id: "sell", steps: [{ text: "sold the ring" }, { text: "sold the boat" }], abandon_when: is("ring_stolen") },
        { id: "borrow", when: is("bank_open"), steps: [{ text: "asked for a loan" }] },
      ],
      ends: [{ id: "paid", when: is("paid") }],
    }] },
    { id: "bryn", name: "Bryn", agenda: [{ id: "shop", goal: "Keep the shop open", pace: "per_n_boundaries", every: 1, steps: [{ text: "opened late" }] }] },
  ],
  qualities: ["ring_stolen", "bank_open", "paid"].map((key) => ({ key, type: "bool", source: "extractor", rubric: key })),
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
});

const SELLING: Record<string, PrimitiveValue> = { [agendaMethodKey("arin", "debt")]: "sell", [methodStepKey("arin", "debt", "sell")]: 1 };
const BORROWING: Record<string, PrimitiveValue> = { ...SELLING, [agendaLeftKey("arin", "debt", "sell")]: 3, [agendaMethodKey("arin", "debt")]: "borrow", bank_open: true };

const proposal = (patch: Partial<MeanwhileProposal> = {}): MeanwhileProposal => ({
  id: "p1", memberId: "arin", agendaId: "debt", methodId: "sell", step: 1, text: "Arin haggled over the boat.", public: false, reason: "test",
  sourceWindow: { from: 0, to: 4 }, boundary: 2, status: "accepted", ...patch,
});

describe("v3.0 50 (65 G9, A9): the meanwhile proposer follows the way in use", () => {
  it("prompt golden: the way in use, the condition it holds under, the done steps and its next step", () => {
    const prompt = buildMeanwhilePrompt(STORY, BORROWING, [{ speaker: "Arin", text: "The bank opens at dawn." }]);
    expect(prompt.split("\n").slice(3, 10)).toEqual([
      "- arin | debt | goal: Repay the smuggler",
      "  the way it takes now: borrow",
      "  this way holds while: bank_open == true",
      "  done so far: sold the ring",
      "  the author's next step: asked for a loan",
      "- bryn | shop | goal: Keep the shop open",
      "  the author's next step: opened late",
    ]);
  });

  it("leaves out a plan that ended, has no way open or is paused", () => {
    expect(buildMeanwhilePrompt(STORY, { ...SELLING, [`agenda_arin_debt_end`]: "paid" }, [])).not.toContain("arin | debt");
    expect(buildMeanwhilePrompt(STORY, { [agendaMethodKey("arin", "debt")]: "none" }, [])).not.toContain("arin | debt");
    expect(buildMeanwhilePrompt(STORY, SELLING, [], false)).not.toContain("arin | debt");
    expect(buildMeanwhilePrompt(STORY, SELLING, [], false)).toContain("bryn | shop");
  });

  it("refuses a line for a closed plan, and records the way and step a proposal was written for", () => {
    const closed = (memberId: string, agendaId: string) => !meanwhileTarget(STORY, { ...SELLING, agenda_arin_debt_end: "paid" }, memberId, agendaId);
    expect(parseMeanwhile("MEANWHILE: arin | debt | Arin counted coins.", STORY, closed).refused[0].reason).toBe("that plan has ended or has no way open");
    expect(meanwhileTarget(STORY, SELLING, "arin", "debt")).toEqual({ methodId: "sell", step: 1 });
    expect(meanwhileTarget(STORY, { [agendaStepKey("bryn", "shop")]: 0 }, "bryn", "shop")).toEqual({ step: 0 });
  });

  it("drops at landing a proposal for a way given up, an ended or a paused plan; lands the rest (A9)", () => {
    const state: AgendaProposalsState = { proposals: [proposal(), proposal({ id: "p2", memberId: "bryn", agendaId: "shop", methodId: undefined, text: "Bryn swept." })], passes: [] };
    const at = { boundary: 4, messageId: 8 };
    const landed = landAcceptedProposals(state, at, (entry) => proposalStale(STORY, BORROWING, entry));
    expect(landed.proposals.map((entry) => [entry.id, entry.status])).toEqual([["p1", "rejected"], ["p2", "applied"]]);
    expect(landed.proposals[0].decision).toBe(STALE_PROPOSAL);
    expect(proposalStale(STORY, SELLING, proposal())).toBe(false);
    expect(proposalStale(STORY, SELLING, proposal(), false)).toBe(true);
    expect(proposalStale(STORY, { ...SELLING, agenda_arin_debt_end: "paid" }, proposal())).toBe(true);
  });

  it("keeps the way and step through a save, and an old proposal without them still reads", () => {
    const saved = sanitizeAgendaProposals(JSON.parse(JSON.stringify({ proposals: [proposal(), { ...proposal({ id: "p3" }), methodId: undefined, step: undefined }], passes: [] })));
    expect(saved?.proposals[0]).toMatchObject({ methodId: "sell", step: 1 });
    expect(saved?.proposals[1].methodId).toBeUndefined();
  });

  it("an open agenda for the due check is one that can move", () => {
    expect(hasOpenAgenda(STORY, SELLING)).toBe(true);
    expect(hasOpenAgenda(STORY, { ...SELLING, [agendaStepKey("bryn", "shop")]: 1, agenda_arin_debt_end: "paid" })).toBe(false);
    expect(hasOpenAgenda(STORY, { ...SELLING, [agendaStepKey("bryn", "shop")]: 1 }, false)).toBe(false);
  });
});
