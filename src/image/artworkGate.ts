import type { RosterMember } from "@engine/index";
import type { VisualManifest, VisualSources } from "../sprites/visualSources";
import type { VisualFreshness } from "../sprites/visualFreshness";
import { publishStaleArtwork } from "@runtime/artworkHealth";
import { isNarratorMember } from "./cast";
import type { AutomaticRoute } from "./settings";

export interface ArtworkGateInput {
  roster: RosterMember[] | null; route: AutomaticRoute; turn: string; signal: AbortSignal;
  cast: Array<{ name: string; folder: string }>; sources: VisualSources; freshness: Pick<VisualFreshness, "stale">;
}

export const pictureTurn = (chatId: string, messages: ReadonlyArray<{ is_user?: boolean }>): string => `${chatId}:${messages.filter((row) => row.is_user).length}`;

export function pictureSources(roster: RosterMember[], cast: ArtworkGateInput["cast"], sources: VisualSources): VisualManifest[] {
  return roster.flatMap((member) => {
    if (isNarratorMember(member)) return [];
    const folder = cast.find((row) => row.name === (member.name ?? member.id))?.folder;
    const source = folder ? sources[folder] : undefined;
    return source ? [source] : [];
  });
}

export async function staleArtworkFor(input: ArtworkGateInput): Promise<{ stale: string[]; changed: boolean }> {
  if (!input.roster || input.route === "sdxl") return { stale: [], changed: false };
  const sources = pictureSources(input.roster, input.cast, input.sources);
  if (!sources.length) return { stale: [], changed: false };
  const found = await input.freshness.stale(sources, input.turn, input.signal).catch(() => null);
  if (!found) return { stale: [], changed: false };
  return { stale: found.map((source) => source.character), changed: publishStaleArtwork(sources, found) };
}
