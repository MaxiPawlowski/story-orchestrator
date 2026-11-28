import { isValidationErrorList, parseStory, type Story } from "@engine/index";
import { validateProvisioningOp, type ProvisioningEnvironment } from "@wizard/index";
import { cardFindings, cardWarnings, renderCardNotes, type CardFinding } from "@wizard/cardChecks";
import { describeReadBack, type CardReadBackRecord } from "@utils/cardReadBack";
import { isRecord } from "@utils/guards";
import { truncate } from "@utils/string";
import { runDiagnostics, type DiagnosticsContext } from "../../studio/diagnostics";
import { briefingSpoilerNames } from "../../studio/briefingDiagnostics";
import type { ProvisioningOp } from "@wizard/index";
import { applyOp, applyOps, applyOpsChecked, BRIEFING_SPOILER_REFUSAL, diffProposal, isProvisioningOp, provisioningFollowUpOps, type OpAction, type OpDescription } from "../index";
import { renderPlanPrompt, renderStepPrompt } from "./prompt";
import { runReadTool } from "./readTools";
import { SITUATIONS_OFF, SITUATION_TOOL_NAMES } from "./situationOps";
import type { AgentAudit, AgentRoute, RouteAnswer } from "./route";
import { checkRequirementsOp, resolveCastOp } from "./requirements";
import { checkToolCall, type ReadToolName } from "./tools";
import { agentOnlyProblem, applyAgentOnly, describeAgentOnly, isAgentOnly } from "./agentOnly";
import { doneSummary, missingAtDone, refusedDoneLast } from "./finish";
import { greetingClash, playerCastProblem } from "./playerCast";
import { callKey, createdRefusal, rejectedRefusal } from "./rejected";
import { draftCastNames } from "@wizard/index";
import { stableStringify } from "@runtime/hash";
import { changedSinceProposed, proposalBase } from "./staleProposal";
import type { AgentBudget, AgentOp, AgentLookup, AgentMode, AgentReply, AgentSession, AgentStep, AgentStepStatus } from "./types";

export const AGENT_SESSION_VERSION = 1;
export const DEFAULT_AGENT_BUDGET: Omit<AgentBudget, "usedTokens"> = { maxSteps: 60, maxTokens: 240_000 };
const OBSERVATION_LIMIT = 1500;
const CHECK_LINES = 12;

const now = () => new Date().toISOString();

export const isProvisionOp = (op: AgentOp): op is ProvisioningOp => !isAgentOnly(op) && isProvisioningOp(op);

export const applyAgentOp = (draft: Story, op: AgentOp): Story => (isAgentOnly(op) ? applyAgentOnly(draft, op) : applyOp(draft, op));

export const describeAgentOp = (op: AgentOp): OpDescription => {
  if (!isAgentOnly(op)) {
    const diff = diffProposal([op]);
    return diff.items[0] ?? diff.provisioning[0];
  }
  return describeAgentOnly(op);
};
const clip = (text: string) => truncate(text, OBSERVATION_LIMIT);

export const newAgentSession = (goal: string, mode: AgentMode = "review", budget: Partial<Omit<AgentBudget, "usedTokens">> = {}, at = now()): AgentSession => ({
  version: AGENT_SESSION_VERSION,
  mode,
  goal: goal.trim(),
  plan: [],
  status: "planning",
  steps: [],
  notes: [{ role: "author", text: goal.trim(), at }],
  budget: { ...DEFAULT_AGENT_BUDGET, ...budget, usedTokens: 0 },
});

export const isAgentSession = (value: unknown): value is AgentSession =>
  isRecord(value) && value.version === AGENT_SESSION_VERSION && Array.isArray(value.steps) && Array.isArray(value.plan);

export const budgetSpent = (session: AgentSession): boolean =>
  session.steps.length >= session.budget.maxSteps || session.budget.usedTokens >= session.budget.maxTokens;

