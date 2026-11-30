import type { VisualManifest } from "../sprites/visualSources";

export const sourceRevision = (source: VisualManifest): string => JSON.stringify([source.character, source.id, source.revision,
  source.card.path, source.card.sha256, source.base.path, source.base.sha256, source.bust.path, source.bust.sha256]);

let stale: string[] = [];

export function publishStaleArtwork(checked: VisualManifest[], found: VisualManifest[]): boolean {
  const checkedNames = new Set(checked.map((source) => source.character));
  const next = [...new Set([...stale.filter((name) => !checkedNames.has(name)), ...found.map((source) => source.character)])].sort();
  const changed = JSON.stringify(next) !== JSON.stringify(stale);
  stale = next;
  return changed;
}

export const forgetStaleArtwork = (character: string): void => { stale = stale.filter((name) => name !== character); };

export const staleArtwork = (): string[] => stale;
