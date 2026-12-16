import { activeEpistemic, protectsSecret } from "./epistemic";
import type { EpistemicEntry, LedgerView, MemoryEntry } from "./types";
import { contentWords, restatesWords, RESTATE_MIN_SHARED_WORDS } from "./words";

export interface HeldSecret {
  entryId?: string;
  phrasings: Set<string>[];
  knowers: Set<string>;
  onlyFrom: Set<string> | null;
  hiddenFrom: string[];
}

const EVERYONE = /^(?:everyone|everybody|all|the others|others)$/i;

const normalize = (name: string): string => name.trim().toLowerCase();

const stripNames = (text: string, names: ReadonlySet<string>): Set<string> => new Set([...contentWords(text)].filter((word) => !names.has(word)));

const shownNames = (names: string): string[] => names.split(/,|\band\b/i).map((name) => name.trim()).filter((name) => name !== "" && !EVERYONE.test(name));

const people = (names: string): string[] => shownNames(names).map(normalize);

const targets = (entry: EpistemicEntry): string[] => people(entry.hiddenFrom ?? "");

export interface SecretDisclosure {
  entryId: string;
  names: readonly string[];
}

export function heldSecrets(epistemic: readonly EpistemicEntry[], names: readonly string[], disclosures: readonly SecretDisclosure[] = [],
  omniscient: readonly (readonly string[])[] = []): HeldSecret[] {
  const active = activeEpistemic([...epistemic]);
  const protecting = epistemic.filter(protectsSecret);
  const named = new Set([...names, ...active.map((entry) => entry.subject), ...protecting.map((entry) => entry.subject)].flatMap((name) => [...contentWords(name)]));
  return protecting.flatMap((secret) => {
    const words = stripNames(secret.content, named);
    if (words.size < RESTATE_MIN_SHARED_WORDS) return [];
    const disclosed = disclosures.filter((entry) => entry.entryId === secret.id).flatMap((entry) => entry.names.map(normalize));
    const barred = new Set(secret.tag === "hiding" ? targets(secret) : [normalize(secret.subject)]);
    const echoes = active.filter((entry) => entry !== secret && entry.tag !== "unaware" && !barred.has(normalize(entry.subject))
      && restatesWords(words, stripNames(entry.content, named)));
    const knowers = new Set(echoes.map((entry) => normalize(entry.subject)));
    if (secret.tag === "hiding") [normalize(secret.subject), ...people(secret.subject), ...disclosed].forEach((name) => knowers.add(name));
    if (secret.tag === "hiding") omniscient.map((member) => member.map(normalize)).filter((member) => !member.some((name) => barred.has(name)))
      .forEach((member) => member.forEach((name) => knowers.add(name)));
    const phrasings = [words, ...echoes.map((entry) => stripNames(entry.content, named)).filter((echo) => echo.size >= RESTATE_MIN_SHARED_WORDS)];
    const onlyFrom = secret.tag === "unaware" ? new Set([...barred].filter((name) => !disclosed.includes(name))) : null;
    const hiddenFrom = secret.tag === "hiding" ? shownNames(secret.hiddenFrom ?? "") : [secret.subject.trim()];
    return [{ entryId: secret.id, phrasings, knowers, onlyFrom, hiddenFrom }];
  });
}

const allowed = (secret: HeldSecret, names: readonly string[]): boolean =>
  (secret.onlyFrom
    ? names.length > 0 && !names.some((name) => secret.onlyFrom?.has(name))
    : names.some((name) => secret.knowers.has(name)));

export const NARRATOR_KEEPS = "Some of what you know is kept from";

export const narratorKeepsLine = (secrets: readonly HeldSecret[], member: readonly string[]): string => {
  const names = member.map(normalize);
  const held = secrets.filter((secret) => allowed(secret, names) && !secret.hiddenFrom.some((name) => names.includes(normalize(name))));
  if (!held.length) return "";
  const kept = [...new Map(held.flatMap((secret) => secret.hiddenFrom).map((name) => [normalize(name), name] as const)).values()];
  const listed = kept.length < 3 ? kept.join(" and ") : `${kept.slice(0, -1).join(", ")} and ${kept.at(-1)}`;
  return `${NARRATOR_KEEPS} ${kept.length ? listed : "some of the cast"}: use it, but never reveal it in narration in front of them.`;
};

