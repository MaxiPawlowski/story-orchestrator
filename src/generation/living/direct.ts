import { evaluateGate, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { askText, isPlanted, type ModelAsk, type ModelCall } from "@extraction/modelRoute";
import { parseCriticVerdict } from "../parse";
import { guardDraft, type DraftGuardDeps } from "./guard";
import { parseDirectorDraft } from "./parse";
import { buildBranchOps, buildDirectorOps, checkDirectorOps, planChapter } from "./plan";
import { renderBranchPrompt, renderDirectorCriticPrompt, renderDirectorPrompt, type BranchContext, type DirectorInput } from "./prompt";
import { refusalOf } from "./refusal";
import { buildDirectorCriticRequest, canonFacts, directorCriticVerdict, readDirectorCritic } from "@judge/livingCritic";
import type { JudgeAnswer, JudgeRequest } from "@judge/types";
import type { DirectorDraft, DirectorRefusal, LivingOpPayload, RefusalStage } from "./types";

export const DIRECTOR_ATTEMPTS = 2;
export const DIRECTOR_MAX_TOKENS = 1024;
const UNREADABLE_VERDICTS = ["Invalid critic JSON", "Invalid critic verdict"];
export const CRITIC_READS = 2;
export const CRITIC_UNREADABLE = "the critic's verdict could not be read";

export type DirectorJudge = (request: JudgeRequest) => Promise<Record<string, JudgeAnswer> | null>;

export interface DirectorRun {
  story: NormalizedStory;
  raw: Record<string, unknown>;
  frontierId: string;
  values: Record<string, PrimitiveValue>;
  latched: Record<string, boolean>;
  sealsOn: boolean;
  input: DirectorInput;
  guard: DraftGuardDeps;
  critic: boolean;
  judgeCritic?: DirectorJudge;
  absent?: readonly string[];
}

export type DirectorOutcome =
  | { status: "ok"; draft: DirectorDraft; ops: LivingOpPayload[]; anchorId: string; attempts: number; raw: string; criticIssues: string[] }
  | { status: "refused"; issues: string[]; refusal: DirectorRefusal; attempts: number; raw: string }
  | { status: "capped"; reason: string };

export const endingFor = (story: NormalizedStory, values: Record<string, PrimitiveValue>): { finalAllowed: boolean; finalRequired: boolean } => {
  const ending = story.living?.ending ?? "open";
  if (typeof ending === "object") {
    const required = evaluateGate(ending.when, { get: (key: string) => values[key] });
    return { finalAllowed: required, finalRequired: required };
  }
  return { finalAllowed: ending === "director-proposes", finalRequired: false };
};

const settleFinal = (draft: DirectorDraft, ending: { finalAllowed: boolean; finalRequired: boolean }): DirectorDraft => ({
  ...draft,
  anchor: { ...draft.anchor, final: ending.finalRequired || (ending.finalAllowed && draft.anchor.final) },
});

export async function runDirector(run: DirectorRun, model: ModelCall, ask: ModelAsk): Promise<DirectorOutcome> {
  const ending = endingFor(run.story, run.values);
  const probe = planChapter(run.story, run.frontierId, { sealsOn: run.sealsOn, final: ending.finalRequired, newChapter: false });
  if (probe.capped) return { status: "capped", reason: "the chapter cap for an install without chapter seals is reached" };
  let retry: string[] = [];
  let stage: RefusalStage = "parse";
  let raw = "";
  for (let attempt = 1; attempt <= DIRECTOR_ATTEMPTS; attempt += 1) {
    const prompt = renderDirectorPrompt({ ...run.input, ending, ...(retry.length ? { retry } : {}) });
    raw = await askText(model, prompt, { ...ask, maxTokens: DIRECTOR_MAX_TOKENS });
    const parsed = parseDirectorDraft(raw, run.story);
    if (!parsed.ok) {
      retry = parsed.issues;
      stage = "parse";
      continue;
    }
    const draft = settleFinal(parsed.draft, ending);
    const plan = planChapter(run.story, run.frontierId, { sealsOn: run.sealsOn, final: draft.anchor.final, newChapter: draft.newChapter, title: draft.chapterTitle });
    if (plan.capped) return { status: "capped", reason: "the chapter cap for an install without chapter seals is reached" };
    const built = buildDirectorOps(run.story, run.frontierId, draft, plan, run.absent);
    const scene = { signal: run.input.sceneTest, answer: { changed: draft.changed, advances: draft.advances }, threads: run.input.openThreads };
    const candidate = run.input.choice ? { candidate: { expected: run.input.choice.id, answer: draft.candidate } } : {};
    const checked = checkDirectorOps({
      raw: run.raw, story: run.story, frontierId: run.frontierId, ops: built.ops, values: run.values, latched: run.latched, scene, ...candidate, playerNames: run.guard.playerNames,
    });
    const guarded = guardDraft(draft, run.guard);
    const issues = [...built.issues, ...checked.issues, ...guarded];
    if (issues.length) {
      retry = issues;
      stage = built.issues.length || checked.issues.length ? "ops" : "guard";
      continue;
    }
    const criticIssues = run.critic && !isPlanted(model, ask) ? await critique(run, draft, model, ask) : [];
    if (criticIssues.length && attempt < DIRECTOR_ATTEMPTS) {
      retry = criticIssues;
      stage = "critic";
      continue;
    }
    if (criticIssues.length) return { status: "refused", issues: criticIssues, refusal: refusalOf("critic", criticIssues), attempts: attempt, raw };
    return { status: "ok", draft, ops: built.ops, anchorId: built.anchorId, attempts: attempt, raw, criticIssues };
  }
  return { status: "refused", issues: retry, refusal: refusalOf(stage, retry), attempts: DIRECTOR_ATTEMPTS, raw };
}

export interface BranchRun extends Omit<DirectorRun, "sealsOn"> {
  targetId: string;
  branchId: string;
  context: BranchContext;
}

export type BranchOutcome =
  | { status: "ok"; draft: DirectorDraft; ops: LivingOpPayload[]; stubId: string; attempts: number; raw: string }
  | { status: "refused"; issues: string[]; refusal: DirectorRefusal; attempts: number; raw: string };

export async function runBranch(run: BranchRun, model: ModelCall, ask: ModelAsk): Promise<BranchOutcome> {
  let retry: string[] = [];
  let stage: RefusalStage = "parse";
  let raw = "";
  for (let attempt = 1; attempt <= DIRECTOR_ATTEMPTS; attempt += 1) {
    raw = await askText(model, renderBranchPrompt({ ...run.input, ...(retry.length ? { retry } : {}) }, run.context), { ...ask, maxTokens: DIRECTOR_MAX_TOKENS });
    const parsed = parseDirectorDraft(raw, run.story);
    if (!parsed.ok) {
      retry = parsed.issues;
      stage = "parse";
      continue;
    }
    const draft = { ...parsed.draft, anchor: { ...parsed.draft.anchor, final: false, snapshot: {} }, newQualities: [], newChapter: false };
    const built = buildBranchOps(run.story, run.frontierId, run.targetId, run.branchId, draft, run.absent);
    const checked = checkDirectorOps({
      raw: run.raw, story: run.story, frontierId: run.frontierId, ops: built.ops, values: run.values, latched: run.latched, convergeTo: run.targetId, playerNames: run.guard.playerNames,
    });
    const guarded = guardDraft(draft, run.guard);
    const issues = [...built.issues, ...checked.issues, ...guarded];
    if (issues.length) {
      retry = issues;
      stage = built.issues.length || checked.issues.length ? "ops" : "guard";
      continue;
    }
    const criticIssues = run.critic && !isPlanted(model, ask) ? await critique(run, draft, model, ask) : [];
    if (criticIssues.length && attempt < DIRECTOR_ATTEMPTS) {
      retry = criticIssues;
      stage = "critic";
      continue;
    }
    if (criticIssues.length) return { status: "refused", issues: criticIssues, refusal: refusalOf("critic", criticIssues), attempts: attempt, raw };
    return { status: "ok", draft, ops: built.ops, stubId: built.stubId, attempts: attempt, raw };
  }
  return { status: "refused", issues: retry, refusal: refusalOf(stage, retry), attempts: DIRECTOR_ATTEMPTS, raw };
}

export const newOpenings = (draft: DirectorDraft): string[] =>
  [draft.opensWhen, ...(draft.alsoOpensWhen ?? [])].flatMap((opening) => (opening.kind === "new" ? [opening.rubric] : []));

async function judged(run: Pick<DirectorRun, "input" | "guard" | "judgeCritic">, draft: DirectorDraft, player: string): Promise<string[] | null> {
  if (!run.judgeCritic) return null;
  const request = buildDirectorCriticRequest({
    player, cast: run.input.cast.map((member) => member.name), frontier: `"${run.input.frontier.name}" — ${run.input.frontier.objective}`,
    facts: canonFacts(run.input.canon), threads: run.input.openThreads, name: draft.anchor.name, objective: draft.anchor.objective,
    ...(run.input.recent?.length ? { recent: run.input.recent, opensWhen: newOpenings(draft) } : {}),
  });
  const answers = await run.judgeCritic(request).catch(() => null);
  const read = answers ? readDirectorCritic(answers) : null;
  return read ? directorCriticVerdict(read).issues : null;
}

async function critique(run: Pick<DirectorRun, "input" | "guard" | "judgeCritic">, draft: DirectorDraft, model: ModelCall, ask: ModelAsk): Promise<string[]> {
  const player = run.guard.playerNames.find((name) => name.trim()) ?? "the player";
  const verdict = await judged(run, draft, player);
  if (verdict) return verdict;
  const prompt = renderDirectorCriticPrompt({
    premise: run.input.premise, canon: run.input.canon, frontier: `"${run.input.frontier.name}" — ${run.input.frontier.objective}`,
    name: draft.anchor.name, objective: draft.anchor.objective,
    player, cast: run.input.cast.map((member) => member.name), ...(run.input.recent?.length ? { recent: run.input.recent, opensWhen: newOpenings(draft) } : {}),
  });
  for (let read = 1; read <= CRITIC_READS; read += 1) {
    const verdict = parseCriticVerdict(await askText(model, prompt, { ...ask, pass: "critic", maxTokens: 384 }));
    if (verdict.pass) return [];
    if (UNREADABLE_VERDICTS.includes(verdict.issues.join(""))) continue;
    return verdict.issues.length ? verdict.issues : ["the critic refused it"];
  }
  return [CRITIC_UNREADABLE];
}
