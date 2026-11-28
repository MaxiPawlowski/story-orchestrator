import type { Story } from "@engine/index";
import { runDiagnostics } from "./diagnostics";

const base = (patch: Partial<Story> = {}): Story => ({
  title: "Lore rows", description: "Studio rows for 64 F1 and F3.",
  qualities: [{ key: "storm", type: "bool", source: "extractor", rubric: "Whether it storms." }],
  checkpoints: [
    { id: "start", name: "Start", objective: "Arrive.", type: "intermediate", start: true, effects: { world_info: { enable: [{ lorebook: "Book", comments: ["Path"], lasting: true }] } } },
    { id: "end", name: "End", objective: "Leave.", type: "anchor" },
  ],
  transitions: [{ from: "start", to: "end", priority: 0, gate: { q: "storm", op: "==", v: true } }],
  roster: [],
  ...patch,
});

const codes = (story: Story) => runDiagnostics(story).map((row) => row.code).filter((code) => code === "lore-while-shared-entry" || code === "place-lore-over-cap");

const row = (comment: string) => ({ id: "storm", when: { q: "storm", op: "==" as const, v: true }, world_info: { enable: [{ lorebook: "book", comments: [comment] }], disable: [] } });

describe("v3.0 64 F1/F3 Studio rows", () => {
  test("lore-while-shared-entry fires when a row switches an entry the path also switches, matched case-insensitively", () => {
    expect(codes(base({ lore_while: [row("path")] }))).toEqual(["lore-while-shared-entry"]);
    expect(codes(base({ lore_while: [row("Storm")] }))).toEqual([]);
  });

  test("place-lore-over-cap fires on more than three bindings without when, never on timed ones", () => {
    const night = { q: "is_night", op: "==" as const, v: true };
    const list = (timed: number, plain: number) => [
      ...Array.from({ length: plain }, (_, at) => ({ book: "Book", entry: `Plain ${String(at)}` })),
      ...Array.from({ length: timed }, (_, at) => ({ book: "Book", entry: `Night ${String(at)}`, when: night })),
    ];
    expect(codes(base({ requirements: { lorebooks: ["Book"], place_lore: { market: list(0, 4) } } }))).toEqual(["place-lore-over-cap"]);
    expect(codes(base({ requirements: { lorebooks: ["Book"], place_lore: { market: list(5, 3) } } }))).toEqual([]);
    expect(codes(base({ requirements: { lorebooks: ["Book"], place_lore: { market: { book: "Book", entry: "Market" } } } }))).toEqual([]);
  });
});
