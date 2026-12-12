import { parseStoryOrThrow } from "@engine/index";
import { LoreBudgetLedger } from "./loreBudget";
import { startLoreBudget } from "./loreBudgetHost";
import { createLoreForced, type ForcedRef } from "./loreForced";

jest.mock("@services/STAPI", () => ({ observeWorldInfoScanDone: () => () => undefined, readWorldInfoBudgetCap: () => 0 }));

type Handler = (args: unknown) => void;

const entry = (world: string, uid: number) => ({ world, uid, comment: `${world} ${uid}`, content: "x".repeat(400) });

const fakeWorldInfo = () => {
  const external = new Map<string, ForcedRef>();
  const scanDone: Handler[] = [];
  const entriesLoaded: Handler[] = [];
  return {
    external,
    force: (entries: ForcedRef[]) => entries.forEach((item) => external.set(`${item.world}.${item.uid}`, item)),
    observe: (handler: Handler) => { scanDone.push(handler); return () => undefined; },
    onEntriesLoaded: (handler: Handler) => entriesLoaded.push(handler),
    scan: (matched: ReturnType<typeof entry>[]) => {
      entriesLoaded.forEach((handler) => handler({ globalLore: matched, characterLore: [], chatLore: [], personaLore: [] }));
      const activated = [...matched, ...[...external.values()].map((item) => entry(item.world, item.uid))];
      const args = {
        state: { current: 1, next: 0, loopCount: 1 },
        new: { all: activated, successful: activated },
        activated: { entries: new Map(activated.map((item) => [`${item.world}.${item.uid}`, item])), text: "" },
        sortedEntries: activated,
        budget: { current: 100, overflowed: true },
      };
      scanDone.forEach((handler) => handler(args));
      external.clear();
      return activated.map((item) => `${item.world}.${item.uid}`);
    },
  };
};

const story = parseStoryOrThrow({
  id: "harbour", title: "Harbour", description: "",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }],
  transitions: [], roster: [], requirements: { lorebooks: ["Harbour Lore"] },
});

describe("v3.0 47 D6: a peer's dry-run World Info scan and our forced entries", () => {
  const pick = { world: "Harbour Lore", uid: 3, comment: "The quay" };

  it("a peer's dry generation start and its dry scan leave our forced record whole, and the budget ledger ignores that scan", () => {
    const host = fakeWorldInfo();
    const forced = createLoreForced();
    const ledger = new LoreBudgetLedger();
    let loud = false;
    const notes = jest.spyOn(ledger, "note");
    startLoreBudget({
      enabled: () => true, chatId: () => "c1", ownedChat: () => "c1", story: () => story, loud: () => loud, forced: forced.all, notify: () => undefined,
      observe: host.observe, cap: () => 0, ledger,
    });
    forced.started(false);
    forced.selected([pick]);
    forced.started(true);
    host.scan([entry("Atlas", 1)]);
    expect(notes).not.toHaveBeenCalled();
    expect(forced.all()).toEqual([pick]);
    loud = true;
    host.force(forced.all());
    expect(host.scan([entry("Atlas", 1)])).toContain("Harbour Lore.3");
    expect(notes).toHaveBeenCalledTimes(1);
    expect([...(notes.mock.calls[0][3] as Set<string>)]).toEqual(["Harbour Lore.3"]);
  });

  it("our interceptor force after a peer's dry scan lands in the real scan", () => {
    const host = fakeWorldInfo();
    host.scan([]);
    host.force([pick]);
    expect(host.scan([])).toEqual(["Harbour Lore.3"]);
  });

  it("control: ST clears every forced entry at the end of any scan, dry included (world-info.js:5275), so only the ordering above keeps them", () => {
    const host = fakeWorldInfo();
    host.force([pick]);
    host.scan([]);
    expect(host.external.size).toBe(0);
    expect(host.scan([])).toEqual([]);
  });

  it("pins ride with the picks, and only a loud start clears them", () => {
    const forced = createLoreForced();
    forced.selected([pick]);
    forced.pinned([{ world: "Harbour Lore", uid: 9 }]);
    forced.started(true);
    expect(forced.all()).toEqual([pick, { world: "Harbour Lore", uid: 9 }]);
    forced.started(undefined);
    expect(forced.all()).toEqual([]);
    expect(forced.picks()).toEqual([]);
  });
});
