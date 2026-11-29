import { isRecord } from "@utils/guards";
import { couldNot, wrote, type WriteResult } from "@utils/writeResult";

export const GENERATE_ROUTES = ["/api/backends/text-completions/generate", "/api/backends/chat-completions/generate"] as const;
export const ARM_WINDOW_MS = 5000;
const ARMED_CAP = 4;

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface GenerateRefusal {
  status: number;
  message: string | null;
  kind: string | null;
}

interface Armed {
  member: string | null;
  prompt: string | null;
  at: number;
}

const urlOf = (input: RequestInfo | URL): string => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

export function generateRoute(input: RequestInfo | URL, init?: RequestInit): boolean {
  if (String(init?.method ?? "GET").toUpperCase() !== "POST") return false;
  let path: string;
  try { path = new URL(urlOf(input), "http://page.invalid").pathname; } catch { return false; }
  return (GENERATE_ROUTES as readonly string[]).includes(path);
}

export function requestPrompt(init?: RequestInit): string | null {
  if (typeof init?.body !== "string") return null;
  try {
    const body: unknown = JSON.parse(init.body);
    return isRecord(body) && typeof body.prompt === "string" ? body.prompt : null;
  } catch { return null; }
}

export function refusalFrom(status: number, text: string): GenerateRefusal {
  try {
    const parsed: unknown = JSON.parse(text);
    const error = isRecord(parsed) ? parsed.error : null;
    if (isRecord(error)) return { status, message: typeof error.message === "string" ? error.message : null, kind: typeof error.type === "string" ? error.type : null };
    if (isRecord(parsed) && typeof parsed.message === "string") return { status, message: parsed.message, kind: null };
    if (isRecord(parsed) && typeof parsed.response === "string") return { status, message: parsed.response.slice(0, 400), kind: null };
  } catch {
    return { status, message: text.trim() ? text.trim().slice(0, 400) : null, kind: null };
  }
  return { status, message: null, kind: null };
}

export class GenerateRefusalWatch {
  private armed: Armed[] = [];

  constructor(private readonly now: () => number = Date.now) {}

  arm(member: string | null, prompt: string | null): void {
    this.prune();
    this.armed.push({ member, prompt, at: this.now() });
    if (this.armed.length > ARMED_CAP) this.armed.shift();
  }

  take(prompt: string | null): Armed | null {
    this.prune();
    const exact = prompt === null ? -1 : this.armed.findIndex((entry) => entry.prompt === prompt);
    const index = exact >= 0 ? exact : this.armed.findIndex((entry) => entry.prompt === null);
    return index < 0 ? null : this.armed.splice(index, 1)[0];
  }

  private prune(): void {
    const floor = this.now() - ARM_WINDOW_MS;
    this.armed = this.armed.filter((entry) => entry.at >= floor);
  }
}

export function watchedFetch(original: FetchLike, watch: GenerateRefusalWatch, refused: (member: string | null, refusal: GenerateRefusal) => void): FetchLike {
  return async function watched(this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const armed = generateRoute(input, init) ? watch.take(requestPrompt(init)) : null;
    const response = await original.call(this, input, init);
    if (armed && !response.ok && response.status >= 400) {
      void response.clone().text().then((text) => refused(armed.member, refusalFrom(response.status, text)), () => refused(armed.member, { status: response.status, message: null, kind: null }));
    }
    return response;
  };
}

export function installGenerateRefusalWatch(watch: GenerateRefusalWatch, refused: (member: string | null, refusal: GenerateRefusal) => void,
  target: { fetch: FetchLike } = globalThis as unknown as { fetch: FetchLike }): WriteResult<{ uninstall: () => void }> {
  if (typeof target.fetch !== "function") return couldNot("this page has no fetch to watch");
  const original = target.fetch;
  const watched = watchedFetch(original, watch, refused);
  target.fetch = watched;
  return wrote({
    uninstall: () => {
      if (target.fetch === watched) target.fetch = original;
    },
  });
}
