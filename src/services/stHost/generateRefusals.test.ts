import { GenerateRefusalWatch, generateRoute, installGenerateRefusalWatch, refusalFrom, requestPrompt, type FetchLike, type GenerateRefusal } from "./generateRefusals";

const ROUTE = "/api/backends/text-completions/generate";
const post = (prompt: string): RequestInit => ({ method: "POST", body: JSON.stringify({ prompt, stream: true }) });
const answer = (status: number, body: unknown): Response => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const page = (respond: (input: RequestInfo | URL, init?: RequestInit) => Response) => {
  const target: { fetch: FetchLike } = { fetch: async (input, init) => respond(input, init) };
  const refused: Array<[string | null, GenerateRefusal]> = [];
  let clock = 0;
  const watch = new GenerateRefusalWatch(() => clock);
  const installed = installGenerateRefusalWatch(watch, (member, refusal) => { refused.push([member, refusal]); }, target);
  if (!installed.ok) throw new Error(installed.reason);
  return { target, refused, watch, uninstall: installed.uninstall, tick: (ms: number) => { clock += ms; } };
};

describe("reply requests refused before any text (playtest C32)", () => {
  it("reports a refused loud reply request with the drafted member and the controller's reason", async () => {
    const message = "Not enough memory to load fast: 22004 MiB of commit free, 30544 MiB needed.";
    const p = page(() => answer(409, { error: { message, type: "local_residency" } }));
    p.watch.arm("Kayla", "PROMPT A");
    const response = await p.target.fetch(ROUTE, post("PROMPT A"));
    expect(response.status).toBe(409);
    await expect(response.text()).resolves.toContain("Not enough memory");
    await flush();
    expect(p.refused).toEqual([["Kayla", { status: 409, message, kind: "local_residency" }]]);
  });

  it("ignores side requests, successful replies, other routes and an arming that went stale", async () => {
    const p = page((input) => (String(input).includes("ok") ? answer(200, {}) : answer(409, { error: { message: "no", type: "local_residency" } })));
    p.watch.arm("Kayla", "PROMPT A");
    await p.target.fetch(ROUTE, post("SIDE PASS"));
    await p.target.fetch("/api/worldinfo/edit", post("PROMPT A"));
    await p.target.fetch(`${ROUTE}?ok`, post("PROMPT A"));
    await p.target.fetch(ROUTE, post("PROMPT A"));
    p.watch.arm("Bo", "PROMPT B");
    p.tick(6000);
    await p.target.fetch(ROUTE, post("PROMPT B"));
    await flush();
    expect(p.refused).toEqual([]);
  });

  it("matches a chat completion reply by order when its prompt is not text, and uninstalls only itself", async () => {
    const p = page(() => answer(500, "upstream down"));
    p.watch.arm("Bo", null);
    await p.target.fetch("/api/backends/chat-completions/generate", { method: "POST", body: JSON.stringify({ messages: [] }) });
    await flush();
    expect(p.refused).toEqual([["Bo", { status: 500, message: "upstream down", kind: null }]]);
    const watched = p.target.fetch;
    p.uninstall();
    expect(p.target.fetch).not.toBe(watched);
  });

  it("reads routes, prompts and error bodies defensively", () => {
    expect(generateRoute(ROUTE, { method: "POST" })).toBe(true);
    expect(generateRoute(`http://127.0.0.1:8000${ROUTE}`, { method: "post" })).toBe(true);
    expect(generateRoute(ROUTE)).toBe(false);
    expect(requestPrompt(post("x"))).toBe("x");
    expect(requestPrompt({ body: "{" })).toBeNull();
    expect(refusalFrom(409, JSON.stringify({ error: true, status: 409, response: "busy" }))).toEqual({ status: 409, message: "busy", kind: null });
    expect(refusalFrom(502, "")).toEqual({ status: 502, message: null, kind: null });
  });
});