export const pendingStep = (session: AgentSession): AgentStep | null => session.steps.find((step) => step.status === "pending") ?? null;

export const reviewStep = (session: AgentSession): AgentStep | null => session.steps.find((step) => step.status === "review") ?? null;

export const KEPT_CARD = "The agent kept this card as it is, so it waits for the author.";
export const KEPT_ON_STOP = "The run stopped before a revision, so it waits for the author.";
export const REVISION_REFUSED = "Its revision was refused, so this card waits for the author as it is.";

const promoteReview = (session: AgentSession, why: string): AgentSession => {
  const held = reviewStep(session);
  if (!held) return session;
  const steps = session.steps.map((step) => (step.id === held.id ? { ...step, status: "pending" as const, observation: clip(`${step.observation} ${why}`) } : step));
  const status = session.status === "running" || session.status === "planning" || session.status === "budget" ? nextStatus(session, steps) : session.status;
  return { ...session, steps, status };
};

export const approvePlan = (session: AgentSession, plan: string[], at = now()): AgentSession => {
  const kept = plan.map((step) => step.trim()).filter(Boolean);
  if (!kept.length) return session;
  const edited = kept.join("\n") !== session.plan.join("\n");
  return {
    ...session,
    plan: kept,
    status: "running",
    notes: edited ? [...session.notes, { role: "author", text: `Edited the plan: ${kept.join(" / ")}`, at }] : session.notes,
  };
};

export const setAgentMode = (session: AgentSession, mode: AgentMode): AgentSession => ({ ...session, mode });

export const stopAgent = (session: AgentSession): AgentSession => ({ ...promoteReview(session, KEPT_ON_STOP), status: "stopped" });

export const grantBudget = (session: AgentSession): AgentSession => {
  if (!budgetSpent(session)) return session;
  const { usedTokens } = session.budget;
  return { ...session, budget: { maxSteps: session.steps.length + DEFAULT_AGENT_BUDGET.maxSteps, maxTokens: usedTokens + DEFAULT_AGENT_BUDGET.maxTokens, usedTokens } };
};

export const budgetSliceText = (): string => `${DEFAULT_AGENT_BUDGET.maxSteps} more steps, ~${Math.round(DEFAULT_AGENT_BUDGET.maxTokens / 1000)}k tokens`;

export const resumeAgent = (session: AgentSession): AgentSession => {
  if (session.status !== "stopped" && session.status !== "budget") return session;
  return { ...grantBudget(session), stopReason: undefined, status: session.plan.length ? "running" : "planning" };
};

export const CONTINUE_NOTE = "Continue: finish the plan's remaining steps. Do not redo, re-read or re-create what earlier steps already did.";

export const continueAgent = (session: AgentSession, at = now()): AgentSession => {
  if (session.status !== "done") return resumeAgent(session);
  const budget = budgetSpent(session) ? grantBudget(session).budget : session.budget;
  return { ...session, budget, status: session.plan.length ? "running" : "planning", notes: [...session.notes, { role: "author", text: CONTINUE_NOTE, at }] };
};

export const addAuthorNote = (session: AgentSession, text: string, at = now()): AgentSession =>
  text.trim() ? { ...session, notes: [...session.notes, { role: "author", text: text.trim(), at }] } : session;

export const addUndoNote = (session: AgentSession, text: string, at = now()): AgentSession =>
  text.trim() ? { ...session, notes: [...session.notes, { role: "author", text: text.trim(), at, onceAt: session.steps.length }] } : session;

