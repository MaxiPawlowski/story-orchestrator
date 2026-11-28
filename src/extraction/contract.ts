import { readsByStep, readsWorldEvidence, type NormalizedStory } from "@engine/index";
import { HEARSAY_RULE, renderMemoryContractAddendum, renderMemoryContractParts } from "@memory/contract";
import { CLEAN_HEARSAY_RULE, CLEAN_RECALL_LINE, memoryRecap } from "@memory/cleanContract";
import { fnv1a, stableStringify } from "@runtime/hash";
import { STEP_READ_REMINDER } from "./stepRead";
import { PLAYER_MARK, renderQuestion, STEP_READ_HEADER } from "./question";
import type { ReadTagOptions, ScopedQuality, SharedReadContract } from "./types";
import { SOCIAL_ACTS } from "@memory/readTags";

export { PARTY_EVIDENCE_RULE, PLAYER_MARK, renderQuestion, runningTotalRule, STEP_READ_HEADER, WORLD_EVIDENCE_RULE } from "./question";

export const PLAYER_ONLY_REASK = "Each reading below quoted only the player's own line, marked (player). The player's line says what they mean to do; it cannot show "
  + "that the world changed. Answer again for these qualities only: write the DELTA with evidence copied word for word from a line not marked (player) that "
  + "shows it happened. If no such line shows it, output NO_DELTA.";

const readsAnyStep = (contract: Pick<SharedReadContract, "qualities">) => contract.qualities.some(({ quality }) => readsByStep(quality));

const renderType = (contract: SharedReadContract) => [
  ...(readsAnyStep(contract) ? [STEP_READ_HEADER] : []),
  ...contract.qualities.map(({ quality, hints }) => renderQuestion(quality, hints, contract.counted?.[quality.key])),
].join("\n");

export const runningTotals = (qualities: readonly ScopedQuality[], values: Readonly<Record<string, unknown>>): Record<string, number> =>
  Object.fromEntries(qualities.filter(({ quality }) => quality.monotonic && quality.type === "int" && typeof values[quality.key] === "number")
    .map(({ quality }) => [quality.key, values[quality.key] as number]));

export const marksPlayerLines = (contract: Pick<SharedReadContract, "qualities">): boolean => contract.qualities.some(({ quality }) => readsWorldEvidence(quality));

const renderTranscript = (contract: SharedReadContract) => {
  const marked = marksPlayerLines(contract);
  return contract.window.messages.map((message) => `[${message.index}] ${message.speaker}${marked && message.isUser ? PLAYER_MARK : ""}: ${message.text}`).join("\n");
};

export const READ_TASK_HEADER = "[STORY STATE READ — output structured lines only. Do NOT continue the roleplay or write as any character.]";
export const READ_OUTPUT_RULE = "Write one line per item and nothing else: no prose, no headings, no numbering, no code fences.";

export function readContext(story: Pick<NormalizedStory, "checkpointById" | "roster">, checkpointId: string): Pick<SharedReadContract, "checkpoint" | "cast"> {
  const active = story.checkpointById[checkpointId];
  return {
    ...(active ? { checkpoint: { name: active.name, objective: active.objective } } : {}),
    cast: story.roster.map((member) => ({ id: member.id, name: member.name ?? member.id, ...(member.role ? { role: member.role } : {}) })),
  };
}

const renderCheckpoint = (contract: SharedReadContract) =>
  contract.checkpoint
    ? `Active checkpoint: ${contract.checkpoint.name}${contract.checkpoint.objective ? ` — ${contract.checkpoint.objective}` : ""}`
    : `Active checkpoint: ${contract.activeCheckpointId}`;

const renderCast = (contract: SharedReadContract) =>
  contract.cast?.length
    ? [`Cast (roster id = name): ${contract.cast.map((member) => `${member.id} = ${member.name}${member.role ? ` (${member.role})` : ""}`).join("; ")}`]
    : [];

const renderPlayer = (contract: SharedReadContract) => {
  const names = [...new Set(contract.window.messages.filter((message) => message.isUser).map((message) => message.speaker))];
  return names.length ? [`Player character: ${names.join(", ")}.`] : [];
};

const promiseSection = (contract: SharedReadContract): string | null => (contract.openPromises ? contract.promiseSection ?? "" : null);

export const ACT_RULE = `On a DELTA for a rel_ feeling you may add act=<${SOCIAL_ACTS.join("|")}> before evidence= when the quoted line shows `
  + "that act by the one the feeling is about, toward the one who feels it.";

const READ_RULES = (deltasOnly: boolean, tags: ReadTagOptions = {}) => [
  "Read only the transcript below. Propose only changes directly supported by quoted evidence.",
  "Closed vocabulary: you may only write listed quality keys and allowed values.",
  "Output zero or more lines in exactly these formats:",
  "DELTA q=<quality_key> value=<json_literal> evidence=\"exact quote from transcript\"",
  ...(tags.acts ? [ACT_RULE] : []),
  ...(deltasOnly || tags.clean ? [] : [`FACT importance=<1|2|3>${tags.keys ? ' [keys="k1,k2,k3"]' : ""} text="fact text" evidence="exact quote from transcript"`]),
  "If nothing changed, output NO_DELTA.",
  "value is a JSON literal: true, 3 or \"a listed value\". evidence is copied word for word from one transcript line, without its [index] Speaker: prefix.",
  READ_OUTPUT_RULE,
];

const promiseParts = (contract: SharedReadContract) => (contract.openPromises ? { rules: contract.promiseSection ?? "", open: contract.promiseOpen ?? "" } : null);

