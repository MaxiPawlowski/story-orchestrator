import type { NormalizedStory } from "@engine/index";
import { buildNameIndex, withRows, type NameIndex, type NameSourceRow } from "@memory/index";
import type { LoreOverlayRow } from "@stagecraft/overlayRow";
import { getCharacters, getPlayerName, loadScanLorebook } from "@services/STAPI";
import { isRecord } from "@utils/guards";
import { log } from "@utils/log";
import { fnv1a } from "@utils/fnv";
import { storyLoreBooks } from "./storyLore";
import { setTruthIndex } from "./truthCache";

const CARD_FIELDS = ["name", "description", "personality", "scenario", "first_mes", "mes_example"] as const;

const stringsOf = (value: unknown, out: string[]): string[] => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => stringsOf(item, out));
  else if (isRecord(value)) Object.values(value).forEach((item) => stringsOf(item, out));
  return out;
};

const cardTexts = (story: NormalizedStory): string[] => {
  const cast = new Set(story.roster.map((member) => (member.name ?? member.id).trim().toLowerCase()));
  return getCharacters().filter((card) => typeof card.name === "string" && cast.has(card.name.trim().toLowerCase()))
    .flatMap((card) => CARD_FIELDS.map((field) => card[field]).filter((text): text is string => typeof text === "string"));
};

const loreTexts = async (raw: unknown): Promise<string[]> => {
  const books = await Promise.all(storyLoreBooks(raw).map((name) => loadScanLorebook(name)));
  return books.flatMap((book) => (book?.entries ?? []).flatMap((entry) => [
    typeof entry.comment === "string" ? entry.comment : "",
    ...stringsOf(entry.key, []),
    ...stringsOf(entry.keysecondary, []),
    entry.content,
  ]));
};

const chatSources = (rows: readonly unknown[], to: number): NameSourceRow[] => rows.slice(0, Math.max(0, to + 1)).flatMap((row) =>
  isRecord(row) && typeof row.mes === "string" ? [{ text: row.mes, user: row.is_user === true && row.is_system !== true }] : []);

const overlayTexts = (rows: readonly LoreOverlayRow[]): string[] => rows.flatMap((row) => [row.comment, row.content, ...(row.keys ?? [])]);

let authoredCache: { key: string; index: NameIndex } | null = null;

const authoredIndex = (authored: readonly string[]): NameIndex => {
  const key = fnv1a(authored.join("\u0000"));
  if (authoredCache?.key !== key) authoredCache = { key, index: buildNameIndex(authored, []) };
  return authoredCache.index;
};

export async function readNameIndex(raw: unknown, story: NormalizedStory | null, rows: readonly unknown[], to: number,
  overlay: readonly LoreOverlayRow[] = [], chatId: string | null = null): Promise<NameIndex | null> {
  if (!story || !raw) return null;
  try {
    const authored = [...stringsOf(raw, []), ...cardTexts(story), getPlayerName(), ...(await loreTexts(raw)), ...overlayTexts(overlay)];
    const index = withRows(authoredIndex(authored), chatSources(rows, to));
    if (chatId) setTruthIndex(chatId, story.id ?? story.title, index);
    return index;
  } catch (error) {
    log.warn("the story's name sources could not be read; new memory rows are not checked for made-up names", error);
    return null;
  }
}
