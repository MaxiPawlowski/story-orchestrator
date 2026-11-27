import { readFileSync } from "fs";
import { stripChannelNoise } from "@extraction/parse";
import { guardSummary, mentions, namesIn, retryNames } from "./summaryGuard";

const sources = (process.env.SO_RETRY_PROBE_PAYLOADS ?? "").split(",").filter(Boolean);
const server = process.env.SO_RETRY_PROBE_SERVER ?? "";
const CASES = Number(process.env.SO_RETRY_PROBE_CASES ?? 10);
const MARK = "Maintain a rolling 3-5 sentence summary";
const ANCHOR = "\n\nEXISTING SUMMARY:\n";

interface Step { chat: string; prompt: string; body: Record<string, unknown>; previous: string | null; window: string; play: string }

const between = (text: string, start: string, end: string): string | null => {
  const from = text.indexOf(start);
  if (from < 0) return null;
  const to = text.indexOf(end, from + start.length);
  return text.slice(from + start.length, to < 0 ? undefined : to).trim();
};

function steps(): Step[] {
  const out: Step[] = [];
  for (const file of sources) {
    const lastPlay = new Map<string, string>();
    for (const line of readFileSync(file, "utf-8").split(/\r?\n/)) {
      if (!line.trim()) continue;
      const row = JSON.parse(line);
      const prompt: unknown = row?.parsedBody?.prompt;
      if (typeof prompt !== "string") continue;
      const chat = `${file}#${row.chatId}`;
      if (!prompt.includes(MARK)) {
        if (row.draftMemberName) lastPlay.set(chat, prompt);
        continue;
      }
      out.push({ chat, prompt, body: row.parsedBody, previous: between(prompt, "EXISTING SUMMARY:\n", "\n\nNEW MESSAGES:"),
        window: between(prompt, "NEW MESSAGES:\n", "<turn|>") ?? "", play: lastPlay.get(chat) ?? "" });
    }
  }
  return out;
}

const keepLine = (names: readonly string[]) => `The last draft dropped names only the existing summary holds. Keep each of them: ${names.join(", ")}.`;

async function complete(step: Step, prompt: string): Promise<string> {
  const body = step.body as Record<string, number | string[] | undefined>;
  const response = await fetch(`${server}/completion`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt, n_predict: body.n_predict ?? body.max_tokens, temperature: body.temperature, top_p: body.top_p, min_p: body.min_p,
      top_k: body.top_k, repeat_penalty: body.repeat_penalty, stop: body.stop, cache_prompt: true }),
  });
  const json = await response.json() as { content?: string; stop_type?: string; truncated?: boolean };
  return json.stop_type === "limit" ? "" : stripChannelNoise(json.content ?? "");
}

(sources.length && server ? describe : describe.skip)("v3.0 64 D3 live probe: a dropped-detail retry naming the names (recorded short-term steps, numbers only)", () => {
  it("floors (declared before the run): accepted after the retry >= 0.5; one retry call per refused input", async () => {
    const all = steps();
    const byChat = new Map<string, Step[]>();
    all.forEach((step) => byChat.set(step.chat, [...(byChat.get(step.chat) ?? []), step]));
    const real: Array<{ step: Step; names: string[] }> = [];
    const synthetic: Array<{ step: Step; names: string[] }> = [];
    for (const list of byChat.values()) {
      for (let at = 0; at < list.length; at += 1) {
        const step = list[at];
        if (step.previous === null || !step.prompt.includes(ANCHOR)) continue;
        const covered = (name: string) => mentions(step.play, name);
        const output = list[at + 1]?.previous ?? null;
        const verdict = output === null ? null : guardSummary({ summary: output, previous: step.previous, window: step.window, vocabulary: [], covered });
        if (verdict && !verdict.ok && verdict.reason === "dropped-detail") real.push({ step, names: retryNames(verdict.names, (text) => text) });
        else synthetic.push({ step, names: retryNames(namesIn(step.previous).slice(0, 6), (text) => text) });
      }
    }
    const cases = [...real, ...synthetic].filter((entry) => entry.names.length).slice(0, CASES);
    const results: Array<{ kind: string; accepted: boolean; reason: string; kept: number; asked: number; calls: number }> = [];
    for (const [index, { step, names }] of cases.entries()) {
      const prompt = step.prompt.replace(ANCHOR, `\n${keepLine(names)}${ANCHOR}`);
      const summary = await complete(step, prompt);
      const previous = step.previous ?? "";
      const covered = (name: string) => index < real.length && mentions(step.play, name);
      const verdict = !summary.trim() ? { ok: false as const, reason: "empty" }
        : summary.trim().length >= previous.length + step.window.length ? { ok: false as const, reason: "longer-than-inputs" }
          : guardSummary({ summary, previous, window: step.window, vocabulary: [], covered });
      results.push({ kind: index < real.length ? "recorded-refusal" : "synthetic", accepted: verdict.ok, reason: verdict.ok ? "ok" : verdict.reason,
        kept: names.filter((name) => mentions(summary, name)).length, asked: names.length, calls: 1 });
    }
    const accepted = results.filter((row) => row.accepted).length;
    const report = {
      shortTermPrompts: all.length, recordedDroppedDetail: real.length, cases: results.length, acceptedAfterRetry: accepted,
      acceptRate: results.length ? Number((accepted / results.length).toFixed(3)) : 0,
      reasons: results.reduce<Record<string, number>>((tally, row) => ({ ...tally, [row.reason]: (tally[row.reason] ?? 0) + 1 }), {}),
      namesKeptShare: Number((results.reduce((sum, row) => sum + row.kept, 0) / Math.max(1, results.reduce((sum, row) => sum + row.asked, 0))).toFixed(3)),
      maxCallsPerInput: Math.max(...results.map((row) => row.calls + 1)), rows: results,
    };
    process.stdout.write(`${JSON.stringify(report)}\n`);
    expect(results.length).toBeGreaterThan(0);
    expect(report.acceptRate).toBeGreaterThanOrEqual(0.5);
    expect(report.maxCallsPerInput).toBeLessThanOrEqual(2);
  }, 1_800_000);
});