export const recallLines = (deltasOnly: boolean, clean = false): string[] => [
  "RECALL (the rules above, once more after the transcript):",
  "1. Write only lines in the formats above, one per item: no prose, no headings, no numbering, no code fences.",
  "2. Use only listed quality keys and allowed values.",
  "3. Copy every evidence quote word for word from one transcript line.",
  deltasOnly ? "4. If nothing changed, output NO_DELTA." : clean ? CLEAN_RECALL_LINE
    : "4. Write a FACT or memory line only for what the transcript shows; if nothing changed, output NO_DELTA.",
  "",
];

const cleanFull = (contract: SharedReadContract) => contract.readTags?.clean === true && contract.deltasOnly !== true;
const hearsayRule = (contract: SharedReadContract) => (contract.readTags?.clean ? CLEAN_HEARSAY_RULE : HEARSAY_RULE);

const readTail = (contract: SharedReadContract) => [
  ...(contract.neighbours?.length ? [...contract.neighbours, ""] : []),
  "Quality questions:",
  renderType(contract) || "(no in-scope qualities)",
  "",
  "Transcript:",
  renderTranscript(contract) || "(empty)",
  "",
  ...(contract.readTags?.recall ? recallLines(contract.deltasOnly === true, contract.readTags.clean === true) : []),
  ...(cleanFull(contract) ? memoryRecap(contract.readTags?.permanent === true) : []),
  ...(readsAnyStep(contract) ? [STEP_READ_REMINDER] : []),
  "Output:",
];

function renderStableFirstPrompt(contract: SharedReadContract): string {
  const deltasOnly = contract.deltasOnly === true;
  const memory = deltasOnly ? null : renderMemoryContractParts(contract.openArcs ?? [], contract.epistemicLedgerCapable ?? false, contract.entities ?? [], promiseParts(contract),
    contract.readTags);
  return [
    READ_TASK_HEADER,
    `Story: ${contract.storyTitle}`,
    ...(deltasOnly ? [] : renderCast(contract)),
    "",
    ...READ_RULES(deltasOnly, contract.readTags),
    "",
    ...(memory ? [memory.rules, ""] : []),
    ...(!deltasOnly && contract.hearsay ? [hearsayRule(contract), ""] : []),
    ...(!deltasOnly && contract.witnessSection ? [contract.witnessSection, ""] : []),
    renderCheckpoint(contract),
    ...renderPlayer(contract),
    "Canon-lite:",
    contract.canon || "(none)",
    "",
    ...(memory?.context.flatMap((block) => [block, ""]) ?? []),
    ...readTail(contract),
  ].join("\n");
}

export function renderSharedReadPrompt(contract: SharedReadContract): string {
  if (contract.layout === "stable-first") return renderStableFirstPrompt(contract);
  const deltasOnly = contract.deltasOnly === true;
  return [
    READ_TASK_HEADER,
    `Story: ${contract.storyTitle}`,
    renderCheckpoint(contract),
    ...(deltasOnly ? [] : renderCast(contract)),
    ...renderPlayer(contract),
    "Canon-lite:",
    contract.canon || "(none)",
    "",
    ...READ_RULES(deltasOnly, contract.readTags),
    "",
    ...(deltasOnly ? [] : [renderMemoryContractAddendum(contract.openArcs ?? [], contract.epistemicLedgerCapable ?? false, contract.entities ?? [], promiseSection(contract),
      contract.readTags), ""]),
    ...(!deltasOnly && contract.hearsay ? [hearsayRule(contract), ""] : []),
    ...(!deltasOnly && contract.witnessSection ? [contract.witnessSection, ""] : []),
    ...readTail(contract),
  ].join("\n");
}

export function renderPlayerOnlyReask(contract: SharedReadContract, lines: readonly string[]): string {
  const prompt = renderSharedReadPrompt({ ...contract, deltasOnly: true });
  return `${prompt.slice(0, prompt.lastIndexOf("\nOutput:"))}\n${PLAYER_ONLY_REASK}\n${lines.join("\n")}\n\nOutput:`;
}

export function hashContract(contract: SharedReadContract): string {
  return fnv1a(stableStringify({
    storyTitle: contract.storyTitle,
    activeCheckpointId: contract.activeCheckpointId,
    qualities: contract.qualities.map((quality) => quality.key),
    window: { from: contract.window.from, to: contract.window.to },
    canon: contract.canon,
    openArcs: contract.openArcs ?? [],
    epistemicLedgerCapable: contract.epistemicLedgerCapable ?? false,
    entities: contract.entities ?? [],
    ...(contract.window.form ? { windowForm: contract.window.form } : {}),
    ...(marksPlayerLines(contract) ? { playerLines: true } : {}),
    ...(contract.deltasOnly ? { deltasOnly: true } : {}),
    ...(contract.counted && Object.keys(contract.counted).length ? { counted: contract.counted } : {}),
    ...(contract.openPromises ? { promises: contract.openPromises.map((ref) => ref.id) } : {}),
    ...(contract.witnessSection ? { witness: true } : {}),
    ...(contract.hearsay ? { hearsay: true } : {}),
    ...(contract.layout ? { layout: contract.layout } : {}),
    ...(contract.promiseAddressee ? { promiseAddressee: true } : {}),
    ...(contract.neighbours?.length ? { neighbours: contract.neighbours } : {}),
    ...(contract.readTags && Object.values(contract.readTags).some(Boolean) ? { readTags: contract.readTags } : {}),
  }));
}