export type SecretAudience = "knows" | "kept-out" | "not-told";

export const secretAudience = (secret: HeldSecret, entry: EpistemicEntry | undefined, member: readonly string[]): SecretAudience => {
  const names = member.map(normalize);
  if (allowed(secret, names)) return "knows";
  const named = secret.onlyFrom ? [...secret.onlyFrom] : entry ? targets(entry) : [];
  return names.some((name) => named.includes(name)) ? "kept-out" : "not-told";
};

export const keptFrom = (text: string, secrets: readonly HeldSecret[], member: readonly string[] | null): boolean => {
  const names = member?.map(normalize) ?? [];
  const words = contentWords(text);
  return secrets.some((secret) => !allowed(secret, names) && secret.phrasings.some((phrasing) => restatesWords(phrasing, words)));
};

const SENTENCE_BREAK = /(?<=[.!?]["')\]]?)\s+|\n+/;

const sentencesOf = (text: string): string[] => text.split(SENTENCE_BREAK).map((sentence) => sentence.trim()).filter(Boolean);

const redacted = (text: string, secrets: readonly HeldSecret[], member: readonly string[] | null): string | null => {
  const sentences = sentencesOf(text);
  const shown = sentences.filter((sentence) => !keptFrom(sentence, secrets, member));
  const joined = shown.join(" ");
  return shown.length && shown.length < sentences.length && !keptFrom(joined, secrets, member) ? joined : null;
};

export const withoutSecrets = (text: string, secrets: readonly HeldSecret[], member: readonly string[] | null): string =>
  (secrets.length && keptFrom(text, secrets, member) ? redacted(text, secrets, member) ?? "" : text);

export const withoutSecretLines = (text: string, secrets: readonly HeldSecret[], member: readonly string[] | null): string => {
  if (!secrets.length) return text;
  return text.split("\n").flatMap((line) => {
    if (!line.trim()) return [line];
    const shown = withoutSecrets(line, secrets, member);
    return shown ? [shown] : [];
  }).join("\n");
};

export const shownRows = <T extends { text: string }>(rows: readonly T[], resting: (text: string) => string): T[] => rows.flatMap((row) => {
  const text = resting(row.text);
  return text ? [text === row.text ? row : { ...row, text }] : [];
});

export const playerRows = <T extends { text: string }>(rows: T[], shared?: (rows: T[]) => T[], resting?: (text: string) => string): T[] =>
  shownRows(shared ? shared(rows) : rows, resting ?? ((text) => text));

export const shownMemory = (memory: { entries: MemoryEntry[]; settings?: { enabled?: boolean } }, shared?: (rows: MemoryEntry[]) => MemoryEntry[],
  resting?: (text: string) => string): MemoryEntry[] => (memory.settings?.enabled === false ? [] : playerRows(memory.entries, shared, resting));

export const withWithheld = (original: string, shown: string, edited: string): string => {
  if (shown === original) return edited;
  const kept = new Set(sentencesOf(shown));
  return [edited.trim(), ...sentencesOf(original).filter((sentence) => !kept.has(sentence))].filter(Boolean).join(" ");
};

export interface SharedTierView {
  entries: MemoryEntry[];
  withheld: Set<string>;
}

export function sharedTierView(entries: MemoryEntry[], secrets: readonly HeldSecret[], member: readonly string[] | null): SharedTierView {
  const withheld = new Set<string>();
  if (!secrets.length) return { entries, withheld };
  const shown = entries.map((entry) => {
    if (!keptFrom(entry.text, secrets, member)) return entry;
    const text = redacted(entry.text, secrets, member);
    if (text === null) withheld.add(entry.id);
    return text === null ? entry : { ...entry, text };
  });
  return { entries: shown, withheld };
}

export function withheldEntryIds(entries: readonly MemoryEntry[], secrets: readonly HeldSecret[], member: readonly string[] | null): Set<string> {
  return new Set(secrets.length ? entries.filter((entry) => keptFrom(entry.text, secrets, member)).map((entry) => entry.id) : []);
}

export function ledgerWithoutSecrets(rows: LedgerView[], secrets: readonly HeldSecret[], member: readonly string[] | null): LedgerView[] {
  return secrets.length ? rows.filter((row) => !keptFrom(`${row.field} ${row.value}`, secrets, member)) : rows;
}
