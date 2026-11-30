import type { VisualManifest } from "./visualSources";
import { sourceRevision } from "@runtime/artworkHealth";

export type FreshCheck = (source: VisualManifest, signal: AbortSignal) => Promise<boolean>;
export const FRESHNESS_MEMORY = 64;

export class VisualFreshness {
  private readonly checked = new Map<string, { turn: string; fresh: Promise<boolean> }>();
  constructor(private readonly fresh: FreshCheck) {}
  async stale(sources: VisualManifest[], turn: string, signal: AbortSignal): Promise<VisualManifest[]> {
    const answers = await Promise.all(sources.map((source) => this.answer(source, turn, signal)));
    return sources.filter((_, index) => !answers[index]);
  }
  private answer(source: VisualManifest, turn: string, signal: AbortSignal): Promise<boolean> {
    const key = sourceRevision(source), known = this.checked.get(key);
    if (known?.turn === turn) return known.fresh;
    const fresh: Promise<boolean> = this.fresh(source, signal).catch((error: unknown) => {
      if (!signal.aborted) return false;
      if (this.checked.get(key)?.fresh === fresh) this.checked.delete(key);
      throw error;
    });
    this.checked.delete(key);
    this.checked.set(key, { turn, fresh });
    while (this.checked.size > FRESHNESS_MEMORY) this.checked.delete(this.checked.keys().next().value as string);
    return fresh;
  }
}
