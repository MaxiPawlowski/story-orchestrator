import type { NormalizedStory, RosterMember } from "@engine/index";
import { windowOf } from "@extraction/chatRows";
import type { ChatMessageWindowEntry } from "@extraction/types";
import { knownNameCheck, unknownNames, stampUnsourced, standsEstablished, type LineOrigin, type MemoryEntry, type NameIndex, type PlayerLine } from "@memory/index";
import { truthIndexFor } from "./truthCache";

const folded = (name: string): string => name.trim().toLowerCase();

export const narratorNames = (roster: readonly RosterMember[]): Set<string> => new Set(roster.filter((member) => member.view === "omniscient")
  .flatMap((member) => [member.id, member.name ?? "", ...(member.aliases ?? [])].map(folded).filter(Boolean)));

export function lineOrigin(messages: readonly ChatMessageWindowEntry[], messageId: number, narrators: ReadonlySet<string>): LineOrigin | undefined {
  const message = messages.find((entry) => entry.messageId === messageId);
  if (!message) return undefined;
  if (message.isUser) return "player";
  return narrators.has(folded(message.speaker)) ? "narrator" : "member";
}

export interface TruthWindow {
  messages: ChatMessageWindowEntry[];
  players: PlayerLine[];
}

export function truthWindow(rows: readonly unknown[], window: { from: number; to: number }): TruthWindow {
  const messages = windowOf([...rows], window.from, window.to).messages;
  return { messages, players: messages.filter((message) => message.isUser).map((message) => ({ messageId: message.messageId, text: message.text })) };
}

export function stampTruth(entries: MemoryEntry[], window: TruthWindow, roster: readonly RosterMember[], index: NameIndex | null | undefined): MemoryEntry[] {
  const narrators = narratorNames(roster);
  const origins = entries.map((entry) => {
    const origin = typeof entry.messageId === "number" && !entry.unanchored ? lineOrigin(window.messages, entry.messageId, narrators) : undefined;
    return origin && entry.provenance ? { ...entry, provenance: { ...entry.provenance, origin } } : entry;
  });
  return index ? stampUnsourced(origins, index) : origins;
}

export interface TruthMemory {
  entries: readonly MemoryEntry[];
  settings: { truthAuthority?: boolean };
}

export function directorTruth(story: NormalizedStory | null, memory: TruthMemory, canon: string, chatId: string | null): ((texts: readonly string[]) => string[]) | null {
  if (!story || memory.settings.truthAuthority === false) return null;
  const index = truthIndexFor(chatId, story.id ?? story.title);
  if (!index) return null;
  const played = story.checkpoints.flatMap((checkpoint) => [checkpoint.name ?? "", checkpoint.objective ?? "", checkpoint.player_name ?? ""]);
  const known = knownNameCheck(index, [canon, ...memory.entries.filter(standsEstablished).map((entry) => entry.text), ...played]);
  return (texts) => unknownNames(texts, known);
}

export interface TruthSources {
  rows: () => readonly unknown[];
  roster: readonly RosterMember[];
  on: boolean;
  nameSources?: (rows: readonly unknown[], to: number) => Promise<NameIndex | null>;
}

export async function truthStamped(entries: MemoryEntry[], window: { from: number; to: number }, sources: TruthSources | undefined,
): Promise<{ kept: MemoryEntry[]; players: PlayerLine[] }> {
  if (!sources) return { kept: entries, players: [] };
  const rows = sources.rows();
  const truth = truthWindow(rows, window);
  const index = entries.length && sources.on ? await sources.nameSources?.(rows, window.to) : null;
  return { kept: stampTruth(entries, truth, sources.roster, index), players: sources.on ? truth.players : [] };
}