export const checkDraft = (draft: Story, install: DiagnosticsContext = {}): string => {
  const parsed = parseStory(draft);
  const errors = isValidationErrorList(parsed) ? parsed : [];
  const diagnostics = runDiagnostics(draft, install).filter((diagnostic) => diagnostic.severity !== "info");
  const lines = [
    ...errors.map((error) => `error ${error.path}: ${error.message}`),
    ...diagnostics.map((diagnostic) => `${diagnostic.severity} ${diagnostic.code} at ${diagnostic.path}: ${diagnostic.message}`),
  ];
  const count = (severity: string) => diagnostics.filter((diagnostic) => diagnostic.severity === severity).length;
  const head = `${errors.length} validation error(s), ${count("blocking")} blocking, ${count("warning")} warning(s).`;
  return [head, ...lines.slice(0, CHECK_LINES), ...(lines.length > CHECK_LINES ? [`… ${lines.length - CHECK_LINES} more`] : [])].join("\n");
};

export interface AgentContext {
  draft: Story;
  environment: ProvisioningEnvironment;
  lookup: AgentLookup;
  situationRecipes?: boolean;
}

export interface StepMeta {
  route: AgentRoute["id"];
  firstTryValid: boolean;
  repaired: boolean;
  at?: string;
}

export interface AgentTurn {
  session: AgentSession;
  apply: AgentOp | null;
  audit?: AgentAudit;
}

const installOf = (context: AgentContext): DiagnosticsContext => ({
  characterNames: () => context.environment.characterNames, backgroundNames: context.lookup.backgrounds, personaNames: () => context.environment.personaNames,
});

export const REPEAT_LIMIT = 3;

const repeatedRefusal = (session: AgentSession): AgentSession => {
  const last = session.steps.at(-1);
  if (!last || last.status !== "refused") return session;
  const key = callKey(last.call);
  const same = session.steps.filter((step) => step.status === "refused" && callKey(step.call) === key);
  if (same.length < REPEAT_LIMIT) return session;
  const reason = last.observation.replace(/^Refused: /, "");
  const stopReason = `Stopped: the agent sent the same refused ${last.call.tool} call ${same.length} times (steps ${same.map((step) => `#${step.id}`).join(", ")}). ` +
    `The refusal was: ${reason} Tell the agent what to do instead in a note, then Continue.`;
  return { ...session, status: "stopped", stopReason };
};

const nextStatus = (session: AgentSession, steps: AgentStep[]): AgentSession["status"] => {
  if (steps.some((step) => step.status === "pending")) return "awaiting-author";
  if (budgetSpent({ ...session, steps })) return "budget";
  return session.status === "planning" ? "planning" : "running";
};

const withStep = (session: AgentSession, step: Omit<AgentStep, "id">): AgentSession => {
  const steps = [...session.steps, { ...step, id: session.steps.length + 1, observation: clip(step.observation) }];
  const next = { ...session, steps, status: nextStatus(session, steps) };
  return next.status === "budget" ? promoteReview(next, KEPT_ON_STOP) : next;
};

const baseStep = (meta: StepMeta, reply: Extract<AgentReply, { kind: "call" }>) => ({
  at: meta.at ?? now(),
  route: meta.route,
  ...(reply.thought ? { thought: reply.thought } : {}),
  call: reply.call,
  repaired: meta.repaired,
});

export const recordUnparsed = (session: AgentSession, issues: string[], meta: StepMeta): AgentSession =>
  withStep(session, {
    at: meta.at ?? now(),
    route: meta.route,
    call: { tool: "(unparsed)", args: {} },
    family: null,
    status: "refused",
    observation: `Refused: ${issues.join("; ")}`,
    firstTryValid: false,
    repaired: meta.repaired,
  });

const briefingProblem = (draft: Story, op: AgentOp): string | null => {
  if (op.kind !== "setBriefing") return null;
  const named = briefingSpoilerNames(applyOp(draft, op), op.briefing);
  return named.length ? `${BRIEFING_SPOILER_REFUSAL} It names ${named.join(", ")}; rewrite it without them (diagnostic briefing-spoiler-risk).` : null;
};

const editProblem = (draft: Story, op: AgentOp): string | null => {
  if (isAgentOnly(op)) return agentOnlyProblem(draft, op);
  const issue = applyOpsChecked(draft, [op]).issues[0];
  return issue ? issue.replace(/^ops\.0: /, "") : briefingProblem(draft, op);
};

