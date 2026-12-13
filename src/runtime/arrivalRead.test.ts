import { nearExits, parseStoryOrThrow } from "@engine/index";
import type { SchedulerJob, SharedReadWindow } from "@extraction/index";
import { ARRIVAL_REASON_PREFIX, ArrivalReads, arrivalArm } from "./arrivalRead";

const story = parseStoryOrThrow({
  id: "arrival", title: "Arrival", description: "",
  qualities: [
    { key: "location", type: "enum", values: ["road", "gate"], source: "extractor", rubric: "Where the party is.", evidence_from: "world" },
    { key: "hailed_guard", type: "bool", source: "extractor", rubric: "The party hailed the guard." },
    { key: "found_track", type: "bool", source: "extractor", rubric: "The party found the track." },
    { key: "made_camp", type: "bool", source: "extractor", rubric: "The party made camp." },
  ],
  checkpoints: [
    { id: "road", name: "Road", objective: "Travel.", type: "anchor", start: true },
    { id: "gate", name: "Gate", objective: "Get in.", type: "anchor" },
    { id: "camp", name: "Camp", objective: "Rest.", type: "anchor" },
  ],
  transitions: [
    { from: "road", to: "gate", priority: 2, gate: { all: [{ q: "hailed_guard", op: "==", v: true }, { q: "location", op: "==", v: "gate" }] } },
    { from: "road", to: "camp", priority: 1, gate: { all: [{ q: "found_track", op: "==", v: true }, { q: "made_camp", op: "==", v: true }] } },
  ],
  roster: [],
});

const rows = [
  { is_user: true, mes: "We set out." }, { is_user: false, mes: "The road bends." },
  { is_user: true, mes: "We walk up to the gate." }, { is_user: false, mes: "The gate looms; a guard steps out." },
];

const readWindow = (from: number, to: number): SharedReadWindow => ({
  from, to, messages: rows.slice(from, to + 1).map((row, offset) => ({ index: from + offset, messageId: from + offset, speaker: row.is_user ? "Player" : "Narrator", text: row.mes, isUser: row.is_user })),
});

const fakeScheduler = () => {
  const jobs: SchedulerJob[] = [];
  return { jobs, schedule: (job: SchedulerJob) => { jobs.push(job); } };
};

const sources = (values: Record<string, unknown>, row: unknown = rows[2]) => ({ chatId: "chat-1", storyId: "arrival", exits: nearExits(story, values, { active: "road" }), row });
const boundary = (lastMessageId: number, activeCheckpointId = "road") => ({ chatId: "chat-1", storyId: "arrival", activeCheckpointId, lastMessageId });

describe("v3.0 88 B5: read on the player's arrival line", () => {
  it("arms on a player line while a near exit waits on a party move, and queues one priority-0 read once a reply answers it", () => {
    const reads = new ArrivalReads();
    const scheduler = fakeScheduler();
    expect(reads.arm(sources({ hailed_guard: true }), 2)).toMatchObject({ from: "road", to: "gate", keys: ["location"], playerMessageId: 2 });
    const early = reads.take(boundary(2), readWindow);
    expect(early).toBeNull();
    expect(reads.peek()).not.toBeNull();
    const job = reads.take(boundary(3), readWindow);
    if (job) scheduler.schedule(job);
    expect(scheduler.jobs).toEqual([{ priority: 0, reason: `${ARRIVAL_REASON_PREFIX}road->gate`, window: readWindow(2, 3) }]);
    expect(reads.peek()).toBeNull();
    expect(reads.take(boundary(3), readWindow)).toBeNull();
  });

  it("does not arm without a party leaf, on an out-of-character line, or without a chat", () => {
    expect(arrivalArm(sources({ found_track: true }), 2)).toBeNull();
    expect(arrivalArm(sources({ hailed_guard: true }, { is_user: true, mes: "(OOC: brb)" }), 2)).toBeNull();
    expect(arrivalArm({ ...sources({ hailed_guard: true }), chatId: null }, 2)).toBeNull();
    expect(arrivalArm(sources({}), 2)).toBeNull();
  });

  it("drops the arm when the story already moved on, the chat changed, or no reply follows the line", () => {
    const moved = new ArrivalReads();
    moved.arm(sources({ hailed_guard: true }), 2);
    expect(moved.take(boundary(3, "gate"), readWindow)).toBeNull();
    const other = new ArrivalReads();
    other.arm(sources({ hailed_guard: true }), 2);
    expect(other.take({ ...boundary(3), chatId: "chat-2" }, readWindow)).toBeNull();
    const silent = new ArrivalReads();
    silent.arm(sources({ hailed_guard: true }), 2);
    expect(silent.take(boundary(3), (from, to) => ({ ...readWindow(from, to), messages: readWindow(from, to).messages.filter((message) => message.isUser) }))).toBeNull();
  });
});
