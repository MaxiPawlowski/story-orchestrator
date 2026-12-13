import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { inflateSync } from "zlib";
import {
  buildNameIndex, heldUnsourced, knownNameCheck, loreConflictCandidates, promoteNamed, provisionalNames, stampUnsourced, standsEstablished, unknownNames,
  type MemoryEntry, type PlayerLine,
} from "@memory/index";
import type { RosterMember } from "@engine/index";
import { stampTruth, truthWindow } from "./truthAuthority";

const chatPath = process.env.SO_TRUTH_CHAT ?? "";
const dataRoot = process.env.SO_TRUTH_DATA ?? "";
const out = process.env.SO_TRUTH_OUT ?? "";

interface Row { name?: string; is_user?: boolean; is_system?: boolean; mes?: string }

const stringsOf = (value: unknown, acc: string[] = []): string[] => {
  if (typeof value === "string") acc.push(value);
  else if (Array.isArray(value)) value.forEach((item) => stringsOf(item, acc));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => stringsOf(item, acc));
  return acc;
};

const pngCard = (path: string): Record<string, unknown> | null => {
  const bytes = readFileSync(path);
  for (let at = 8; at + 8 < bytes.length;) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (type === "tEXt" || type === "zTXt") {
      const zero = body.indexOf(0);
      const keyword = body.toString("latin1", 0, zero);
      if (keyword === "chara") {
        const text = type === "tEXt" ? body.toString("latin1", zero + 1) : inflateSync(body.subarray(zero + 2)).toString("latin1");
        try { return JSON.parse(Buffer.from(text, "base64").toString("utf-8")); } catch { return null; }
      }
    }
    at += 12 + length;
  }
  return null;
};

const cardTexts = (roster: readonly RosterMember[]): string[] => {
  const dir = join(dataRoot, "characters");
  if (!existsSync(dir)) return [];
  const cast = new Set(roster.map((member) => (member.name ?? member.id).trim().toLowerCase()));
  return readdirSync(dir).filter((file) => file.endsWith(".png")).flatMap((file) => {
    const card = pngCard(join(dir, file));
    const data = (card?.data ?? card) as Record<string, unknown> | null;
    const name = typeof data?.name === "string" ? data.name.trim().toLowerCase() : "";
    return data && cast.has(name) ? ["name", "description", "personality", "scenario", "first_mes", "mes_example"].map((field) => data[field]).filter((text): text is string => typeof text === "string") : [];
  });
};

const loreEntries = (books: readonly string[]) => books.flatMap((book) => {
  const path = join(dataRoot, "worlds", `${book}.json`);
  if (!existsSync(path)) return [];
  const entries = Object.values((JSON.parse(readFileSync(path, "utf-8")) as { entries?: Record<string, Record<string, unknown>> }).entries ?? {});
  return entries.map((entry) => ({ book, uid: Number(entry.uid), comment: String(entry.comment ?? ""), keys: stringsOf(entry.key), content: String(entry.content ?? "") }));
});

describe("v3.0 88 A6 shape", () => {
  it("has no recorded chat configured unless SO_TRUTH_CHAT is set", () => {
    expect(typeof chatPath).toBe("string");
  });
});

