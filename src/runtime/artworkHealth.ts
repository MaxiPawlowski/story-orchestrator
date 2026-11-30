import type { VisualManifest, VisualSources } from "../sprites/visualSources";

export const sourceRevision = (source: VisualManifest): string => JSON.stringify([source.character, source.id, source.revision,
  source.card.path, source.card.sha256, source.base.path, source.base.sha256, source.bust.path, source.bust.sha256]);

let stale = new Map<string, string>();

export function publishStaleArtwork(checked: VisualManifest[], found: VisualManifest[]): boolean {
  const next = new Map(stale);
  for (const source of checked) next.delete(source.character);
  for (const source of found) next.set(source.character, sourceRevision(source));
  const changed = JSON.stringify([...next]) !== JSON.stringify([...stale]);
  stale = next;
  return changed;
}

export const staleArtworkIn = (sources: VisualSources): string[] => (stale.size
  ? [...stale].filter(([name, revision]) => sources[name] && sourceRevision(sources[name]) === revision).map(([name]) => name).sort()
  : []);
