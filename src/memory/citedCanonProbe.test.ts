import { readFileSync } from "fs";
import { stripChannelNoise } from "@extraction/parse";
import { canonRowHash, canonStatementCount, renderCanon, renderHistory, rowCheck, visibleStatements, type CanonRow, type CanonStatement, type CitedCanon } from "./citedCanon";
import { buildCitedCanonPrompt, parseCitedCanon } from "./citedCanonPrompt";
import { CANON_WORD_LIMIT } from "./canon";

const sources = (process.env.SO_CANON_PROBE_PAYLOADS ?? "").split(",").filter(Boolean);
const server = process.env.SO_CANON_PROBE_SERVER ?? "";
const MARK = "Write a canon summary for the story below";
const HEAD = "Write plain TEXT ONLY.";

interface Recorded { chat: string; prompt: string; body: Record<string, unknown> }

interface ProbeInput { title: string; checkpoint: { id: string; name: string; objective: string } | null; rows: CanonRow[]; head: string; tail: string }

const section = (text: string, start: string, end: RegExp): string => {
  const from = text.indexOf(start);
  if (from < 0) return "";
  const rest = text.slice(from + start.length);
  const stop = rest.search(end);
  return (stop < 0 ? rest : rest.slice(0, stop)).trim();
};

function probeInput(prompt: string): ProbeInput | null {
  const from = prompt.indexOf(HEAD);
  const facts = prompt.indexOf("KEY FACTS:");
  if (from < 0 || facts < 0 || !prompt.includes(MARK)) return null;
  const close = prompt.slice(facts).search(/<turn\|>|<end_of_turn>/);
  const end = close < 0 ? prompt.length : facts + close;
  const body = prompt.slice(from, end);
  const arcs = section(body, "RESOLVED ARC SUMMARIES:", /\n\nKEY FACTS:/).split(/\n\n(?=Arc \d+: )/).map((part) => part.replace(/^Arc \d+:\s*/, "").trim()).filter((text) => text && text !== "(none)");
  const factLines = section(body, "KEY FACTS:", /$^/).split("\n").map((line) => line.replace(/^- /, "").trim()).filter((text) => text && text !== "(none)");
  const checkpointLine = /\nCURRENT CHECKPOINT: (.+)/.exec(body)?.[1] ?? null;
  const [name, objective] = checkpointLine ? checkpointLine.split(" — ") : [];
  const rows = [...arcs, ...factLines].map((text) => ({ id: canonRowHash(text), text }));
  return { title: /\nSTORY: (.+)/.exec(body)?.[1]?.trim() ?? "", checkpoint: name ? { id: name, name, objective: objective ?? "" } : null, rows, head: prompt.slice(0, from), tail: prompt.slice(end) };
}

function recorded(): Recorded[] {
  return sources.flatMap((file) => readFileSync(file, "utf-8").split(/\r?\n/).filter(Boolean).flatMap((line): Recorded[] => {
    const row = JSON.parse(line);
    const prompt: unknown = row?.parsedBody?.prompt;
    return typeof prompt === "string" && prompt.includes(MARK) ? [{ chat: `${file}#${row.chatId}`, prompt, body: row.parsedBody }] : [];
  }));
}

async function complete(body: Record<string, unknown>, prompt: string): Promise<string> {
  const response = await fetch(`${server}/completion`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt, n_predict: body.n_predict ?? body.max_tokens, temperature: body.temperature, top_p: body.top_p, min_p: body.min_p, top_k: body.top_k,
      repeat_penalty: body.repeat_penalty, stop: body.stop, cache_prompt: true }),
  });
  const json = await response.json() as { content?: string; stop_type?: string };
  return json.stop_type === "limit" ? "" : stripChannelNoise(json.content ?? "");
}

const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

describe("v3.0 61 E1 probe parser", () => {
  it("reads a recorded prose canon prompt back into title, checkpoint and rows", () => {
    const prompt = `<|turn>user\nuser: ${HEAD} x\n${MARK}: y\n\nSTORY: Harbour\nCURRENT CHECKPOINT: Docks — Leave\n\nRESOLVED ARC SUMMARIES:\nArc 1: A courier came.\n\nArc 2: They left.\n\nKEY FACTS:\n- Arin holds the ledger.<turn|>\n<|turn>model\n`;
    const input = probeInput(prompt);
    expect(input?.title).toBe("Harbour");
    expect(input?.checkpoint).toEqual({ id: "Docks", name: "Docks", objective: "Leave" });
    expect(input?.rows.map((row) => row.text)).toEqual(["A courier came.", "They left.", "Arin holds the ledger."]);
    expect(input?.head).toBe("<|turn>user\nuser: ");
    expect(input?.tail).toBe("<turn|>\n<|turn>model\n");
  });
});

(sources.length && server ? describe : describe.skip)("v3.0 61 E1 + 64 D2 live probe: cited canon on recorded canon inputs (numbers only)", () => {
  it("floors (declared before the run, 61 §Floors): keep >= 0.85, count >= 0.8, words >= 0.9, happened >= 0.95, carry >= 0.6", async () => {
    const steps = recorded();
    const previous = new Map<string, CitedCanon>();
    let written = 0;
    let kept = 0;
    let counted = 0;
    let worded = 0;
    let happened = 0;
    let offered = 0;
    let carried = 0;
    for (const step of steps) {
      const input = probeInput(step.prompt);
      if (!input || !input.rows.length) continue;
      const count = canonStatementCount(0);
      const prior = previous.get(step.chat);
      const pick: CanonStatement[] = prior ? visibleStatements(prior, rowCheck(input.rows)) : [];
      const reply = await complete(step.body, `${input.head}${buildCitedCanonPrompt({ storyTitle: input.title, checkpoint: input.checkpoint, rows: input.rows, previous: pick, count })}${input.tail}`);
      const parsed = parseCitedCanon(reply, input.rows, count);
      written += parsed.written;
      kept += parsed.statements.length;
      if (parsed.statements.length >= Math.min(count, input.rows.length) * 0.6) counted += 1;
      if (words(renderCanon(parsed.statements)) <= CANON_WORD_LIMIT) worded += 1;
      if (renderHistory(parsed.statements)) happened += 1;
      offered += pick.length;
      carried += pick.filter((statement) => parsed.statements.some((next) => next.text.toLowerCase() === statement.text.toLowerCase())).length;
      previous.set(step.chat, { statements: parsed.statements, rows: Object.fromEntries(input.rows.map((row) => [row.id, canonRowHash(row.text)])), basis: "" });
    }
    const prompts = steps.length;
    const result = { prompts, written, kept, keep: kept / Math.max(1, written), count: counted / Math.max(1, prompts), words: worded / Math.max(1, prompts), happened: happened / Math.max(1, prompts), offered, carry: offered ? carried / offered : null };
    console.log(JSON.stringify(result));
    expect(result.keep).toBeGreaterThanOrEqual(0.85);
    expect(result.count).toBeGreaterThanOrEqual(0.8);
    expect(result.words).toBeGreaterThanOrEqual(0.9);
    expect(result.happened).toBeGreaterThanOrEqual(0.95);
    if (result.carry !== null) expect(result.carry).toBeGreaterThanOrEqual(0.6);
  }, 3_600_000);
});
