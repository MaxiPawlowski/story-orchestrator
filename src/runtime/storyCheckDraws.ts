import { unitDraw } from "@engine/chance";
import {
  checkAttempted, checkDiceRolled, checkRolledAt, checkRolledKey, checkRollsNow, checksById, checkWrites, checksAt, pickCost, pushedAt, pushedThisVisit, resolveCheck, valueReader,
  type BoundaryLogEntry, type CheckDegree,
  type DerivedQualityView,
  type NormalizedStory, type PrimitiveValue, type StoryCheck,
} from "@engine/index";
import { isRecord } from "@utils/guards";
import type { ChanceIds } from "./chance";
import type { RollRecord } from "./rolls";

export const CHECK_RECORD_LIMIT = 100;

export type CheckOutcomeWord = "success" | "failure" | CheckDegree;

export interface CheckRecord {
  checkId: string;
  boundary: number;
  messageId: number;
  visit: number;
  draws: number[];
  dropped?: number[];
  modifiers: Array<{ label: string; add: number }>;
  total: number;
  target: number;
  outcome: CheckOutcomeWord;
  twist?: boolean;
  cost?: string;
  pushed?: boolean;
}

export interface ChecksRuntimeState {
  records: CheckRecord[];
}

export const createChecks = (): ChecksRuntimeState => ({ records: [] });

export const checkUnits = (ids: ChanceIds, visit: number, check: StoryCheck): number[] =>
  Array.from({ length: checkDiceRolled(check) }, (_, index) => unitDraw([ids.chatId, ids.storyId, visit, `check:${check.id}:${index}`]));

export const weakCost = (ids: ChanceIds, visit: number, check: StoryCheck): string | undefined =>
  pickCost(check.outcome?.costs, unitDraw([ids.chatId, ids.storyId, visit, `cost:${check.id}`]));

export const pushUnits = (ids: ChanceIds, boundary: number, check: StoryCheck): number[] =>
  Array.from({ length: checkDiceRolled(check) }, (_, index) => unitDraw([ids.chatId, ids.storyId, boundary, `push:${check.id}:${index}`]));

export const pushCost = (ids: ChanceIds, visit: number, check: StoryCheck): string | undefined => check.push_cost ?? weakCost(ids, visit, check);

type Values = Readonly<Record<string, PrimitiveValue>>;

const unitsFor = (ids: ChanceIds, visit: number, check: StoryCheck, values: Values): number[] => {
  const at = pushedAt(check, values);
  return at !== null && at > visit ? pushUnits(ids, at, check) : checkUnits(ids, visit, check);
};

const rollWrites = (check: StoryCheck, ids: ChanceIds, view: DerivedQualityView): Array<{ q: string; v: PrimitiveValue }> => {
  const visit = view.checkpointStartedBoundary;
  if (check.when && pushedAt(check, view.values) === view.boundary + 1) return checkWrites(check, resolveCheck(check, unitsFor(ids, visit, check, view.values), view.values));
  if (!checkRollsNow(check, view.values, visit)) return [];
  const writes = checkWrites(check, resolveCheck(check, unitsFor(ids, visit, check, view.values), view.values));
  return check.when ? [...writes, { q: checkRolledKey(check.id), v: view.boundary + 1 }] : writes;
};

export const checkGateValues = (story: NormalizedStory | undefined, ids: ChanceIds, view: DerivedQualityView): Array<{ q: string; v: PrimitiveValue }> =>
  (story ? checksAt(story, view.activeCheckpointId).flatMap(({ check }) => rollWrites(check, ids, view)) : []);

const publicLabel = (story: NormalizedStory, key: string): string | undefined => story.qualityByKey[key]?.display?.label;

export const checkLabel = (story: NormalizedStory, check: StoryCheck): string => check.label ?? publicLabel(story, check.quality) ?? "A check";

export function checkRecordsAt(story: NormalizedStory | null, ids: ChanceIds | null, entry: BoundaryLogEntry): CheckRecord[] {
  if (!story || !ids || !entry.evaluated) return [];
  const values = entry.evaluated;
  const visit = entry.before.checkpointStartedBoundary;
  const now = (check: StoryCheck) => checkRolledAt(check, values, entry.boundary) || pushedAt(check, values) === entry.boundary;
  return checksAt(story, entry.before.activeCheckpointId).filter((active) => checkAttempted(active, valueReader(values)) && now(active.check)).map(({ check }) => {
    const pushed = pushedThisVisit(check, values, visit);
    const result = resolveCheck(check, unitsFor(ids, visit, check, values), values);
    const cost = result.degree === "weak" ? weakCost(ids, visit, check) : pushed && !result.success ? pushCost(ids, visit, check) : undefined;
    return {
      checkId: check.id, boundary: entry.boundary, messageId: entry.context.lastMessageId, visit, draws: result.faces,
      ...(result.dropped ? { dropped: result.dropped } : {}),
      modifiers: result.modifiers.map((modifier) => ({ label: modifier.label ?? publicLabel(story, modifier.q) ?? (modifier.add > 0 ? "A bonus" : "A penalty"), add: modifier.add })),
      total: result.total, target: check.roll.target, outcome: result.degree ?? (result.success ? "success" : "failure"), ...(result.twist ? { twist: true } : {}),
      ...(cost ? { cost } : {}), ...(pushed ? { pushed: true } : {}),
    };
  });
}

const sameRecord = (left: CheckRecord, right: CheckRecord) =>
  left.checkId === right.checkId && left.visit === right.visit && left.outcome === right.outcome && Boolean(left.pushed) === Boolean(right.pushed);

