import { fakeHosts } from "../../test/support/fakeHosts";
import { sendModel } from "../../test/support/modelCall";
import { testOwnership } from "../../test/findings/testOwnership";
import { heldSecrets, keptFrom, withoutSecretLines, type EpistemicEntry } from "@memory/index";
import { ExtractionCoordinator } from "./coordinators/extractionCoordinator";

const HIDING = { id: "h-kel", subject: "Kel", tag: "hiding", hiddenFrom: "Bram", content: "that he carries a silver key to the old vault", messageId: 1, createdAt: 1 } as unknown as EpistemicEntry;
const SECRETS = heldSecrets([HIDING], ["Narrator", "Aria", "Bram"]);
const resting = (text: string) => withoutSecretLines(text, SECRETS, null);

const PREVIOUS = { id: "st-1", tier: "short_term", pinned: false,
  text: "Kel and Aria reached Silver Hall. Kel showed Aria the Silver Key Vault. Tobin rode the Old Vault Road." };
const SECRET_ROW = { tier: "facts", text: "Orrin guards the silver key to the old vault.", entities: ["Orrin"] };

const reply = { calls: 0, prompts: [] as string[], queue: [] as string[] };
const CHAT = Array.from({ length: 14 }, (_, index) => ({ name: index % 2 ? "Aria" : "Kel", mes: `line ${index}`, is_user: index % 2 === 0 }));

const stapi = {
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,
  getContext: () => ({ chat: CHAT, chatId: "chat-a", extensionSettings: {}, chatMetadata: {} }),
  getActiveGroup: () => null,
  getCharacterNameById: () => null,
  countTokens: async () => 4,
  sendConnectionProfileRequest: async (_profile: string, prompt: string) => {
    reply.calls += 1;
    reply.prompts.push(prompt);
    return { ok: true, text: reply.queue.shift() ?? "Kel and Aria rested.", finish: "stop" };
  },
};

function harness() {
  const written: string[] = [];
  const journal: Array<[string, string]> = [];
  const coordinator = new ExtractionCoordinator({ hosts: fakeHosts(stapi), ownership: testOwnership(),
    getStory: () => ({ title: "S", qualityByKey: {}, checkpointById: {}, roster: [] }),
    getState: () => ({ activeCheckpointId: "cp1", boundary: 3 }),
    getExtraction: () => ({ audits: [], reconciliationEvents: [], judgedReads: [] }),
    model: sendModel(stapi.sendConnectionProfileRequest as never, "p1"),
    memory: {
      enabled: true,
      shortTermSummaryEnd: -1,
      getEntities: () => ["Kel", "Aria", "Bram", "Tobin"],
      chapters: { host: { memory: () => ({ settings: { summaryGuard: true }, entries: [SECRET_ROW], ledger: [], arcs: [] }) } },
      shortTermEntry: () => PREVIOUS,
      replaceShortTerm: async (entry: { text: string }) => { written.push(entry.text); },
      updateInjection: () => {},
      injector: { restingLines: resting },
    },
    getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => {}, commitBoundary: async () => {},
    fireSceneBreakReplies: async () => {}, emitSceneBreak: () => {}, emitArcsResolved: () => {}, setStatus: () => {},
    journal: (summary: string, note: string) => { journal.push([summary, note]); },
    persist: async () => {}, notify: () => {},
  } as never);
  return { coordinator, written, journal };
}

const addedLines = (base: string, retry: string): string[] => {
  const kept = new Set(base.split("\n"));
  return retry.split("\n").filter((line) => !kept.has(line));
};

beforeEach(() => { reply.calls = 0; reply.prompts = []; reply.queue = []; });

describe("v3.0 64 D3 review: the dropped-name report carries no held secret beyond what the guard already sends", () => {
  it("planted control: the previous summary restates the held secret, so the resting view withholds that sentence", () => {
    expect(keptFrom(PREVIOUS.text, SECRETS, null)).toBe(true);
    expect(keptFrom("Silver Key Vault", SECRETS, ["bram"])).toBe(true);
    expect(keptFrom("Tobin, Silver Hall, Old Vault Road", SECRETS, null)).toBe(true);
  });

  it("the retry adds one line; every name in it is the previous summary's own words, and the line restates no secret for the resting view or the kept-out member", async () => {
    const run = harness();
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    const added = addedLines(reply.prompts[0], reply.prompts[1]);
    expect(added).toHaveLength(1);
    const names = added[0].replace(/^.*Keep each of them: /, "").replace(/\.$/, "").split(", ");
    expect(names).toEqual(["Silver Hall", "Tobin"]);
    names.forEach((name) => expect(PREVIOUS.text).toContain(name));
    expect(added[0]).not.toMatch(/Silver Key Vault|Old Vault Road|Orrin|vault/i);
    expect(keptFrom(added[0], SECRETS, null)).toBe(false);
    expect(keptFrom(added[0], SECRETS, ["bram"])).toBe(false);
  });

  it("the refusal journal and the store carry no reported name", async () => {
    const run = harness();
    for (let attempt = 0; attempt < 3; attempt += 1) await run.coordinator.runShortTermCompaction();
    expect(run.written).toEqual([]);
    expect(run.journal).toHaveLength(1);
    expect(run.journal[0][1]).not.toMatch(/Tobin|Silver|Vault|Orrin/);
  });

  it("an accepted retry stores the model's text only; code appends no name to the shared tier", async () => {
    reply.queue = ["Kel and Aria rested.", `${PREVIOUS.text} They rested.`];
    const run = harness();
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(2);
    expect(run.written).toEqual([`${PREVIOUS.text} They rested.`]);
  });

  it("no name survives the filter: no retry is sent, the refusal is journalled", async () => {
    const run = harness();
    const quiet = { ...PREVIOUS, text: "Kel showed Aria the Silver Key Vault." };
    (run.coordinator as unknown as { deps: { memory: { shortTermEntry: () => typeof quiet } } }).deps.memory.shortTermEntry = () => quiet;
    await run.coordinator.runShortTermCompaction();
    expect(reply.calls).toBe(1);
    expect(run.journal).toHaveLength(1);
  });
});
