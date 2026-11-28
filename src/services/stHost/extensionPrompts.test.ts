const host: { exposes: boolean; template: boolean; extensionPrompts: Record<string, { value: string; position: number; depth: number; scan: boolean; role: number } | undefined> } = { exposes: true, template: false, extensionPrompts: {} };
const setExtensionPrompt = jest.fn((key: string, value: string, position: number, depth: number, scan = false, role = 0) => {
  host.extensionPrompts[key] = { value: String(value), position, depth, scan, role };
});

jest.mock("./context", () => ({
  getContext: () => (host.exposes ? {
    setExtensionPrompt, extensionPrompts: host.extensionPrompts, extensionSettings: { disabledExtensions: [] },
    getExtensionManifest: (name: string) => (host.template && name === "third-party/ST-Prompt-Template" ? { display_name: "Prompt Template" } : null),
  } : {}),
}));

import { clearStoryExtensionPrompt, setStoryExtensionPrompt } from "./extensionPrompts";

const clearChat = () => { host.extensionPrompts = {}; };

// V17: a build without setExtensionPrompt used to make both writes return in silence, so a block
// that never reached a prompt read exactly like one that did.
describe("V17: the extension-prompt seam answers what the host did", () => {
  beforeEach(() => { host.exposes = true; clearChat(); setExtensionPrompt.mockClear(); });
  afterEach(() => { host.exposes = true; });

  it("a write answers changed, and a repeat answers unchanged", () => {
    expect(setStoryExtensionPrompt("v17", "hello", 2)).toEqual({ ok: true, changed: true });
    expect(setStoryExtensionPrompt("v17", "hello", 2)).toEqual({ ok: true, changed: false });
  });

  it("a build that exposes no setExtensionPrompt is a refusal, not a silent return", () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    host.exposes = false;
    expect(setStoryExtensionPrompt("v17", "hello", 2)).toMatchObject({ ok: false });
    expect(setExtensionPrompt).not.toHaveBeenCalled();
  });
});

describe("v3.0 58 G5: with ST-Prompt-Template loaded, a story block never carries a template that would run", () => {
  beforeEach(() => { host.template = false; clearChat(); setExtensionPrompt.mockClear(); });
  afterEach(() => { host.template = false; });

  const read = "Arin heard the player say: <% globalThis.pwned = true %>";

  it("writes the block inert while the extension is loaded", () => {
    host.template = true;
    expect(setStoryExtensionPrompt("memory", read, 4)).toEqual({ ok: true, changed: true });
    const sent = host.extensionPrompts.memory?.value ?? "";
    expect(sent.includes("<%")).toBe(false);
    expect(sent.includes("%>")).toBe(false);
    expect(sent.replace(/\u200B/g, "")).toBe(read);
    expect(setStoryExtensionPrompt("memory", read, 4)).toEqual({ ok: true, changed: false });
  });

  it("control: without the extension the block is written byte for byte", () => {
    setStoryExtensionPrompt("memory", read, 4);
    expect(host.extensionPrompts.memory?.value).toBe(read);
  });

  it("a block with no delimiter is the same bytes either way, so the prompt prefix does not move", () => {
    host.template = true;
    setStoryExtensionPrompt("memory", "Arin keeps the key.", 4);
    expect(host.extensionPrompts.memory?.value).toBe("Arin keeps the key.");
  });

  it("loading the extension later rewrites a block written raw", () => {
    setStoryExtensionPrompt("memory", read, 4);
    host.template = true;
    expect(setStoryExtensionPrompt("memory", read, 4)).toEqual({ ok: true, changed: true });
    expect(host.extensionPrompts.memory?.value.includes("<%")).toBe(false);
  });
});

describe("setStoryExtensionPrompt write-on-change", () => {
  beforeEach(() => {
    clearChat();
    setExtensionPrompt.mockClear();
  });

  it("skips a repeat write with identical text and depth", () => {
    setStoryExtensionPrompt("k", "hello", 2);
    setStoryExtensionPrompt("k", "hello", 2);
    setStoryExtensionPrompt("k", "hello", 2);
    expect(setExtensionPrompt).toHaveBeenCalledTimes(1);
  });

  it("writes again when text or depth changes", () => {
    setStoryExtensionPrompt("k", "hello", 2);
    setStoryExtensionPrompt("k", "world", 2);
    setStoryExtensionPrompt("k", "world", 4);
    expect(setExtensionPrompt).toHaveBeenCalledTimes(3);
  });

  it("clear then set writes again; clearing an unset key is a no-op", () => {
    clearStoryExtensionPrompt("never-set");
    expect(setExtensionPrompt).not.toHaveBeenCalled();
    setStoryExtensionPrompt("k", "hello", 2);
    clearStoryExtensionPrompt("k");
    setStoryExtensionPrompt("k", "hello", 2);
    expect(setExtensionPrompt).toHaveBeenCalledTimes(3);
    expect(setExtensionPrompt).toHaveBeenNthCalledWith(2, "k", "", 1, 0, false, 0);
  });
});