export const NO_CHANGE = "this changes nothing in the draft; send only the fields that change, or move on";

const nameSet = (names: readonly string[] | undefined) => [...new Set((names ?? []).map((name) => name.trim().toLowerCase()))].sort();

const sameRequirements = (draft: Story, op: AgentOp): boolean => {
  if (op.kind !== "setRequirements") return false;
  const before = draft.requirements ?? {};
  const after = op.requirements;
  return (["personas", "members", "lorebooks"] as const).every((kind) => stableStringify(nameSet(before[kind])) === stableStringify(nameSet(after[kind])));
};

const unchangedProblem = (draft: Story, op: AgentOp): string | null =>
  (JSON.stringify(applyAgentOp(draft, op)) === JSON.stringify(draft) || sameRequirements(draft, op) ? NO_CHANGE : null);

const fold = (text: unknown) => String(text ?? "").trim().toLowerCase();

const guideReread = (session: AgentSession, call: AgentStep["call"]): string | null => {
  if (call.tool !== "readGuide") return null;
  const topic = fold(call.args.topic);
  const earlier = session.steps.find((step) => step.call.tool === "readGuide" && step.status === "observed" && fold(step.call.args.topic) === topic);
  return earlier ? `"${topic}" was already read at step #${earlier.id}; its text is in your earlier steps. Act on it instead of reading it again.` : null;
};

const wroteSince = (session: AgentSession, id: number): boolean =>
  session.steps.some((step) => step.id > id && (step.status === "accepted" || step.status === "applied"));

const unchangedRead = (session: AgentSession, call: AgentStep["call"], observation: string): string | null => {
  const key = callKey(call);
  const earlier = [...session.steps].reverse().find((step) => step.status === "observed" && callKey(step.call) === key);
  return earlier && earlier.observation === clip(observation) && !wroteSince(session, earlier.id)
    ? `nothing changed since step #${earlier.id}: ${call.tool} answers exactly what it answered then. Use that answer and move on.`
    : null;
};

const groupGap = (draft: Story, op: AgentOp): string | null => {
  if (op.kind !== "createGroup") return null;
  const listed = new Set(op.members.map(fold));
  const missing = draftCastNames(draft).filter((name) => !listed.has(fold(name)));
  return missing.length
    ? `createGroup must hold the whole cast, and it leaves out ${missing.join(", ")}. The wizard cannot add anyone to a group later: create a card for anyone ` +
      "who has none first, then create the group with everyone."
    : null;
};

const cardName = (value: unknown) => String(value ?? "").trim().toLowerCase();

const replacesId = (reply: AgentReply, held: AgentStep | null): number | null => {
  if (reply.kind !== "call" || reply.call.tool !== "createCharacterCard") return null;
  const named = reply.call.args.replaces;
  const id = typeof named === "number" ? named : typeof named === "string" && /^\s*#?\d+\s*$/.test(named) ? Number(named.replace("#", "")) : null;
  if (id !== null) return id;
  const sameCard = held?.op?.kind === "createCharacterCard" && cardName(held.op.name) === cardName(reply.call.args.name);
  return sameCard && held ? held.id : null;
};

const withoutReplaces = (reply: AgentReply): AgentReply => {
  if (reply.kind !== "call" || !("replaces" in reply.call.args)) return reply;
  const { replaces: _named, ...args } = reply.call.args;
  return { ...reply, call: { ...reply.call, args } };
};

const markReplaced = (session: AgentSession, held: AgentStep, by: number): AgentSession => ({
  ...session,
  steps: session.steps.map((step) => (step.id === held.id ? { ...step, status: "replaced" as const, observation: clip(`${step.observation} Replaced by step #${by}.`) } : step)),
});

