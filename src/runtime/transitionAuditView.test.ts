import { parseStoryOrThrow, StoryEngine } from "@engine/index";
import type { SharedReadAudit } from "@extraction/index";
import { buildSessionJournal } from "./journal";
import { consoleAuthorSlice } from "./authorConsole";
import { transitionAuditView } from "./transitionAuditView";

const story = parseStoryOrThrow({
  id: "audit-view", title: "Audit view", description: "fixture",
  qualities: [
    { key: "oath", type: "bool", source: "extractor", latching: true, rubric: "Oath sworn?", display: { label: "Oath sworn" } },
    { key: "banner", type: "string", source: "extractor", rubric: "Banner" },
  ],
  checkpoints: [
    { id: "hall", name: "The Hall", objective: "x", type: "anchor", start: true },
    { id: "road", name: "The Road", objective: "x", type: "anchor" },
  ],
  transitions: [{ from: "hall", to: "road", priority: 1, gate: { all: [{ q: "oath", op: "==", v: true }, { q: "banner", op: "!=", v: "" }] } }],
  roster: [],
});

const read: SharedReadAudit = {
  id: "r1", createdAt: "2026-11-29T10:00:00.000Z", priority: 1, reason: "cadence", contractHash: "h", scope: ["oath", "banner"], window: { from: 0, to: 1 },
  prompt: "", rawResponse: "", rejected: [],
  acceptedDeltas: [{ delta: { q: "oath", v: true }, evidence: "We swear it here.", messageId: 1 }, { delta: { q: "banner", v: "Red Hand" }, evidence: "x".repeat(300), messageId: 1 }],
};

const played = () => {
  const engine = new StoryEngine({ now: () => Date.parse("2026-11-29T10:00:01.000Z") });
  engine.loadStory(story);
  engine.enqueue({ source: "extractor", origin: "r1", blackboardVersionSum: 0, turnRange: { from: 0, to: 1 },
    deltas: [{ q: "oath", v: true, source: "extractor", evidenceAt: 1, evidenceFromPlayer: true }, { q: "banner", v: "Red Hand", source: "extractor", evidenceAt: 1 }] });
  engine.commitBoundary({ lastMessageId: 2, chatLength: 3 });
  engine.commitBoundary({ lastMessageId: 3, chatLength: 4 });
  return engine;
};

describe("v3.0 73 W-D: transition audit surfaces", () => {
  it("the view names checkpoints, quotes each read leaf's evidence (clipped) and counts the early-fire rate", () => {
    const view = transitionAuditView(story, played().stateLog, [read]);
    expect(view?.rate).toEqual({ fired: 1, early: 1, reasons: { "early-in-checkpoint": 1, "single-read": 1, "no-player-evidence": 0, "roll-decided": 0 } });
    expect(view?.rows).toHaveLength(1);
    const [row] = view?.rows ?? [];
    expect(row).toMatchObject({ boundary: 1, messageId: 2, from: "The Hall", to: "The Road", early: ["early-in-checkpoint", "single-read"] });
    expect(row.leaves[0]).toMatchObject({ q: "oath", label: "Oath sworn", quote: "We swear it here.", player: true });
    expect(row.leaves[1].quote).toHaveLength(240);
    expect(transitionAuditView(story, played().stateLog, [])?.rows[0].leaves[0].quote).toBeUndefined();
  });

  it("nothing fired, no view", () => {
    const engine = new StoryEngine({ now: () => 0 });
    engine.loadStory(story);
    engine.commitBoundary({ lastMessageId: 1, chatLength: 2 });
    expect(transitionAuditView(story, engine.stateLog, [read])).toBeNull();
  });

  it("the journal carries one transition-audit row after the transition", () => {
    const journal = buildSessionJournal({ records: [], boundaryLog: played().stateLog, audits: [], reconciliationEvents: [], payloadCaptures: [], talkDecisions: [] });
    const kinds = journal.map((event) => event.kind);
    expect(kinds.filter((kind) => kind === "transition-audit")).toHaveLength(1);
    expect(kinds.indexOf("transition-audit")).toBe(kinds.indexOf("transition") + 1);
    const row = journal.find((event) => event.kind === "transition-audit");
    expect(row?.summary).toBe("why hall → road: oath=true (read r1 msgs 0-1 @1); banner=Red Hand (read r1 msgs 0-1 @1); early: early-in-checkpoint, single-read");
    expect(row?.detail).toMatchObject({ boundary: 1, from: "hall", to: "road", early: ["early-in-checkpoint", "single-read"] });
  });

  it("the author console carries the view only in Author view", () => {
    const engine = played();
    const sources = { boundaryLog: engine.stateLog, extras: { ui: { authorView: true }, extraction: { audits: [read] } as never } };
    expect(consoleAuthorSlice(story, engine.serialize(), sources)?.transitions?.rate.early).toBe(1);
    expect(consoleAuthorSlice(story, engine.serialize(), { ...sources, extras: { ...sources.extras, ui: { authorView: false } } })).toBeNull();
  });
});
