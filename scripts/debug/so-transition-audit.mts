import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { earlyFireRate, earlyFireReasons, type AuditLeaf, type EarlyFireReason, type LeafSource } from "../../src/engine/earlyFire.ts";

type Value = string | number | boolean;
type Gate = { q: string; op: string; v: Value | Value[] } | { all: Gate[] } | { any: Gate[] } | { not: Gate };

export interface JournalRow {
  at: string;
  kind: string;
  boundary: number;
  messageId: number;
  summary: string;
  chatId?: string;
  detail?: Record<string, unknown>;
}

export interface StoryShape {
  qualities: Array<{ key: string; source?: string; roll?: unknown; commit_evidence?: string | Record<string, string>; player_action?: Record<string, string> }>;
  checkpoints: Array<{ id: string; start?: boolean; min_turns?: number; agency?: { objective_kind?: string } }>;
  transitions: Array<{ from: string; to: string; urgent?: boolean }>;
}

export interface FireAudit {
  boundary: number;
  messageId: number;
  from: string;
  to: string;
  inCheckpoint: number;
  leaves: AuditLeaf[];
  early: EarlyFireReason[];
}

interface QueueRow {
  origin: string;
  deltas: string[];
}

const rowKey = (row: JournalRow): string => JSON.stringify([row.kind, row.boundary, row.messageId, row.summary, row.chatId ?? "", row.detail ?? null]);

