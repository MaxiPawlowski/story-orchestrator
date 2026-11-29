export type BusyKind = "setup" | "model" | "image" | "sprite" | "action" | "notice";

export interface BusyJob {
  kind: BusyKind;
  chatId: string | null;
  startedAt: number;
  completed?: number;
  total?: number;
  waiting?: boolean;
  note?: string;
  until?: number;
}

export const NOTICE_MS = 20_000;

export class BusyWork {
  private jobs = new Set<BusyJob>();
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private chat: () => string | null = () => null;
  attach(chat: () => string | null): () => void {
    this.chat = chat;
    return () => { if (this.chat === chat) this.chat = () => null; };
  }
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private notify() { this.listeners.forEach((listener) => listener()); }
  private settle() {
    const now = Date.now();
    for (const job of this.jobs) if (job.until !== undefined && job.until <= now) this.jobs.delete(job);
    if (!this.jobs.size && this.timer) { clearInterval(this.timer); this.timer = null; }
  }
  private tick() {
    if (!this.timer) this.timer = setInterval(() => { this.settle(); this.notify(); }, 1000);
  }
  begin(kind: BusyKind, chatId: string | null, total?: number) {
    const job: BusyJob = { kind, chatId: chatId ?? this.chat(), startedAt: Date.now(), ...(total === undefined ? {} : { total, completed: 0 }) };
    if (kind === "image") for (const old of this.jobs) if (old.kind === "notice" && old.chatId === job.chatId) this.jobs.delete(old);
    this.jobs.add(job);
    this.tick();
    this.notify();
    return {
      progress: (completed: number) => { if (this.jobs.has(job)) { job.completed = completed; this.notify(); } },
      waiting: (on: boolean) => {
        if (!this.jobs.has(job) || Boolean(job.waiting) === on) return;
        if (on) job.waiting = true; else delete job.waiting;
        this.notify();
      },
      end: (note?: string) => {
        if (!this.jobs.delete(job)) return;
        if (note) { this.jobs.add({ kind: "notice", chatId: job.chatId, startedAt: Date.now(), note, until: Date.now() + NOTICE_MS }); this.tick(); }
        this.settle();
        this.notify();
      },
    };
  }
  view(chatId: string | null): BusyJob[] {
    const now = Date.now();
    return [...this.jobs].filter((job) => job.chatId === chatId && (job.until === undefined || job.until > now)).map((job) => ({ ...job }));
  }
}

export const busyWork = new BusyWork();