const reviewNote = (notes: CardFinding[], id: number) =>
  `Card notes: ${renderCardNotes(notes)} Revise it once: send createCharacterCard with replaces: ${id} and the changed card, or send the same card to keep it.`;

export const executeReply = (session: AgentSession, reply: AgentReply, context: AgentContext, meta: StepMeta): AgentTurn => {
  const held = reviewStep(session);
  const target = replacesId(reply, held);
  if (held && target !== held.id) return { session: promoteReview(session, KEPT_CARD), apply: null };
  const turn = runReply(session, held, target, withoutReplaces(reply), context, meta);
  return held && reviewStep(turn.session)?.id === held.id ? { ...turn, session: promoteReview(turn.session, REVISION_REFUSED) } : turn;
};

const runReply = (session: AgentSession, held: AgentStep | null, target: number | null, reply: AgentReply, context: AgentContext, meta: StepMeta): AgentTurn => {
  const at = meta.at ?? now();
  if (reply.kind === "plan") {
    const notes = [...session.notes, { role: "agent" as const, text: `Plan: ${reply.plan.join(" / ")}`, at }];
    return { session: { ...session, plan: reply.plan, status: "awaiting-plan", notes }, apply: null };
  }
  if (reply.kind === "done") return finish(session, reply.summary, context, meta);
  const base = baseStep(meta, reply);
  const recordOn = (from: AgentSession, step: Pick<AgentStep, "family" | "status" | "observation"> & Partial<AgentStep>, apply: AgentOp | null = null): AgentTurn => ({
    session: repeatedRefusal(withStep(from, { ...base, firstTryValid: step.status === "refused" ? false : meta.firstTryValid, ...step })),
    apply,
  });
  const record = (step: Pick<AgentStep, "family" | "status" | "observation"> & Partial<AgentStep>, apply: AgentOp | null = null): AgentTurn => recordOn(session, step, apply);
  const check = checkToolCall(reply.call);
  if (!check.ok) return record({ family: null, status: "refused", observation: `Refused: ${check.message}` });
  const { spec, op } = check;
  if (context.situationRecipes === false && SITUATION_TOOL_NAMES.has(spec.name)) return record({ family: null, status: "refused", observation: `Refused: ${SITUATIONS_OFF}` });
  if (spec.family === "read" || spec.family === "simulate" || spec.family === "lookup") {
    const reread = guideReread(session, reply.call);
    if (reread) return record({ family: spec.family, status: "refused", observation: `Refused: ${reread}` });
    const observation = runReadTool(spec.name as ReadToolName, reply.call.args, context.draft, context.lookup);
    const unchanged = unchangedRead(session, reply.call, observation);
    if (unchanged) return record({ family: spec.family, status: "refused", observation: `Refused: ${unchanged}` });
    return record({ family: spec.family, status: "observed", observation });
  }
  if (!op) return record({ family: null, status: "refused", observation: `Refused: ${spec.name}: arguments did not parse` });
  const player = playerCastProblem(session, context.draft, op);
  if (player) return record({ family: spec.family === "provision" ? "provision" : "edit", op, status: "refused", observation: `Refused: ${player}` });
  if (spec.family === "provision") {
    if (!isProvisionOp(op)) return record({ family: null, status: "refused", observation: `Refused: ${spec.name} is not a provisioning step` });
    const replacing = held && target === held.id ? held : null;
    if (target !== null && !replacing) {
      return record({ family: "provision", op, status: "refused", observation: `Refused: replaces names step #${target}, which is not a card waiting for revision; leave replaces out` });
    }
    if (replacing && stableStringify(op) === stableStringify(replacing.op)) return { session: promoteReview(session, KEPT_CARD), apply: null };
    const validation = validateProvisioningOp(op, context.environment);
    const refusal = rejectedRefusal(session, op) ?? createdRefusal(session, op) ?? groupGap(context.draft, op) ?? (validation.ok ? null : validation.message);
    if (refusal) return record({ family: "provision", op, status: "refused", observation: `Refused: ${refusal}` });
    const clash = greetingClash(context.draft, op);
    const clashed = clash ? ` ${clash}` : "";
    const notes = op.kind === "createCharacterCard" ? cardWarnings(cardFindings(op, context.draft, context.environment)) : [];
    const id = session.steps.length + 1;
    if (replacing) {
      const left = notes.length ? ` Notes left for the author: ${renderCardNotes(notes)}` : "";
      return recordOn(markReplaced(session, replacing, id), {
        family: "provision", op, status: "pending", replaces: replacing.id, notes: notes.map((note) => note.id),
        observation: `Waiting for the author to confirm this asset (the revision of step #${replacing.id}).${clashed}${left}`,
      });
    }
    if (notes.length) return record({ family: "provision", op, status: "review", notes: notes.map((note) => note.id), observation: `${reviewNote(notes, id)}${clashed}` });
    return record({ family: "provision", op, status: "pending", observation: `Waiting for the author to confirm this asset.${clashed}` });
  }
  const requirements = op.kind === "setRequirements" ? checkRequirementsOp(session, context.draft, op, context.environment) : null;
  if (requirements?.problem) return record({ family: "edit", op, status: "refused", observation: `Refused: ${requirements.problem}` });
  const cast = resolveCastOp(context.draft, requirements?.op ?? op);
  const edit = cast.op;
  const rejected = rejectedRefusal(session, op) ?? rejectedRefusal(session, edit);
  if (rejected) return record({ family: "edit", op: edit, status: "refused", observation: `Refused: ${rejected}` });
  const note = [requirements?.note, cast.note].filter(Boolean).join(" ");
  const noted = (text: string) => (note ? `${text} ${note}` : text);
  const problem = editProblem(context.draft, edit) ?? unchangedProblem(context.draft, edit);
  if (problem) return record({ family: "edit", op: edit, status: "refused", observation: `Refused: ${problem}` });
  if (session.mode === "auto-draft") {
    const check = checkDraft(applyAgentOp(context.draft, edit), installOf(context));
    return record({ family: "edit", op: edit, status: "applied", observation: noted("Applied to the draft (auto-draft)."), check }, edit);
  }
  return record({ family: "edit", op: edit, status: "pending", observation: noted("Waiting for the author."), base: proposalBase(context.draft, applyAgentOp(context.draft, edit)) });
};

