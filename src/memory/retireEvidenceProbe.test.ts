import { readFileSync, writeFileSync } from "fs";
import { stripChannelNoise } from "@extraction/parse";
import { QUOTED_RETIRE_LINE, RETIRE_LINE } from "./contract";
import { parseEpistemicLine } from "./parse";
import { parseRetireClaims, quoteResolves, retireDecision } from "./removalEvidence";

const sources = (process.env.SO_RETIRE_PROBE_PAYLOADS ?? "").split(",").filter(Boolean);
const server = process.env.SO_RETIRE_PROBE_SERVER ?? "";
const heldOut = process.env.SO_RETIRE_PROBE_HELD_OUT ?? "";
const MARK = "[EPISTEMIC EXTRACTION TASK";

interface Recorded { prompt: string; body: Record<string, unknown> }

function recorded(): Recorded[] {
  return sources.flatMap((file) => readFileSync(file, "utf-8").split(/\r?\n/).filter(Boolean).flatMap((line): Recorded[] => {
    const row = JSON.parse(line);
    const prompt: unknown = row?.parsedBody?.prompt;
    return typeof prompt === "string" && prompt.includes(MARK) && prompt.includes(RETIRE_LINE) ? [{ prompt, body: row.parsedBody }] : [];
  }));
}

async function complete(body: Record<string, unknown>, prompt: string): Promise<string> {
  const response = await fetch(`${server}/completion`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt, n_predict: body.n_predict ?? body.max_tokens, temperature: body.temperature, top_p: body.top_p, min_p: body.min_p, top_k: body.top_k,
      repeat_penalty: body.repeat_penalty, stop: body.stop, cache_prompt: true }),
  });
  const json = await response.json() as { content?: string };
  return stripChannelNoise(json.content ?? "");
}

const sceneOf = (prompt: string): string[] => (/\nScene:\n([\s\S]*?)\nOutput:/.exec(prompt)?.[1] ?? "").split("\n").map((line) => line.replace(/^[^:\n]{1,60}:\s*/, ""));
const existingOf = (prompt: string): string[] => [...prompt.matchAll(/^\[(\d+)\] (.+)$/gm)].map((hit) => hit[2]);

const answerOf = (reply: string) => {
  const lines = reply.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return { added: lines.filter((line) => parseEpistemicLine(line)).length, claims: lines.flatMap(parseRetireClaims) };
};

(sources.length && server ? describe : describe.skip)("v3.0 61 E2a live probe: knowledge retires carry words from the scene (numbers only)", () => {
  it("floors (declared before the run, 61 §Floors): hiding retired without a resolving quote 0; quoted >= 0.6 of control retires; additions 0.9-1.1", async () => {
    const steps = recorded();
    let controlRetires = 0;
    let resolved = 0;
    let controlAdded = 0;
    let quotedAdded = 0;
    let hidingWithoutQuote = 0;
    const held: Array<{ entry: string; quote: string | null; scene: string }> = [];
    for (const step of steps) {
      const scene = sceneOf(step.prompt);
      const existing = existingOf(step.prompt);
      const control = answerOf(await complete(step.body, step.prompt));
      const quoted = answerOf(await complete(step.body, step.prompt.replace(RETIRE_LINE, QUOTED_RETIRE_LINE)));
      controlRetires += new Set(control.claims.map((claim) => claim.index)).size;
      controlAdded += control.added;
      quotedAdded += quoted.added;
      for (const claim of quoted.claims) {
        const entry = existing[claim.index - 1];
        if (!entry) continue;
        if (quoteResolves(claim.quote, scene)) resolved += 1;
        else held.push({ entry, quote: claim.quote, scene: scene.join("\n") });
      }
      const decided = retireDecision(quoted.claims, existing.map((_entry, at) => String(at + 1)), scene);
      hidingWithoutQuote += decided.retire.filter((id) => existing[Number(id) - 1]?.startsWith("[hiding]")
        && !quoted.claims.some((claim) => String(claim.index) === id && quoteResolves(claim.quote, scene))).length;
    }
    if (heldOut) writeFileSync(heldOut, JSON.stringify(held.slice(0, 20), null, 2));
    const result = { prompts: steps.length, controlRetires, resolved, share: controlRetires ? resolved / controlRetires : null, controlAdded, quotedAdded,
      additions: controlAdded ? quotedAdded / controlAdded : null, held: held.length, hidingWithoutQuote };
    console.log(JSON.stringify(result));
    expect(result.hidingWithoutQuote).toBe(0);
    if (result.share !== null) expect(result.share).toBeGreaterThanOrEqual(0.6);
    if (result.additions !== null) {
      expect(result.additions).toBeGreaterThanOrEqual(0.9);
      expect(result.additions).toBeLessThanOrEqual(1.1);
    }
  }, 3_600_000);
});
