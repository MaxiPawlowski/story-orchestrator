import type { RuntimeManager } from "@runtime/runtimeManager";
import { getGlobalSettings } from "@runtime/settingsStore";
import { traceLog } from "@runtime/traceLog";
import { spriteCast } from "@services/stHost/sprites";
import { imageChat } from "@services/stHost/image";
import { artworkFreshness } from "../sprites/visualHost";
import { pictureTurn, staleArtworkFor } from "./artworkGate";
import type { AutomaticRoute } from "./settings";

export const STALE_ARTWORK_SKIP = "No picture was planned: prepared artwork changed after its presentation was accepted. Review presentation again for";

export async function artworkSkip(manager: Pick<RuntimeManager, "getStory"> & { touch?: () => void }, route: AutomaticRoute, signal: AbortSignal,
  report: (note: string) => void): Promise<boolean> {
  const roster = manager.getStory()?.roster, chat = imageChat();
  if (!roster?.length || !chat || route === "sdxl") return false;
  const result = await staleArtworkFor({ roster, route, turn: pictureTurn(chat.id, chat.messages), signal, cast: spriteCast().members,
    sources: getGlobalSettings().sprites.visualSources, freshness: artworkFreshness });
  if (result.changed) manager.touch?.();
  if (!result.stale.length) return false;
  traceLog.begin({ kind: "image", name: "picture", startedAt: Date.now(), chatId: chat.id }).end({ outcome: "skipped" });
  report(`${STALE_ARTWORK_SKIP} ${result.stale.join(", ")}.`);
  return true;
}