const finish = (session: AgentSession, claim: string, context: AgentContext, meta: StepMeta): AgentTurn => {
  const at = meta.at ?? now();
  const missing = missingAtDone(session, context.draft, context.environment);
  if (missing.length && !refusedDoneLast(session)) {
    const observation = `Refused: not done yet: ${missing.join("; ")}. Create what is missing, or tell the author why it should not exist, then finish again.`;
    const call = { tool: "done", args: { summary: claim } };
    const step = { at, route: meta.route, call, family: null, status: "refused" as const, observation, firstTryValid: false, repaired: meta.repaired };
    return { session: withStep(session, step), apply: null };
  }
  const summary = `${doneSummary(session, context.draft, claim)}${missing.length ? ` Still missing: ${missing.join("; ")}.` : ""}`;
  const notes = [...session.notes, { role: "agent" as const, text: summary, at }];
  return { session: { ...session, status: "done", summary, notes }, apply: null };
};

const updateStep = (session: AgentSession, id: number, patch: Partial<AgentStep>): AgentSession => {
  const steps = session.steps.map((step) => (step.id === id ? { ...step, ...patch, ...(patch.observation ? { observation: clip(patch.observation) } : {}) } : step));
  return { ...session, steps, status: session.status === "awaiting-author" ? nextStatus(session, steps) : session.status };
};

export const STALE_PROPOSAL = "changed since proposed";