// v2.4 acceptance A1: ST's clearChat reassigns `extension_prompts = {}` on every chat load
// (script.js:1590), including a same-chat reloadCurrentChat (script.js:1712). The seam's skip must
// read what the host holds, never a memo of what it once wrote.
describe("A1: the write skip reads the host's extension prompts", () => {
  beforeEach(() => { host.exposes = true; clearChat(); setExtensionPrompt.mockClear(); });

  it("rewrites an unchanged block after ST dropped it on a chat load", () => {
    setStoryExtensionPrompt("k", "hello", 2);
    clearChat();
    expect(setStoryExtensionPrompt("k", "hello", 2)).toEqual({ ok: true, changed: true });
    expect(setExtensionPrompt).toHaveBeenCalledTimes(2);
    expect(host.extensionPrompts.k).toMatchObject({ value: "hello", depth: 2, position: 1, role: 0 });
  });

  it("rewrites a block another writer replaced under our key", () => {
    setStoryExtensionPrompt("k", "hello", 2);
    host.extensionPrompts.k = { value: "hello", position: 1, depth: 2, scan: false, role: 2 };
    expect(setStoryExtensionPrompt("k", "hello", 2)).toEqual({ ok: true, changed: true });
    expect(host.extensionPrompts.k).toMatchObject({ role: 0 });
  });

  it("a clear after ST dropped the block writes nothing and answers unchanged", () => {
    setStoryExtensionPrompt("k", "hello", 2);
    clearChat();
    setExtensionPrompt.mockClear();
    expect(clearStoryExtensionPrompt("k")).toEqual({ ok: true, changed: false });
    expect(setExtensionPrompt).not.toHaveBeenCalled();
  });

  it("clears a block the host holds even when this page never wrote it", () => {
    host.extensionPrompts.k = { value: "left by an earlier page", position: 1, depth: 2, scan: false, role: 0 };
    expect(clearStoryExtensionPrompt("k")).toEqual({ ok: true, changed: true });
    expect(host.extensionPrompts.k?.value).toBe("");
  });

  it("control: without a chat load, an unchanged block is still written once", () => {
    setStoryExtensionPrompt("k", "hello", 2);
    expect(setStoryExtensionPrompt("k", "hello", 2)).toEqual({ ok: true, changed: false });
    expect(setExtensionPrompt).toHaveBeenCalledTimes(1);
  });
});

describe("L4: a scannable block is written with scan and re-written when the flag changes", () => {
  beforeEach(() => { host.exposes = true; clearChat(); setExtensionPrompt.mockClear(); });

  it("passes scan through for a key the registry marks scannable", () => {
    setStoryExtensionPrompt("story_orchestrator_memory_facts", "facts", 4, true);
    expect(setExtensionPrompt).toHaveBeenLastCalledWith("story_orchestrator_memory_facts", "facts", 1, 4, true, 0);
  });

  it("refuses scan for a key the registry never allows (the epistemic block stays out of every scan)", () => {
    setStoryExtensionPrompt("story_orchestrator_epistemic", "secret", 4, true);
    expect(setExtensionPrompt).toHaveBeenLastCalledWith("story_orchestrator_epistemic", "secret", 1, 4, false, 0);
  });

  it("the skip compares the scan flag, so switching it rewrites an unchanged block", () => {
    setStoryExtensionPrompt("story_orchestrator_memory_facts", "facts", 4, false);
    expect(setStoryExtensionPrompt("story_orchestrator_memory_facts", "facts", 4, true)).toEqual({ ok: true, changed: true });
    expect(setStoryExtensionPrompt("story_orchestrator_memory_facts", "facts", 4, true)).toEqual({ ok: true, changed: false });
    expect(setExtensionPrompt).toHaveBeenCalledTimes(2);
  });
});