export const dedupeRows = (rows: readonly JournalRow[]): JournalRow[] => {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = rowKey(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const parseValue = (text: string): Value => {
  if (text === "true" || text === "false") return text === "true";
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : text;
};

const splitDelta = (text: string): [string, Value] => {
  const at = text.indexOf("=");
  return [text.slice(0, at), parseValue(text.slice(at + 1))];
};

const leavesOf = (gate: Gate): Array<{ q: string; op: string; v: Value | Value[] }> => {
  if ("q" in gate) return [gate];
  if ("all" in gate) return gate.all.flatMap(leavesOf);
  if ("any" in gate) return gate.any.flatMap(leavesOf);
  return [];
};

const windowOf = (summary: string): { from: number; to: number } | undefined => {
  const match = / msgs (\d+)-(\d+)/.exec(summary);
  return match ? { from: Number(match[1]), to: Number(match[2]) } : undefined;
};

const PLAYER_LINE = /^\[(\d+)\][^\n]*\(player\):/;

const playerQuotes = (rows: readonly JournalRow[]): ((quote: string) => boolean) => {
  const lines = rows.filter((row) => row.kind === "audit").flatMap((row) => String(row.detail?.prompt ?? "").split("\n")).filter((line) => PLAYER_LINE.test(line));
  return (quote) => {
    const needle = quote.trim().slice(0, 60);
    return needle.length > 0 && lines.some((line) => line.includes(needle));
  };
};

const latestPerBoundary = (rows: readonly JournalRow[], until: string): Map<number, JournalRow> => {
  const map = new Map<number, JournalRow>();
  rows.filter((row) => row.kind === "boundary" && row.at <= until).forEach((row) => map.set(row.boundary, row));
  return map;
};

const queueOf = (row: JournalRow | undefined, key: "applied" | "discarded"): QueueRow[] => (row?.detail?.[key] as QueueRow[] | undefined) ?? [];

export function auditJournal(input: readonly JournalRow[], story: StoryShape): FireAudit[] {
  const rows = dedupeRows(input);
  const quality = new Map(story.qualities.map((entry) => [entry.key, entry]));
  const checkpoint = new Map(story.checkpoints.map((entry) => [entry.id, entry]));
  const reads = new Map(rows.filter((row) => row.kind === "extraction").map((row) => [String(row.detail?.auditId), row]));
  const evidence = new Map(rows.filter((row) => row.kind === "delta" && row.detail?.auditId).map((row) => [`${String(row.detail?.auditId)}|${row.summary.split(" = ")[0]}`, String(row.detail?.evidence ?? "")]));
  const isPlayer = playerQuotes(rows);
  const fires = rows.filter((row) => row.kind === "transition" && row.detail?.source === "gate").sort((left, right) => left.boundary - right.boundary);
  const out: FireAudit[] = [];
  for (const fire of fires) {
    const [from, to] = fire.summary.split(" → ").map((part) => part.trim());
    const steps = latestPerBoundary(rows, fire.at);
    const entered = [...out].reverse().find((audit) => audit.to === from)?.boundary ?? 0;
    const leaves = leavesOf(fire.detail?.gate as Gate).map((leaf): AuditLeaf => {
      const kind = quality.get(leaf.q);
      let latest: { boundary: number; origin: string; value: Value } | null = null;
      let since: number | null = null;
      const agreeing = new Set<string>();
      for (let boundary = fire.boundary; boundary >= 0; boundary -= 1) {
        const step = steps.get(boundary);
        const writes = queueOf(step, "applied").flatMap((row) => row.deltas.map(splitDelta).filter(([key]) => key === leaf.q).map(([, value]) => ({ origin: row.origin, value })));
        const dropped = queueOf(step, "discarded").flatMap((row) => row.deltas.map(splitDelta).filter(([key]) => key === leaf.q).map(([, value]) => ({ origin: row.origin, value })));
        if (!latest && writes.length) latest = { boundary, ...writes[writes.length - 1] };
        if (!latest) continue;
        const current = latest.value;
        [...writes, ...dropped].filter((write) => write.value === current).forEach((write) => agreeing.add(write.origin));
        if (writes.some((write) => write.value !== current)) break;
        if (writes.some((write) => write.value === current)) since = boundary;
      }
      if (!latest) {
        const source: LeafSource = kind?.roll ? "roll" : kind?.source === "code" || !kind ? "code" : "start";
        return { q: leaf.q, op: leaf.op, v: leaf.v, value: Array.isArray(leaf.v) ? undefined : leaf.v, source, boundary: null, since: null };
      }
      const read = reads.get(latest.origin);
      const range = read ? windowOf(read.summary) : undefined;
      const quote = evidence.get(`${latest.origin}|${leaf.q}`) ?? "";
      const reconciliation = read?.summary.includes("reconcil") ?? false;
      return {
        q: leaf.q, op: leaf.op, v: leaf.v, value: latest.value, source: read ? (reconciliation ? "reconciliation" : "read") : "code", boundary: latest.boundary, since,
        origin: latest.origin, reads: [...agreeing], ...(range ? { range } : {}), ...(quote && isPlayer(quote) ? { player: true as const } : {}),
      };
    });
    const transition = story.transitions.find((entry) => entry.from === from && entry.to === to);
    const pace = transition?.urgent ? "urgent" : checkpoint.get(from)?.min_turns !== undefined ? "min-turns" : null;
    const playerAct = checkpoint.get(from)?.agency?.objective_kind === "player_action" || leaves.some((leaf) => {
      const entry = quality.get(leaf.q);
      const commit = entry?.commit_evidence;
      return typeof commit === "string" || Boolean((commit && commit[String(leaf.value)]) || entry?.player_action?.[String(leaf.value)]);
    });
    const base = { boundary: fire.boundary, inCheckpoint: fire.boundary - entered, pace, playerAct, leaves } as const;
    out.push({ boundary: fire.boundary, messageId: fire.messageId, from, to, inCheckpoint: base.inCheckpoint, leaves, early: earlyFireReasons(base) });
  }
  return out;
}

export const readJournal = (path: string): JournalRow[] => readFileSync(path, "utf8").split(/\r?\n/).filter((line) => line.trim()).flatMap((line) => {
  try {
    return [JSON.parse(line) as JournalRow];
  } catch {
    return [];
  }
});

const usage = "usage: node scripts/debug/so-transition-audit.mts <journal.jsonl> --story <story.json> [--names]";

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const storyAt = args.indexOf("--story");
  const journal = args.find((arg, index) => !arg.startsWith("--") && index !== storyAt + 1);
  if (!journal || storyAt < 0 || !args[storyAt + 1]) {
    console.error(usage);
    process.exit(2);
  }
  const audits = auditJournal(readJournal(journal), JSON.parse(readFileSync(args[storyAt + 1], "utf8")) as StoryShape);
  const names = args.includes("--names");
  const shown = audits.map((audit) => ({
    boundary: audit.boundary, messageId: audit.messageId, inCheckpoint: audit.inCheckpoint, early: audit.early,
    leaves: audit.leaves.map((leaf) => ({ source: leaf.source, since: leaf.since, reads: leaf.reads?.length ?? 0, player: leaf.player === true, ...(names ? { q: leaf.q } : {}) })),
    ...(names ? { from: audit.from, to: audit.to } : {}),
  }));
  console.log(JSON.stringify({ fires: shown, rate: earlyFireRate(audits) }, null, 2));
}
