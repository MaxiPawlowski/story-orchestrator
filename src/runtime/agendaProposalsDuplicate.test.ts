import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow, type EngineState } from "@engine/index";
import type { ModelCall } from "@extraction/modelRoute";
import { landedMeanwhile, repeatsHeldLine, type AgendaProposalsState, type MeanwhileProposal } from "./agendaProposals";
import { AgendaProposalCoordinator } from "./coordinators/agendaProposalCoordinator";
import { mintToken, tokenMatches, type RunContext } from "./runToken";

const STORY = parseStoryOrThrow(JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/character-life.story.json"), "utf8")));

const harness = () => {
  const context: RunContext = { chatId: "c9", storyId: "character-life-lab", storyHash: "h9", sessionEpoch: 1, windowRevision: 0 };
  const state = { boundary: 4, lastMessageId: 9, blackboard: { values: {}, versions: {}, latched: {} } } as unknown as EngineState;
  let proposals: AgendaProposalsState | undefined;
  let reply = "";
  const model = (async () => ({ text: reply, finish: "stop" })) as unknown as ModelCall;
  const coordinator = new AgendaProposalCoordinator({
    getStory: () => STORY, getState: () => state, getProposals: () => proposals, setProposals: (next) => { proposals = next; },
    window: () => [{ speaker: "Arin", text: "The harbour is quiet tonight." }], model: () => model,
    ownership: { mint: (window) => mintToken(context, window ?? null), check: (token) => tokenMatches(context, token) },
    journal: () => {}, persist: async () => {}, notify: () => {},
  });
  const ask = async (line: string, boundary: number) => {
    reply = `MEANWHILE: arin | debt | ${line}`;
    (state as { boundary: number }).boundary = boundary;
    return coordinator.propose();
  };
  const apply = () => { proposals = { ...proposals!, proposals: proposals!.proposals.map((entry) => ({ ...entry, status: "applied" as const, appliedAt: { boundary: 1, messageId: 1 } })) }; };
  return { ask, apply, proposals: () => proposals!.proposals };
};

const held = (text: string, status: MeanwhileProposal["status"] = "applied"): MeanwhileProposal => ({
  id: text, memberId: "arin", agendaId: "debt", text, public: false, reason: "r", sourceWindow: { from: 1, to: 2 }, boundary: 1, status,
  ...(status === "applied" ? { appliedAt: { boundary: 2, messageId: 3 } } : {}),
});

describe("playtest 75 A: a meanwhile line already held for that agenda is not proposed again", () => {
  it("the same line at a later boundary is not stored a second time", async () => {
    const run = harness();
    await run.ask("Arin counted the coins twice.", 4);
    run.apply();
    const again = await run.ask("Arin counted the coins twice.", 12);
    expect(again).toMatchObject({ ok: true, added: [] });
    expect(run.proposals().map((entry) => entry.text)).toEqual(["Arin counted the coins twice."]);
  });

  it("a cut-off copy of a held line is not stored, a new line is", async () => {
    const run = harness();
    await run.ask("Arin sent word to every harbour master.", 4);
    run.apply();
    await run.ask("Arin sent word to every", 12);
    await run.ask("Arin hid the ledger under the floor.", 20);
    expect(run.proposals().map((entry) => entry.text)).toEqual(["Arin sent word to every harbour master.", "Arin hid the ledger under the floor."]);
  });

  it("a rejected line does not block the same line later", () => {
    const state: AgendaProposalsState = { proposals: [held("Arin counted the coins twice.", "rejected")], passes: [] };
    expect(repeatsHeldLine(state, { memberId: "arin", agendaId: "debt", text: "Arin counted the coins twice." })).toBe(false);
  });

  it("lines already stored twice reach the holder's block once, in their first order, the fullest copy kept", () => {
    const state: AgendaProposalsState = { proposals: [
      held("He drilled until dark."), held("He drilled until dark."), held("He sent his crows"), held("He sent his crows to every roof."), held("He kept the gate."),
    ], passes: [] };
    expect(landedMeanwhile(state, "arin")).toEqual(["He drilled until dark.", "He sent his crows to every roof.", "He kept the gate."]);
  });
});
