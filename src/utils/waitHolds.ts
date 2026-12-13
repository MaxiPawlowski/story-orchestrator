export type WaitHoldKind = "image" | "judge" | "gpu";

export interface WaitHold {
  kind: WaitHoldKind;
  since: number;
  note?: string;
}

export interface WaitHoldsView {
  holds: readonly WaitHold[];
  queued: number;
}

export class WaitHolds {
  private holds = new Set<WaitHold>();
  private queued = 0;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private notify() { this.listeners.forEach((listener) => listener()); }

  hold(kind: WaitHoldKind, note?: string, now = Date.now()): () => void {
    const held: WaitHold = { kind, since: now, ...(note ? { note } : {}) };
    this.holds.add(held);
    this.notify();
    return () => { if (this.holds.delete(held)) this.notify(); };
  }

  queue(): () => void {
    this.queued += 1;
    this.notify();
    let open = true;
    return () => {
      if (!open) return;
      open = false;
      this.queued -= 1;
      this.notify();
    };
  }

  async during<T>(kind: WaitHoldKind, work: () => Promise<T>, note?: string): Promise<T> {
    const release = this.hold(kind, note);
    try { return await work(); } finally { release(); }
  }

  view(): WaitHoldsView {
    return { holds: [...this.holds].map((held) => ({ ...held })), queued: this.queued };
  }
}

export const waitHolds = new WaitHolds();
