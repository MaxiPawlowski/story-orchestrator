import type { HeldSecret, MemoryEntry } from "@memory/index";

const LINE_CAP = 2000;

export const sameKey = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((value, index) => Object.is(value, b[index]));

export class RestingMemo {
  private key: readonly unknown[] | null = null;
  private held: HeldSecret[] = [];
  private owner: readonly HeldSecret[] | null = null;
  private readonly lineCache = new Map<string, string>();
  private readonly textCache = new Map<string, string>();
  private rows: { key: readonly unknown[]; value: MemoryEntry[] } | null = null;

  secrets(key: readonly unknown[], build: () => HeldSecret[]): HeldSecret[] {
    if (this.key && sameKey(this.key, key)) return this.held;
    this.key = key;
    this.held = build();
    return this.held;
  }

  lines(secrets: readonly HeldSecret[], text: string, build: () => string): string {
    return this.remember(this.own(secrets).lineCache, text, build);
  }

  text(secrets: readonly HeldSecret[], text: string, build: () => string): string {
    return this.remember(this.own(secrets).textCache, text, build);
  }

  entries(key: readonly unknown[], build: () => MemoryEntry[]): MemoryEntry[] {
    if (this.rows && sameKey(this.rows.key, key)) return this.rows.value;
    this.rows = { key, value: build() };
    return this.rows.value;
  }

  private own(secrets: readonly HeldSecret[]): this {
    if (this.owner !== secrets) {
      this.owner = secrets;
      this.lineCache.clear();
      this.textCache.clear();
    }
    return this;
  }

  private remember(cache: Map<string, string>, text: string, build: () => string): string {
    const hit = cache.get(text);
    if (hit !== undefined) return hit;
    if (cache.size >= LINE_CAP) cache.clear();
    const value = build();
    cache.set(text, value);
    return value;
  }
}