const staleRefusal = (session: AgentSession, id: number, op: AgentOp, changed: string[]): AgentTurn | null => {
  if (!changed.length) return null;
  const more = changed.length > 6 ? ` and ${changed.length - 6} more` : "";
  const observation = `Not applied: ${changed.slice(0, 6).join(", ")}${more} ${STALE_PROPOSAL}. Ask the agent again if you still want this change.`;
  return { session: updateStep(session, id, { status: "failed", op, base: undefined, observation }), apply: null };
};

export type AgentDecision = { kind: "accept"; op?: AgentOp } | { kind: "reject"; reason: string };

export const decideStep = (session: AgentSession, id: number, decision: AgentDecision, draft: Story): AgentTurn => {
  const step = session.steps.find((entry) => entry.id === id);
  if (!step || step.status !== "pending") return { session, apply: null };
  if (decision.kind === "reject") {
    const reason = decision.reason.trim() || "no reason given";
    return { session: updateStep(session, id, { status: "rejected", reason, base: undefined, observation: `Rejected by the author: ${reason}` }), apply: null };
  }
  if (step.family !== "edit" || !step.op) return { session, apply: null };
  const op = decision.op ?? step.op;
  if (isProvisionOp(op)) return { session, apply: null };
  const stale = staleRefusal(session, id, op, changedSinceProposed(step.base, draft));
  if (stale) return stale;
  const problem = editProblem(draft, op);
  if (problem) return { session: updateStep(session, id, { status: "failed", op, base: undefined, observation: `The accepted change no longer applies: ${problem}` }), apply: null };
  const overwritten = staleRefusal(session, id, op, changedSinceProposed(step.base, draft, applyAgentOp(draft, op)));
  if (overwritten) return overwritten;
  const edited = decision.op !== undefined && JSON.stringify(decision.op) !== JSON.stringify(step.op);
  const observation = edited ? `Accepted after the author edited it: ${JSON.stringify(op)}` : "Accepted by the author.";
  return { session: updateStep(session, id, { status: "accepted", op, base: undefined, observation, check: checkDraft(applyAgentOp(draft, op)) }), apply: op };
};

export interface ProvisioningOutcome {
  ok: boolean;
  message: string;
  readBack?: CardReadBackRecord;
}

export const resolveProvisioning = (session: AgentSession, id: number, outcome: ProvisioningOutcome, draftAfter: Story): AgentSession => {
  const step = session.steps.find((entry) => entry.id === id);
  if (!step || step.status !== "pending" || step.family !== "provision") return session;
  const readBack = outcome.ok && outcome.readBack ? { readBack: outcome.readBack } : {};
  return updateStep(session, id, { status: outcome.ok ? "applied" : "failed", observation: outcome.message, ...readBack, ...(outcome.ok ? { check: checkDraft(draftAfter) } : {}) });
};

export const unsettledReadBacks = (session: AgentSession): Array<AgentStep & { readBack: CardReadBackRecord }> =>
  session.steps.filter((step): step is AgentStep & { readBack: CardReadBackRecord } => step.status === "applied" && step.readBack !== undefined && step.readBack.state !== "stored");

export const recheckReadBack = (session: AgentSession, id: number, readBack: CardReadBackRecord, name: string): AgentSession => {
  const step = session.steps.find((entry) => entry.id === id);
  if (!step?.readBack || step.status !== "applied") return session;
  if (step.readBack.state === readBack.state && step.readBack.lossy.join() === readBack.lossy.join()) return session;
  return updateStep(session, id, { readBack, observation: describeReadBack(name, readBack) });
};

const replyProblems = (reply: AgentReply): string[] => {
  if (reply.kind !== "call") return [];
  const check = checkToolCall(reply.call);
  return check.ok ? [] : [check.message];
};

