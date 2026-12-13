import { agencyForCheckpoint } from "@engine/index";
import { beatOutcome, takeBeat, type BeatPorts } from "@memory/innerRender";
import { getSteeringHint } from "@pacing/index";
import { InnerCoordinator, type InnerCoordinatorDeps } from "./coordinators/innerCoordinator";
import type { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import type { PacingCoordinator } from "./coordinators/pacingCoordinator";
import type { ManagerPort } from "./managerWiring";
import { spikeSeams } from "./spikeSeams";
import { withoutStaleReasoning } from "./reasoningRevision";
import { activeSpeakerId, enabledCharacterIds, nameForRosterId } from "./roster";

export interface InnerBeatHostDeps extends InnerCoordinatorDeps {
  enabled: () => boolean;
  harvest?: () => boolean;
  personas?: () => string[];
  memberName: (rosterId: string) => string;
}

export interface InnerBeatHost {
  run: () => Promise<number>;
  playerLine: () => Promise<number>;
  prepare: (rosterId: string) => Promise<void>;
  beatFor: (rosterId: string) => string;
}

export const INNER_DRAFT_WAIT_MS = 25000;

const within = async (work: Promise<unknown>, ms: number): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([work.catch(() => undefined), new Promise<void>((resolve) => { timer = setTimeout(resolve, ms); })]);
  clearTimeout(timer);
};

const carryFor = (deps: InnerBeatHostDeps, rosterId: string) => {
  if (!spikeSeams.carry || deps.harvest?.() !== true) return null;
  const rows = withoutStaleReasoning(deps.chatRows());
  const started = deps.getState()?.checkpointStartedMessageId ?? -1;
  return spikeSeams.carry({ rosterId, name: deps.memberName(rosterId), rows, players: deps.personas?.() ?? [], from: Math.max(0, started + 1) });
};

const ports = (deps: InnerBeatHostDeps): BeatPorts => ({
  beats: deps.getBeats() ?? [], chatId: deps.chatId() ?? "", checkpointId: deps.getState()?.activeCheckpointId ?? null, rows: deps.chatRows(), setBeats: deps.setBeats,
});

const STALE_NOTE = "built before the player's newest line, in another checkpoint or another chat";
const LATE_NOTE = `still being written after ${INNER_DRAFT_WAIT_MS / 1000} s; it serves the next swipe`;

const journalOutcome = (deps: InnerBeatHostDeps, coordinator: InnerCoordinator, rosterId: string): void => {
  const name = deps.memberName(rosterId);
  const outcome = beatOutcome(rosterId, ports(deps));
  if (outcome.kind === "fresh") {
    deps.journal(`Inner beat used for ${name}`);
    return;
  }
  if (coordinator.building(rosterId)) deps.journal(`Inner beat late for ${name}`, LATE_NOTE);
  else if (outcome.kind === "stale") deps.journal(`Inner beat stale for ${name}`, STALE_NOTE);
  else deps.journal(`No inner beat for ${name}`);
  const carry = carryFor(deps, rosterId);
  if (carry?.line) deps.journal(`Inner thought carried for ${name}`, `from message ${String(carry.messageId)}`);
  else if (carry && carry.reason !== "off") deps.journal(`No thought to carry for ${name}`, carry.reason);
};

export function createInnerBeatHost(deps: InnerBeatHostDeps): InnerBeatHost {
  const coordinator = new InnerCoordinator(deps);
  const live = () => deps.enabled() && deps.group();
  return {
    run: () => coordinator.run(),
    playerLine: () => (live() ? coordinator.playerLine() : Promise.resolve(0)),
    prepare: async (rosterId) => {
      if (!live()) return;
      await within(coordinator.ensureFor(rosterId), INNER_DRAFT_WAIT_MS);
      journalOutcome(deps, coordinator, rosterId);
    },
    beatFor: (rosterId) => (deps.enabled() ? takeBeat(rosterId, ports(deps)) || carryFor(deps, rosterId)?.line || "" : ""),
  };
}

export function innerBeatHostFor(port: ManagerPort, memory: MemoryCoordinator, pacing: PacingCoordinator, waitOnce: () => boolean = () => false): InnerBeatHost {
  const { view, lifecycle } = port;
  return createInnerBeatHost({
    ...view,
    ...lifecycle,
    enabled: () => port.extras().memory.settings.innerBeat === true,
    harvest: () => port.extras().memory.settings.harvestReasoning === true,
    personas: () => view.getStory()?.requirements?.personas ?? [],
    fanOut: () => port.extras().memory.settings.innerFanOut ?? "lead",
    waitOnce,
    decisiveAct: () => pacing.decisiveOn(),
    chatId: () => view.hosts.chat.chatId(),
    chatRows: () => view.hosts.chat.chatRows(),
    window: (from, to) => view.hosts.chat.chatWindow(from, to).messages,
    group: () => Boolean(view.hosts.roster.getActiveGroup()),
    enabledIds: () => enabledCharacterIds(view.getStory(), view.hosts.roster),
    lastSpeaker: () => activeSpeakerId(view.getStory(), view.hosts.roster),
    memberName: (rosterId) => nameForRosterId(view.getStory(), rosterId),
    privateRows: (rosterId) => memory.injector.memberPrivateBlock(rosterId),
    steering: () => getSteeringHint(port.extras().tension.smoothed, pacing.expectedTension(), undefined,
      agencyForCheckpoint(view.getStory(), view.getState()?.activeCheckpointId ?? null))?.text ?? "",
    getBeats: () => port.extras().memory.innerBeats,
    setBeats: (next) => { port.extras().memory = { ...port.extras().memory, innerBeats: next }; },
    journal: (summary, note) => port.journal("status", summary, note),
  });
}
