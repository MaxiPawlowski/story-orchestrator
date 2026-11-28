import { clearStoryExtensionPrompt, setStoryExtensionPrompt } from "@services/STAPI";
import { INJECTION_REGISTRY } from "@constants/injectionRegistry";
import type { RuntimeManager } from "./runtimeManager";

export function startCheckOutcome(manager: RuntimeManager): () => void {
  const spec = INJECTION_REGISTRY.checkOutcome;
  const resting = (block: string | null): string | null => {
    const shown = block ? manager.memoryActions.restingText(block) : null;
    return shown && (shown === block || shown.split("\n").some((line) => line.startsWith("- "))) ? shown : null;
  };
  const update = () => {
    const live = manager.getLoadedChatId() && !manager.turnBlocksHeld();
    const text = live ? [resting(manager.game.outcomeBlock()), resting(manager.game.pendingBlock())].filter(Boolean).join("\n\n") : "";
    if (text) setStoryExtensionPrompt(spec.key, text, spec.depth);
    else clearStoryExtensionPrompt(spec.key);
  };
  const off = manager.subscribe(update);
  update();
  return () => {
    off();
    clearStoryExtensionPrompt(spec.key);
  };
}
