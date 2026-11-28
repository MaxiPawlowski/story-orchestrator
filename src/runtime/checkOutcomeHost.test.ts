import { INJECTION_REGISTRY } from "@constants/injectionRegistry";
import type { RuntimeManager } from "./runtimeManager";
import { startCheckOutcome } from "./checkOutcomeHost";
import { CHECK_OUTCOME_HEADER } from "./storyCheckDraws";
import { CHECK_PENDING_HEADER } from "./checkPending";
import { heldSecrets, withoutSecretLines, type EpistemicEntry } from "@memory/index";

const prompts = new Map<string, string>();

jest.mock("@services/STAPI", () => ({
  setStoryExtensionPrompt: (key: string, text: string) => { prompts.set(key, text); },
  clearStoryExtensionPrompt: (key: string) => { prompts.delete(key); },
}));

describe("Astra P0 risk: check outcomes pass the resting view", () => {
  it("a label naming a held secret never reaches the shared block, and other outcomes stay", () => {
    const secrets = heldSecrets([{ id: "h", subject: "Guard", tag: "hiding", hiddenFrom: "Max", content: "that the cellar key is hidden under the doormat", createdAt: 1, messageId: 1 } as unknown as EpistemicEntry], ["Guard", "Max"]);
    const block = (lines: string[]) => [CHECK_OUTCOME_HEADER, ...lines].join("\n");
    const manager = (text: string) => ({
      getLoadedChatId: () => "chat-1", turnBlocksHeld: () => false,
      game: { outcomeBlock: () => text, pendingBlock: () => null },
      memoryActions: { restingText: (value: string) => withoutSecretLines(value, secrets, null) },
      subscribe: () => () => {},
    }) as unknown as RuntimeManager;
    const key = INJECTION_REGISTRY.checkOutcome.key;
    const stop = startCheckOutcome(manager(block(["- Search for the cellar key hidden under the doormat: succeeds.", "- Climb: fails."])));
    expect(prompts.get(key)).not.toContain("doormat");
    expect(prompts.get(key)).toContain("- Climb: fails.");
    stop();
    const only = startCheckOutcome(manager(block(["- Search for the cellar key hidden under the doormat: succeeds."])));
    expect(prompts.has(key)).toBe(false);
    only();
  });
});

describe("v3.0 47 B2: pending attempts ride the outcome block", () => {
  const secrets = heldSecrets([{ id: "h", subject: "Guard", tag: "hiding", hiddenFrom: "Max", content: "that the cellar key is hidden under the doormat", createdAt: 1, messageId: 1 } as unknown as EpistemicEntry], ["Guard", "Max"]);
  const manager = (outcome: string | null, pending: string | null, held = false) => ({
    getLoadedChatId: () => "chat-1", turnBlocksHeld: () => held,
    game: { outcomeBlock: () => outcome, pendingBlock: () => pending },
    memoryActions: { restingText: (value: string) => withoutSecretLines(value, secrets, null) },
    subscribe: () => () => {},
  }) as unknown as RuntimeManager;
  const key = INJECTION_REGISTRY.checkOutcome.key;
  const pending = (lines: string[]) => [CHECK_PENDING_HEADER, ...lines].join("\n");

  it("injects the pending list alone, and after the decided outcomes when both exist", () => {
    let stop = startCheckOutcome(manager(null, pending(["- Climb"])));
    expect(prompts.get(key)).toBe(pending(["- Climb"]));
    stop();
    const decided = [CHECK_OUTCOME_HEADER, "- Climb: fails."].join("\n");
    stop = startCheckOutcome(manager(decided, pending(["- Force the gate"])));
    expect(prompts.get(key)).toBe(`${decided}\n\n${pending(["- Force the gate"])}`);
    stop();
  });

  it("filters each part on its own: a pending label naming a held secret drops only that part", () => {
    const decided = [CHECK_OUTCOME_HEADER, "- Climb: fails."].join("\n");
    const stop = startCheckOutcome(manager(decided, pending(["- Search for the cellar key hidden under the doormat"])));
    expect(prompts.get(key)).toBe(decided);
    stop();
  });

  it("is withheld while the turn blocks are held", () => {
    const stop = startCheckOutcome(manager(null, pending(["- Climb"]), true));
    expect(prompts.has(key)).toBe(false);
    stop();
  });
});

describe("check outcome block (B10)", () => {
  it("is withheld while quiet or impersonate holds the turn blocks, and comes back on release", () => {
    let held = false;
    const listeners = new Set<() => void>();
    const manager = {
      getLoadedChatId: () => "chat-1",
      turnBlocksHeld: () => held,
      game: { outcomeBlock: () => "CHECK: climb succeeded", pendingBlock: () => null },
      memoryActions: { restingText: (value: string) => value },
      subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); },
    } as unknown as RuntimeManager;
    const notify = () => listeners.forEach((listener) => listener());
    const stop = startCheckOutcome(manager);
    const key = INJECTION_REGISTRY.checkOutcome.key;
    expect(prompts.get(key)).toBe("CHECK: climb succeeded");
    held = true;
    notify();
    expect(prompts.has(key)).toBe(false);
    held = false;
    notify();
    expect(prompts.get(key)).toBe("CHECK: climb succeeded");
    stop();
    expect(prompts.has(key)).toBe(false);
  });
});
