import type { EngineState } from "@engine/index";
import type { ChapterRecord } from "@memory/types";
import type { DerivedRecord } from "@memory/derived";
import type { PromptHost } from "./hostPorts";
import type { MemoryCoordinator, MemoryCoordinatorDeps } from "./coordinators/memoryCoordinator";
import type { ChapterSeal } from "./chapterSeal";
import type { SealTarget } from "./chapters";
import type { MemoryRuntimeState } from "./types";

type ChapterKit = typeof import("./chapterKit");
type CompactionMeter = import("./compactHistory").CompactionMeter;

export interface ChapterHost {
  coordinator: MemoryCoordinator;
  deps: MemoryCoordinatorDeps;
  memory: () => MemoryRuntimeState;
  patch: (next: Partial<MemoryRuntimeState>) => void;
  record: (input: Omit<DerivedRecord, "id" | "boundary" | "messageId"> & { messageId?: number }) => void;
  save: () => Promise<void>;
}

let kit: ChapterKit | null = null;

export const chapterKit = (): ChapterKit | null => kit;

export const loadChapterKit = async (): Promise<ChapterKit> => (kit ??= await import("./chapterKit"));

export const storyEnded = (records: readonly ChapterRecord[] = []): boolean => records.some((record) => record.final);

export interface SealAt {
  boundary: number;
  messageId: number;
  pathLength: number;
  path: string[];
  activeCheckpointId: string;
  blackboard: Record<string, unknown>;
}

export const sealAtState = (state: EngineState, override: Partial<SealAt> = {}): SealAt => ({
  boundary: state.boundary, messageId: state.lastMessageId, pathLength: state.visitedPath.length, path: [...state.visitedPath],
  activeCheckpointId: state.activeCheckpointId, blackboard: { ...state.blackboard.values }, ...override,
});

// The main entry holds only this door: the trigger, the story-so-far block, the fold, the bridge note
// and the dossiers live in the chapter kit (loaded at startup), the seal pass in its own chunk.
export class ChapterPort {
  private unit: Promise<ChapterSeal> | null = null;
  carried: string | null = null;
  bridgeHeld = false;
  recalled = false;
  recallBand: { key: string; band: Map<string, number> | null } | null = null;
  recallIndex: import("./recallIndex").RecallIndex | null = null;
  compactedTo: number | null = null;
  private visible: { chatId: string | null; from: number | null } | null = null;
  compactMeter: CompactionMeter | null = null;

  constructor(readonly host: ChapterHost) {}

  private load(): Promise<ChapterSeal> {
    return (this.unit ??= import("./chapterSeal").then(({ ChapterSeal: Unit, sealDeps }) => new Unit(sealDeps(this.host))));
  }

  records(): ChapterRecord[] { return this.host.memory().chapters ?? []; }
  inject(prompt: PromptHost, on: boolean): Map<string, string> { return kit?.inject(this, prompt, on) ?? new Map(); }
  storySoFar(): string { return kit?.storySoFar(this.host) ?? ""; }
  due(): SealTarget | null { return kit?.due(this.host) ?? null; }
  fold(rows: Array<{ extra?: unknown }>, type: unknown, live: readonly unknown[]) { return kit?.fold(this.host, rows, type, live) ?? null; }
  compact(rows: Array<{ extra?: unknown }>, type: unknown, live: readonly unknown[], contextTokens: number, readEnd: number | null, head: number | null = null) {
    const outcome = kit?.compact(this, rows, type, live, contextTokens, readEnd, head) ?? null;
    const from = kit?.firstVisible(rows, type, live);
    const chatId = this.host.deps.hosts.chat.chatId();
    if (from !== undefined && (from !== this.visible?.from || chatId !== this.visible.chatId)) {
      this.visible = { chatId, from };
      this.host.coordinator.updateInjection();
    }
    return outcome;
  }
  visibleFrom(chatId: string | null): number | null { return this.visible && this.visible.chatId === chatId ? this.visible.from : null; }
  async primeCompaction(rows: Array<{ extra?: unknown }>, type: unknown, contextTokens: number, head: number | null = null): Promise<number> {
    return kit ? kit.primeCompaction(this, rows, type, contextTokens, head) : 0;
  }
  carryBridge(type: unknown) { kit?.carryBridge(this, type); }
  restoreBridge() { kit?.restoreBridge(this); }
  async recall(chat: readonly unknown[], type: unknown): Promise<number> { return kit ? kit.recall(this, chat, type) : 0; }
  async showPreviously() { return (await loadChapterKit()).showPreviously(this); }
  commitBridge(rendered: boolean) { kit?.commitBridge(this, rendered); }
  async seal(target: SealTarget, at: SealAt) { return (await this.load()).seal(target, at); }
  async sealNow() { return (await this.load()).sealNow(); }
  async unseal(recordId: string) { return (await this.load()).unseal(recordId); }
  async reseal(recordId: string) { return (await this.load()).reseal(recordId); }
  async editSummary(recordId: string, summary: string, short?: string) { return (await this.load()).editSummary(recordId, summary, short); }
}
