import { getContext, subscribeToHostEvents } from "@services/STAPI";
import { estimateTokens } from "@memory/budget";
import { isRecord } from "@utils/guards";
import { log } from "@utils/log";
import { withholds } from "./generationLifecycle";
import { ChunkTrim, type ChunkTrimOutcome, type TrimRow } from "./historyChunkTrim";

export interface ChunkTrimLive {
  apply: (rows: TrimRow[], type: unknown, contextTokens: number, readEnd: number | null) => ChunkTrimOutcome | null;
  dispose: () => void;
}

const HISTORY_ROLES = new Set(["user", "assistant"]);

export const chatCompletionHistory = (messages: unknown[]): string => messages
  .filter((message) => isRecord(message) && HISTORY_ROLES.has(String(message.role)))
  .map((message) => {
    const content = (message as { content?: unknown }).content;
    return typeof content === "string" ? content : JSON.stringify(content ?? null);
  })
  .join("\n");

const chatIdOf = (): string | null => {
  const id = getContext().chatId;
  return id ? String(id) : null;
};

export function startChunkTrim(enabled: () => boolean): ChunkTrimLive {
  const unit = new ChunkTrim({
    enabled,
    chatId: chatIdOf,
    member: () => {
      const id = Number(getContext().characterId);
      return Number.isInteger(id) && id >= 0 ? id : null;
    },
    live: () => getContext().chat ?? [],
    estimate: estimateTokens,
    withholds,
    lastInContext: () => {
      const id = Number(getContext().chatMetadata?.lastInContextMessageId);
      return Number.isInteger(id) && id > 0 ? id : null;
    },
  });
  let combined: string | null = null;
  const off = subscribeToHostEvents([
    {
      eventName: "GENERATE_BEFORE_COMBINE_PROMPTS",
      handler: (data: unknown) => {
        combined = isRecord(data) && typeof data.mesSendString === "string" ? data.mesSendString : null;
      },
    },
    {
      eventName: "GENERATE_AFTER_DATA",
      handler: (payload: unknown, dryRun: unknown) => {
        const history = combined;
        combined = null;
        if (dryRun === true || !isRecord(payload)) return;
        const text = Array.isArray(payload.messages) ? chatCompletionHistory(payload.messages) : history;
        const sample = unit.observe(text, chatIdOf());
        if (sample !== null) log.debug("chunked history: SillyTavern trimmed the kept history; capacity sample", sample);
      },
    },
  ]);
  globalThis.storyOrchestratorChunkTrim = { last: () => unit.lastOutcome(), capacity: (key) => unit.capacity(key) };
  return {
    apply: (rows, type, contextTokens, readEnd) => unit.apply(rows, type, contextTokens, readEnd),
    dispose: () => {
      off();
      unit.reset();
      Reflect.deleteProperty(globalThis, "storyOrchestratorChunkTrim");
    },
  };
}
