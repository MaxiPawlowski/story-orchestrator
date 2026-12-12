import type { NormalizedStory } from "@engine/index";
import { NO_EARNED_SWITCHES, releasePlan, worldInfoPlan, type EarnedSwitches } from "./worldInfoGates";
import { bookKey, entryComment } from "./worldInfoMatch";

// `worldInfo.gatingMode: "scan"`, the default. The file path writes checkpoint world info into shared
// lorebook files; this computes the same end state as a per-scan VIEW instead: every gated entry of every library story is off unless
// the story this chat plays, replayed along its path, switches it on.
export interface ScanGateBook {
  lorebook: string;
  entries: Map<string, boolean>;
  approach?: Set<string>;
}

export type ScanGate = Map<string, ScanGateBook>;

const setEntry = (gate: ScanGate, lorebook: string, comment: string, on: boolean) => {
  const key = bookKey(lorebook);
  if (!key) return;
  const book = gate.get(key) ?? { lorebook, entries: new Map<string, boolean>() };
  book.entries.set(comment, on);
  gate.set(key, book);
};

// = worldInfoPlan(loaded, path) ∪ releasePlan(library, keep = loaded): what the file path leaves
// behind when it applies the loaded story's path and releases everyone else's gated entries. A null
// `loaded` is "no story": every library gated entry off.
export function scanGatePlan(library: unknown[], loaded: NormalizedStory | null, path: string[], switches: EarnedSwitches = NO_EARNED_SWITCHES): ScanGate {
  const gate: ScanGate = new Map();
  for (const plan of releasePlan(library, loaded)) for (const comment of plan.disable) setEntry(gate, plan.lorebook, comment, false);
  if (loaded) {
    const approach = switches.approach ?? [];
    const without = approach.length ? onEntries(worldInfoPlan(loaded, path, switches.consequences, switches.earned)) : null;
    for (const plan of worldInfoPlan(loaded, path, switches.consequences, [...switches.earned, ...approach])) {
      for (const comment of plan.disable) setEntry(gate, plan.lorebook, comment, false);
      for (const comment of plan.enable) setEntry(gate, plan.lorebook, comment, true);
      if (without) plan.enable.filter((comment) => !without.has(`${bookKey(plan.lorebook)}\u0000${comment}`)).forEach((comment) => markApproach(gate, plan.lorebook, comment));
    }
  }
  return gate;
}

const onEntries = (plans: ReturnType<typeof worldInfoPlan>): Set<string> =>
  new Set(plans.flatMap((plan) => plan.enable.map((comment) => `${bookKey(plan.lorebook)}\u0000${comment}`)));

const markApproach = (gate: ScanGate, lorebook: string, comment: string) => {
  const book = gate.get(bookKey(lorebook));
  if (book) book.approach = new Set([...(book.approach ?? []), comment]);
};

const hasCharacterFilter = (entry: ScanEntry): boolean => {
  const filter = entry.characterFilter as { names?: unknown; tags?: unknown } | undefined;
  return Boolean(filter) && ((Array.isArray(filter?.names) && filter.names.length > 0) || (Array.isArray(filter?.tags) && filter.tags.length > 0));
};

export interface ScanEntry {
  world: string;
  uid: number;
  comment?: unknown;
  disable?: unknown;
  [key: string]: unknown;
}

export interface ScanGateStats {
  off: number;
  on: number;
  keptForeign: number;
  missingKey: number;
  unmatched: number;
}

export const emptyScanGateStats = (): ScanGateStats => ({ off: 0, on: 0, keptForeign: 0, missingKey: 0, unmatched: 0 });

export interface ScanGateRow {
  lorebook: string;
  comment: string;
  uid: number;
  /** What the chat's path wants: on, or off (resting). */
  on: boolean;
  /** The copy as the scan loaded it: the file's state, unless a listener before us changed it. Null = no key. */
  fileDisabled: boolean | null;
  /** What this scan used. */
  effectiveDisabled: boolean | null;
}

const disableOf = (entry: ScanEntry): boolean | null => (Object.prototype.hasOwnProperty.call(entry, "disable") ? entry.disable === true : null);

// Off -> `disable = true`, but never by adding a key the copy lacks (the timed-effects hash).
// On -> `disable = false` only when the copy still holds the file's resting value (normalised: off);
// a disable some other listener set on an entry that rests ON is left alone (compare-and-set).
function gateEntry(entry: ScanEntry, on: boolean, restsOff: boolean, stats: ScanGateStats) {
  if (!on) {
    if (disableOf(entry) === null) stats.missingKey += 1;
    else if (entry.disable !== true) {
      entry.disable = true;
      stats.off += 1;
    }
    return;
  }
  if (entry.disable !== true) return;
  if (restsOff) {
    entry.disable = false;
    stats.on += 1;
  } else {
    stats.keptForeign += 1;
  }
}

// Applied to the ENTRIES_LOADED copies, so every write here is scan-local. The book is
// indexed once per scan, and each gated comment takes its FIRST entry, as the file path does.
export function applyScanGate(arrays: ScanEntry[][], gate: ScanGate, restsOff: (lorebook: string, comment: string) => boolean, rows?: ScanGateRow[]): ScanGateStats {
  const stats = emptyScanGateStats();
  const byBook = new Map<string, ScanEntry[]>();
  for (const array of arrays) {
    for (const entry of array) {
      if (typeof entry?.world !== "string") continue;
      const key = entry.world.trim().toLowerCase();
      if (!gate.has(key)) continue;
      const list = byBook.get(key);
      if (list) list.push(entry);
      else byBook.set(key, [entry]);
    }
  }
  for (const [key, book] of gate) {
    const entries = byBook.get(key) ?? [];
    for (const [comment, on] of book.entries) {
      const entry = entries.find((candidate) => entryComment(candidate) === comment);
      if (!entry) {
        stats.unmatched += 1;
        continue;
      }
      const fileDisabled = disableOf(entry);
      const wanted = on && !(book.approach?.has(comment) && hasCharacterFilter(entry));
      gateEntry(entry, wanted, restsOff(book.lorebook, comment), stats);
      rows?.push({ lorebook: book.lorebook, comment, uid: entry.uid, on: wanted, fileDisabled, effectiveDisabled: disableOf(entry) });
    }
  }
  return stats;
}

export interface NormalizedLedger {
  [lorebook: string]: string[];
}

export const restsOffIn = (ledger: NormalizedLedger) => {
  const index = new Map(Object.entries(ledger).map(([lorebook, comments]) => [bookKey(lorebook), new Set(comments)]));
  return (lorebook: string, comment: string): boolean => index.get(bookKey(lorebook))?.has(comment) ?? false;
};