const ordered = (records: CheckRecord[]) => [...records].sort((left, right) => left.messageId - right.messageId || left.boundary - right.boundary).slice(-CHECK_RECORD_LIMIT);

export const recordChecks = (state: ChecksRuntimeState, records: readonly CheckRecord[]): ChecksRuntimeState => {
  const fresh = records.filter((record, index) => !state.records.some((kept) => sameRecord(kept, record)) && records.findIndex((other) => sameRecord(other, record)) === index);
  return fresh.length ? { records: ordered([...state.records, ...fresh]) } : state;
};

export const rollbackChecks = (state: ChecksRuntimeState, messageId: number): ChecksRuntimeState =>
  (Number.isFinite(messageId) ? { records: state.records.filter((record) => record.messageId < messageId) } : state);

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const OUTCOMES: readonly string[] = ["success", "failure", "miss", "weak", "strong"];

const isRecordShape = (value: unknown): value is CheckRecord => isRecord(value) && typeof value.checkId === "string" && finite(value.boundary) && finite(value.messageId)
  && finite(value.visit) && Array.isArray(value.draws) && value.draws.every(finite) && Array.isArray(value.modifiers) && finite(value.total) && finite(value.target)
  && OUTCOMES.includes(String(value.outcome));

export const sanitizeChecks = (value: unknown): ChecksRuntimeState => {
  const records = isRecord(value) && Array.isArray(value.records) ? value.records.filter(isRecordShape) : [];
  return {
    records: ordered(records.map((record) => ({
      checkId: record.checkId, boundary: record.boundary, messageId: record.messageId, visit: record.visit, draws: [...record.draws],
      ...(Array.isArray(record.dropped) && record.dropped.length && record.dropped.every(finite) ? { dropped: [...record.dropped] } : {}),
      modifiers: record.modifiers.filter((modifier) => isRecord(modifier) && typeof modifier.label === "string" && finite(modifier.add)).map(({ label, add }) => ({ label, add })),
      total: record.total, target: record.target, outcome: record.outcome, ...(record.twist === true ? { twist: true } : {}),
      ...(typeof record.cost === "string" && record.cost.trim() ? { cost: record.cost.trim() } : {}), ...(record.pushed === true ? { pushed: true } : {}),
    }))),
  };
};

const OUTCOME_PROSE: Record<CheckOutcomeWord, string> = {
  success: "succeeds", failure: "fails", strong: "succeeds cleanly", weak: "only just succeeds", miss: "fails",
};

export const CHECK_OUTCOME_HEADER = "The story has already decided these outcomes. "
  + "Show each one happening in this reply, as it fell: never change it, never skip it, and never mention dice or numbers. "
  + "Narrate only the outcomes and consequences listed. A failure means the attempt did not succeed; do not add costs the list does not name.";

export function checkOutcomeBlock(story: NormalizedStory | null, records: readonly CheckRecord[], lastMessageId: number): string | null {
  if (!story) return null;
  const byId = checksById(story);
  const lines = records.filter((record) => record.messageId === lastMessageId).flatMap((record) => {
    const check = byId.get(record.checkId);
    return check ? [`- ${checkLabel(story, check)}: ${outcomeLine(check, record)}.`] : [];
  });
  return lines.length ? [CHECK_OUTCOME_HEADER, ...lines].join("\n") : null;
}

const twistLine = (check: StoryCheck, record: CheckRecord): string => {
  if (!record.twist) return "";
  const cue = check.outcome?.twist_cue;
  return cue ? `, with a twist: ${cue}` : ", with a twist";
};

const PUSHED_PROSE: Record<CheckOutcomeWord, string> = {
  success: "pushes and succeeds", failure: "pushes and still fails", strong: "pushes and succeeds cleanly", weak: "pushes and only just succeeds", miss: "pushes and still fails",
};

const outcomeLine = (check: StoryCheck, record: CheckRecord): string =>
  `${(record.pushed ? PUSHED_PROSE : OUTCOME_PROSE)[record.outcome]}${record.cost ? `; cost: ${record.cost}` : ""}${twistLine(check, record)}`;

const DEGREES: readonly CheckOutcomeWord[] = ["miss", "weak", "strong"];

const rollOf = (story: NormalizedStory, check: StoryCheck, record: CheckRecord): RollRecord => {
  const draw = record.draws.reduce((sum, face) => sum + face, 0);
  const dice = `${record.draws.length > 1 ? record.draws.length : ""}d${check.roll.sides}: ${record.draws.join(" + ")}`;
  const modifiers = record.modifiers.map((modifier) => `${modifier.label} ${modifier.add > 0 ? "+" : ""}${modifier.add}`);
  return {
    source: "check", key: checkLabel(story, check), messageId: record.messageId, boundary: record.boundary, sides: check.roll.sides, draw, target: record.target,
    modifiers: record.total - draw, total: record.total, outcome: record.outcome === "failure" || record.outcome === "miss" ? "failure" : "success",
    narrate: check.narrate === "public", ...(DEGREES.includes(record.outcome) ? { degree: record.outcome as CheckDegree } : {}),
    detail: [dice, ...(record.dropped?.length ? [`dropped ${record.dropped.join(", ")}`] : []), ...modifiers, ...(record.twist ? ["twist"] : [])].join("; "),
  };
};

export const checkRolls = (story: NormalizedStory | null, state: ChecksRuntimeState | undefined): RollRecord[] => {
  if (!story || !state?.records.length) return [];
  const byId = checksById(story);
  return state.records.flatMap((record) => {
    const check = byId.get(record.checkId);
    return check ? [rollOf(story, check, record)] : [];
  });
};
