import type { RosterMember } from "@engine/index";
import { getGlobalSettings } from "@runtime/settingsStore";
import { spriteCast } from "@services/stHost/sprites";
import { artworkFreshness } from "../sprites/visualHost";
import { staleArtworkFor } from "./artworkGate";
import type { AutomaticRoute } from "./settings";

export const checkArtwork = (roster: RosterMember[], route: AutomaticRoute, turn: string, signal: AbortSignal) =>
  staleArtworkFor({ roster, route, turn, signal, cast: spriteCast().members, sources: getGlobalSettings().sprites.visualSources, freshness: artworkFreshness });