export const advanceAgent = async (session: AgentSession, context: AgentContext, route: AgentRoute, at?: string): Promise<AgentTurn> => {
  if (session.status !== "planning" && session.status !== "running") return { session, apply: null };
  if (budgetSpent(session)) return { session: { ...session, status: "budget" }, apply: null };
  const expect = session.status === "planning" ? "plan" : "step";
  const backgrounds = context.lookup.backgrounds();
  const prompt = expect === "plan"
    ? renderPlanPrompt(session, context.draft, context.environment, route.native, backgrounds)
    : renderStepPrompt(session, context.draft, context.environment, route.native, backgrounds);
  const answer: RouteAnswer = await route.ask(prompt, expect, replyProblems);
  const charged = { ...session, budget: { ...session.budget, usedTokens: session.budget.usedTokens + answer.tokens } };
  const meta: StepMeta = { route: answer.route, firstTryValid: answer.firstTryValid, repaired: answer.repaired, at };
  if (!answer.parsed.ok) return { session: recordUnparsed(charged, answer.parsed.issues, meta), apply: null, audit: answer.audit };
  return { ...executeReply(charged, answer.parsed.reply, context, meta), audit: answer.audit };
};

export interface OpPreview {
  action: OpAction;
  label: string;
  before: unknown;
  after: unknown;
}

const fieldPath = (root: unknown, fields: string[]): unknown => fields.reduce<unknown>((value, field) => (isRecord(value) ? value[field] ?? null : null), root);

const entityPath = (draft: Story, entity: string): unknown => {
  const [collection, id, ...fields] = entity.split(".");
  if (collection === "roster") return fieldPath(draft.roster.find((entry) => entry.id === id) ?? null, fields);
  if (collection === "checkpoints") return fieldPath(draft.checkpoints.find((entry) => entry.id === id) ?? null, fields);
  return undefined;
};

const entityOf = (draft: Story, entity: string): unknown => {
  const dotted = entityPath(draft, entity);
  if (dotted !== undefined) return dotted;
  const [kind, ...rest] = entity.split(":");
  const key = rest.join(":");
  if (kind === "quality") return draft.qualities.find((entry) => entry.key === key) ?? null;
  if (kind === "checkpoint") return draft.checkpoints.find((entry) => entry.id === key) ?? null;
  if (kind === "member") return draft.roster.find((entry) => entry.id === key) ?? null;
  if (kind === "transition") {
    const [from, to] = key.split("->");
    return draft.transitions.filter((entry) => entry.from === from && entry.to === to);
  }
  const fields: Record<string, unknown> = { ...draft };
  if (entity.startsWith("story.")) return fields[entity.slice("story.".length)] ?? null;
  return null;
};

export const opPreview = (draft: Story, op: AgentOp): OpPreview => {
  const described = describeAgentOp(op);
  if (isProvisionOp(op)) return { action: "provision", label: described.label, before: null, after: op };
  return { action: described.action, label: described.label, before: entityOf(draft, described.entity), after: entityOf(applyAgentOp(draft, op), described.entity) };
};

export interface AgentStats {
  calls: number;
  firstTryValid: number;
  proposed: number;
  accepted: number;
  refused: number;
}

export const agentStats = (session: AgentSession): AgentStats => {
  const writes = session.steps.filter((step) => step.family === "edit" || step.family === "provision");
  const decided = (status: AgentStepStatus) => ["accepted", "applied"].includes(status);
  return {
    calls: session.steps.length,
    firstTryValid: session.steps.filter((step) => step.firstTryValid).length,
    proposed: writes.filter((step) => step.status !== "refused").length,
    accepted: writes.filter((step) => decided(step.status)).length,
    refused: session.steps.filter((step) => step.status === "refused").length,
  };
};

export const applyDraftOp = applyAgentOp;

export const validationErrorCount = (draft: Story): number => {
  const parsed = parseStory(draft);
  return isValidationErrorList(parsed) ? parsed.length : 0;
};

export const applyProvisioningFollowUps = (draft: Story, op: AgentOp): Story =>
  (isProvisionOp(op) ? applyOps(draft, provisioningFollowUpOps(draft, op)) : draft);
