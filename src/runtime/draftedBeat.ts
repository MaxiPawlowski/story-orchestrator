export type DraftedId = number | [number];

export interface DraftedBeatDeps {
  prepare: (id: DraftedId) => Promise<boolean>;
  apply: (id: DraftedId) => void;
}

const sameDraft = (a: DraftedId | null, b: DraftedId) => a !== null && JSON.stringify(a) === JSON.stringify(b);

export class DraftedBeat {
  private pending: Promise<void> | null = null;
  private current: DraftedId | null = null;
  private waiting: DraftedId | null = null;

  constructor(private readonly deps: DraftedBeatDeps) {}

  drafted(id: DraftedId, prepare: boolean): void {
    this.current = id;
    this.pending = null;
    this.waiting = prepare ? id : null;
    this.deps.apply(id);
  }

  decided(speaks: boolean): Promise<void> {
    const id = this.waiting;
    this.waiting = null;
    if (!speaks || id === null) {
      this.pending = null;
      return Promise.resolve();
    }
    this.pending = this.deps.prepare(id).catch(() => false).then((prepared) => {
      if (prepared && sameDraft(this.current, id)) this.deps.apply(id);
    });
    return this.settle();
  }

  async settle(): Promise<void> {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    await pending;
  }

  hasPending(): boolean {
    return this.pending !== null;
  }
}