(chatPath && dataRoot ? describe : describe.skip)("v3.0 88 A6 offline: A1-A3, A4a pre-filter and A5 over the recorded chat (private, counts only)", () => {
  it("counts provisional rows, promotions, filtered paths, lore candidates and director names", () => {
    const lines = readFileSync(chatPath, "utf-8").split("\n").filter(Boolean);
    const meta = JSON.parse(lines[0]).chat_metadata?.story_orchestrator;
    const run = meta.stories[meta.selectedStoryId];
    const raw = run.pinnedStory as { roster: RosterMember[]; requirements?: { lorebooks?: string[] }; checkpoints?: Array<{ name?: string; objective?: string }> };
    const rows = lines.slice(1).map((line) => JSON.parse(line) as Row);
    const entries = (run.extras.memory.entries ?? []) as MemoryEntry[];
    const overlay = (run.extras.stagecraft?.overlay ?? []) as Array<{ comment: string; content: string; keys?: string[] }>;
    const lore = loreEntries(raw.requirements?.lorebooks ?? []);
    const player = rows.find((row) => row.is_user)?.name ?? "";
    const authored = [...stringsOf(raw), ...cardTexts(raw.roster), player, ...lore.flatMap((entry) => [entry.comment, ...entry.keys, entry.content]),
      ...overlay.flatMap((row) => [row.comment, row.content, ...(row.keys ?? [])])];
    const sourceRows = (to: number) => rows.slice(0, to + 1).filter((row) => typeof row.mes === "string").map((row) => ({ text: row.mes!, user: row.is_user === true && row.is_system !== true }));
    const plain = entries.map((entry) => ({ ...entry, unsourced: undefined, promotedAt: undefined, provenance: { ...entry.provenance, origin: undefined } }) as MemoryEntry);
    const d3 = plain.map((entry) => stampUnsourced([entry], buildNameIndex(authored, sourceRows(entry.messageId ?? 0)))[0]);
    const a3 = plain.map((entry) => stampTruth([entry], truthWindow(rows, { from: entry.messageId ?? 0, to: entry.messageId ?? 0 }), raw.roster,
      buildNameIndex(authored, sourceRows(entry.messageId ?? 0)))[0]);
    const players: PlayerLine[] = rows.flatMap((row, messageId) => (row.is_user && !row.is_system && typeof row.mes === "string" ? [{ messageId, text: row.mes }] : []));
    const promoted = promoteNamed(a3, players, 0);
    const held = promoted.filter(heldUnsourced);
    const names = (list: readonly MemoryEntry[]) => [...new Set(list.flatMap((entry) => entry.unsourced ?? []))].sort();
    const origins = a3.reduce<Record<string, number>>((acc, entry) => ({ ...acc, [entry.provenance.origin ?? "unknown"]: (acc[entry.provenance.origin ?? "unknown"] ?? 0) + 1 }), {});
    const facts = held.filter((entry) => entry.tier === "facts");
    const claims = lore.map((entry) => ({ id: `lore:${entry.book}#${entry.uid}`, label: entry.comment, text: entry.content }));
    const loreCandidates = loreConflictCandidates(promoted, claims);
    const proposals = (run.extras.living?.proposals ?? []) as Array<{ status: string; draft?: { anchor: { name: string; objective: string }; newQualities?: Array<{ rubric: string }> } }>;
    const finalIndex = buildNameIndex(authored, sourceRows(rows.length - 1));
    const canon = JSON.stringify(run.extras.memory.canon ?? "");
    const settled = promoted.filter(standsEstablished).map((entry) => entry.text);
    const director = proposals.filter((proposal) => proposal.draft).map((proposal, index) => {
      const played = [...(raw.checkpoints ?? []).flatMap((checkpoint) => [checkpoint.name ?? "", checkpoint.objective ?? ""]),
        ...proposals.slice(0, index).flatMap((earlier) => [earlier.draft?.anchor.name ?? "", earlier.draft?.anchor.objective ?? ""])];
      const known = knownNameCheck(finalIndex, [canon, ...settled, ...played]);
      return { status: proposal.status, unknown: unknownNames([proposal.draft!.anchor.objective, ...(proposal.draft!.newQualities ?? []).map((quality) => quality.rubric)], known) };
    });
    const report = {
      rows: entries.length, origins,
      d3Stamped: d3.filter((entry) => entry.unsourced?.length).length, d3Names: names(d3).length,
      a3Stamped: a3.filter((entry) => entry.unsourced?.length).length, a3Names: names(a3).length,
      namesOnlyD3: names(d3).filter((name) => !names(a3).includes(name)).length,
      promotedRows: promoted.filter((entry) => entry.promotedAt?.length).length, provisionalAfterPromotion: held.length,
      provisionalNamesAfterPromotion: [...new Set(held.flatMap(provisionalNames))].length,
      provisionalByTier: held.reduce<Record<string, number>>((acc, entry) => ({ ...acc, [entry.tier]: (acc[entry.tier] ?? 0) + 1 }), {}),
      wardenFactsRemoved: facts.length, loreEntries: lore.length, loreCandidatePairs: loreCandidates.length,
      loreCandidateFacts: new Set(loreCandidates.map((candidate) => candidate.entry.id)).size,
      directorDrafts: director.length, directorDraftsNamingUnknown: director.filter((draft) => draft.unknown.length).length,
    };
    if (out) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, `${JSON.stringify({ at: new Date().toISOString(), report, private: { d3Names: names(d3), a3Names: names(a3),
        provisional: [...new Set(held.flatMap(provisionalNames))].sort(), director: director.map((draft) => draft.unknown) } }, null, 2)}\n`);
    }
    console.log(JSON.stringify(report));
    expect(report.rows).toBeGreaterThan(0);
  });
});
