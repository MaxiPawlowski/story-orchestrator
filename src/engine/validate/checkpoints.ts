import {
  CHECKPOINT_REASONING, NPC_REPLY_KINDS, NPC_REPLY_TRIGGERS, ROSTER_VIEWS, TALK_CHAIN_MAX_CAP, TENSION_LEVELS, TRANSITION_EFFECT_KINDS, TRANSITION_EFFECT_MAX_MS,
  type BackgroundEffect, type TransitionEffect, type AgencyPolicy, type Checkpoint,
  type CheckpointEffects, type PrimitiveValue, type Story, type TalkControl, type TalkControlChain, type TalkControlSpeaker,
  type ValidationError,
} from "../schema";
import { isRecord } from "@utils/guards";
import { addError, asString, isOneOf, rejectUnknownKeys } from "./common";
import { readCheckpointChapter } from "./chapters";
import { readGuidance } from "../checkpointGuidance";
import { gameLayer } from "./gameLayer";
import { readWorkflowMap } from "./illustrations";
import { checkReplyIds } from "./replyIds";
import { readMinTurns } from "./dwell";
import { readLeads } from "./leads";
import { readApproachLore } from "./approachLore";
import { readDiscoveries } from "./discoveries";

type Member = Story["roster"][number];

const readMemberText = (member: Member, key: "role" | "drive", path: string, errors: ValidationError[]): Member => {
  const { [key]: value, ...rest } = member;
  if (value === undefined) return member;
  if (typeof value !== "string") {
    addError(errors, `${path}.${key}`, `roster ${key} must be a string`);
    return member;
  }
  return value.trim() ? { ...rest, [key]: value.trim() } : rest;
};

const readMemberAliases = (member: Member, path: string, errors: ValidationError[]): Member => {
  const { aliases, ...rest } = member;
  if (aliases === undefined) return member;
  if (!Array.isArray(aliases) || aliases.some((alias) => typeof alias !== "string")) {
    addError(errors, `${path}.aliases`, "roster aliases are a list of names");
    return rest;
  }
  const seen = new Set([(member.name ?? member.id).trim().toLowerCase()]);
  const kept = aliases.map((alias) => alias.trim()).filter((alias) => {
    const key = alias.toLowerCase();
    if (!alias || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return kept.length ? { ...rest, aliases: kept } : rest;
};

const readMemberPolish = (member: Member, path: string, names: readonly string[], errors: ValidationError[]): Member => {
  const { polish, ...rest } = member;
  if (polish === undefined) return member;
  const read = gameLayer()?.delivery.readRosterPolish(polish, member, { path: `${path}.polish`, errors, names });
  return read ? { ...rest, polish: read } : rest;
};

export const readRoster = (roster: Story["roster"], errors: ValidationError[], names: readonly string[] = []): Story["roster"] => roster.map((member, index) => {
  if (!isRecord(member)) return member;
  const path = `roster.${index}`;
  if (member.view !== undefined && !isOneOf(member.view, ROSTER_VIEWS)) addError(errors, `${path}.view`, "roster view must be own or omniscient");
  const sprites = gameLayer()?.poses.readMemberSprites(member.sprites, `${path}.sprites`, errors);
  member = { ...member, ...(sprites ? { sprites } : {}) };
  return readMemberPolish(readMemberAliases(readMemberText(readMemberText(member, "role", path, errors), "drive", path, errors), path, errors), path, names, errors);
});

const readMotives = (value: unknown, path: string, errors: ValidationError[]): Record<string, string> | undefined => {
  if (!isRecord(value)) {
    addError(errors, path, "motives must be an object of roster id to text");
    return undefined;
  }
  const motives: Record<string, string> = {};
  Object.entries(value).forEach(([id, text]) => {
    if (typeof text !== "string") addError(errors, `${path}.${id}`, "a motive must be text");
    else if (id.trim() && text.trim()) motives[id.trim()] = text.trim();
  });
  return Object.keys(motives).length ? motives : undefined;
};

// `background: "tavern day.jpg"` and `background: { name: "tavern day.jpg" }` are the same effect;
// the shorthand collapses here so the applier only ever sees one shape.
export const readBackground = (value: unknown, path: string, errors: ValidationError[]): BackgroundEffect | undefined => {
  const name = typeof value === "string" ? asString(value) : isRecord(value) ? asString(value.name) : null;
  if (!name) {
    addError(errors, path, "background must be a filename string or { name }");
    return undefined;
  }
  if (isRecord(value)) rejectUnknownKeys(value, ["name", "prompt"], path, errors);
  const prompt = isRecord(value) && value.prompt !== undefined ? readBackgroundPrompt(value.prompt, `${path}.prompt`, errors) : undefined;
  return { name: name.trim(), ...(prompt ? { prompt } : {}) };
};

const BACKGROUND_PROMPT_MAX = 600;

const readBackgroundPrompt = (value: unknown, path: string, errors: ValidationError[]): string | undefined => {
  const text = asString(value)?.trim();
  if (!text || text.length > BACKGROUND_PROMPT_MAX || /\{\{|\}\}/.test(text)) {
    addError(errors, path, `prompt is plain text of at most ${BACKGROUND_PROMPT_MAX} characters describing what the place looks like`);
    return undefined;
  }
  return text;
};

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

const readTransition = (value: unknown, path: string, errors: ValidationError[]): TransitionEffect | undefined => {
  const record: Record<string, unknown> | null = typeof value === "string" ? { kind: value.trim().toLowerCase() } : isRecord(value) ? value : null;
  if (!record || !isOneOf(record.kind, TRANSITION_EFFECT_KINDS)) {
    addError(errors, record && typeof value !== "string" ? `${path}.kind` : path, "transition must be dissolve, fade, wipe, iris or cut, or { kind, ms, color }");
    return undefined;
  }
  rejectUnknownKeys(record, ["kind", "ms", "color"], path, errors);
  const transition: TransitionEffect = { kind: record.kind };
  if (record.ms !== undefined) {
    if (typeof record.ms === "number" && Number.isInteger(record.ms) && record.ms >= 0 && record.ms <= TRANSITION_EFFECT_MAX_MS) transition.ms = record.ms;
    else addError(errors, `${path}.ms`, `transition ms must be a whole number of milliseconds from 0 to ${TRANSITION_EFFECT_MAX_MS}`);
  }
  if (record.color !== undefined) {
    if (typeof record.color === "string" && HEX_COLOR.test(record.color.trim())) transition.color = record.color.trim().toLowerCase();
    else addError(errors, `${path}.color`, "transition color must be a hex color such as #000 or #1a1a2e");
  }
  return transition;
};

export const readCheckpointEffects = (value: unknown, path: string, errors: ValidationError[]): CheckpointEffects | null => {
  if (!isRecord(value)) return null;
  const effects: CheckpointEffects = { ...value };
  if (value.stage !== undefined) effects.stage = gameLayer()?.poses.readStage(value.stage, `${path}.stage`, errors);
  if (value.backdrop !== undefined) {
    const backdrop = gameLayer()?.backdrop.readBackdrop(value.backdrop, `${path}.backdrop`, errors);
    if (backdrop) effects.backdrop = backdrop;
    else delete effects.backdrop;
  }
  if (value.background !== undefined) {
    const background = readBackground(value.background, `${path}.background`, errors);
    if (background) effects.background = background;
    else delete effects.background;
  }
  if (value.transition !== undefined) {
    const transition = readTransition(value.transition, `${path}.transition`, errors);
    if (transition) effects.transition = transition;
    else delete effects.transition;
  }
  if (value.reasoning !== undefined) {
    const reasoning = typeof value.reasoning === "string" ? value.reasoning.trim().toLowerCase() : null;
    if (isOneOf(reasoning, CHECKPOINT_REASONING)) effects.reasoning = reasoning;
    else {
      addError(errors, `${path}.reasoning`, "reasoning must be off, low, medium or high");
      delete effects.reasoning;
    }
  }
  if (value.illustrations !== undefined) {
    const workflows = readWorkflowMap(isRecord(value.illustrations) ? value.illustrations.workflows : value.illustrations, `${path}.illustrations.workflows`, errors);
    if (workflows) effects.illustrations = { workflows };
    else delete effects.illustrations;
  }
  if (value.scenario !== undefined) {
    if (value.scenario === null || typeof value.scenario === "string") effects.scenario = (value.scenario ?? "").trim();
    else {
      addError(errors, `${path}.scenario`, "scenario must be text, or empty or null to clear it");
      delete effects.scenario;
    }
  }
  if (value.npc_replies === undefined) return effects;
  if (!Array.isArray(value.npc_replies)) {
    addError(errors, `${path}.npc_replies`, "npc_replies must be an array");
    delete effects.npc_replies;
    return effects;
  }
  const replies = value.npc_replies.map((entry, index) => {
    const replyPath = `${path}.npc_replies.${index}`;
    if (!isRecord(entry)) {
      addError(errors, replyPath, "npc reply must be an object");
      return null;
    }
    const trigger = isOneOf(entry.trigger, NPC_REPLY_TRIGGERS) ? entry.trigger : null;
    const member = asString(entry.member);
    const kind = isOneOf(entry.kind, NPC_REPLY_KINDS) ? entry.kind : null;
    if (!trigger) addError(errors, `${replyPath}.trigger`, "npc reply trigger is invalid");
    if (!member) addError(errors, `${replyPath}.member`, "npc reply member is required");
    if (!kind) addError(errors, `${replyPath}.kind`, "npc reply kind is invalid");
    if (entry.new_chat_only !== undefined && (entry.new_chat_only !== true || trigger !== "onEnter")) {
      addError(errors, `${replyPath}.new_chat_only`, "new_chat_only requires an onEnter reply");
    }
    if (entry.ask_player !== undefined && (typeof entry.ask_player !== "boolean" || kind !== "llm")) {
      addError(errors, `${replyPath}.ask_player`, "ask_player is true or false, on an llm reply only: a scripted line is posted as written");
    }
    const scope = gameLayer()?.talk.readReplyScope(entry, replyPath, errors) ?? {};
    if (!trigger || !member || !kind) return null;
    return {
      ...scope,
      trigger,
      member,
      kind,
      ...(entry.new_chat_only === true && trigger === "onEnter" ? { new_chat_only: true } : {}),
      ...(typeof entry.text === "string" ? { text: entry.text } : {}),
      ...(typeof entry.instruction === "string" ? { instruction: entry.instruction } : {}),
      ...(entry.ask_player === true && kind === "llm" ? { ask_player: true } : {}),
      ...(typeof entry.maxTriggers === "number" && Number.isFinite(entry.maxTriggers) ? { maxTriggers: entry.maxTriggers } : {}),
      ...(typeof entry.probability === "number" && Number.isFinite(entry.probability) ? { probability: entry.probability } : {}),
      ...(asString(entry.after_member) ? { after_member: entry.after_member as string } : {}),
      ...(typeof entry.enabled === "boolean" ? { enabled: entry.enabled } : {}),
    };
  }).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  checkReplyIds(replies, `${path}.npc_replies`, errors);
  effects.npc_replies = replies;
  return effects;
};

const AGENCY_KEYS = ["protect_player_choice", "never_narrate_player_action", "objective_kind", "alternate", "player_attempts_only", "skip", "decisive_act"] as const;

// An unknown objective_kind is an error rather than a silent default: the whole
// point of the field is that the author said which objective this is.
const readAgency = (value: unknown, path: string, errors: ValidationError[]): Partial<AgencyPolicy> | null => {
  if (!isRecord(value)) {
    addError(errors, path, "agency must be an object");
    return null;
  }
  rejectUnknownKeys(value, AGENCY_KEYS, path, errors);
  const agency: Partial<AgencyPolicy> = {};
  if (value.protect_player_choice !== undefined) {
    if (typeof value.protect_player_choice !== "boolean") addError(errors, `${path}.protect_player_choice`, "must be a boolean");
    else agency.protect_player_choice = value.protect_player_choice;
  }
  if (value.never_narrate_player_action !== undefined) {
    if (typeof value.never_narrate_player_action !== "boolean") addError(errors, `${path}.never_narrate_player_action`, "must be a boolean");
    else agency.never_narrate_player_action = value.never_narrate_player_action;
  }
  const kind = asString(value.objective_kind);
  if (value.objective_kind !== undefined) {
    if (kind !== "world_pressure" && kind !== "player_action") addError(errors, `${path}.objective_kind`, "must be world_pressure or player_action");
    else agency.objective_kind = kind;
  }
  const alternate = asString(value.alternate);
  if (alternate) agency.alternate = alternate;
  if (value.player_attempts_only !== undefined) {
    if (typeof value.player_attempts_only !== "boolean") addError(errors, `${path}.player_attempts_only`, "must be a boolean");
    else agency.player_attempts_only = value.player_attempts_only;
  }
  if (value.skip !== undefined) {
    if (typeof value.skip !== "boolean") addError(errors, `${path}.skip`, "must be a boolean");
    else agency.skip = value.skip;
  }
  if (value.decisive_act !== undefined) {
    if (value.decisive_act !== "player" && value.decisive_act !== "any") addError(errors, `${path}.decisive_act`, "must be player or any");
    else agency.decisive_act = value.decisive_act;
  }
  return agency;
};

const readTalkControl = (value: unknown, path: string, errors: ValidationError[]): TalkControl | null => {
  if (!isRecord(value)) {
    addError(errors, path, "talk_control must be an object");
    return null;
  }
  const control: TalkControl = {};
  if (value.speakers !== undefined) {
    if (!Array.isArray(value.speakers)) {
      addError(errors, `${path}.speakers`, "speakers must be an array");
      return null;
    }
    control.speakers = value.speakers.map((entry, index) => {
      const speakerPath = `${path}.speakers.${index}`;
      if (typeof entry === "string") {
        if (entry.trim()) return { member: entry };
        addError(errors, speakerPath, "speaker member is required");
        return null;
      }
      if (!isRecord(entry)) {
        addError(errors, speakerPath, "speaker must be a member string or object");
        return null;
      }
      const member = asString(entry.member);
      if (!member) {
        addError(errors, `${speakerPath}.member`, "speaker member is required");
        return null;
      }
      if (entry.weight !== undefined && (typeof entry.weight !== "number" || !Number.isFinite(entry.weight) || entry.weight <= 0)) {
        addError(errors, `${speakerPath}.weight`, "speaker weight must be a positive number");
        return null;
      }
      return { member, ...(typeof entry.weight === "number" ? { weight: entry.weight } : {}) };
    }).filter((entry): entry is TalkControlSpeaker => entry !== null);
  }
  if (value.lead !== undefined) {
    const lead = asString(value.lead);
    if (!lead) addError(errors, `${path}.lead`, "lead must be a non-empty string");
    else control.lead = lead;
  }
  if (value.no_repeat !== undefined) {
    if (typeof value.no_repeat !== "boolean") addError(errors, `${path}.no_repeat`, "no_repeat must be a boolean");
    else control.no_repeat = value.no_repeat;
  }
  if (value.allow_silence !== undefined) {
    if (typeof value.allow_silence !== "boolean") addError(errors, `${path}.allow_silence`, "allow_silence must be a boolean");
    else control.allow_silence = value.allow_silence;
  }
  if (value.director !== undefined) {
    if (typeof value.director === "boolean") control.director = value.director;
    else if (isRecord(value.director)) {
      if (value.director.instruction !== undefined && typeof value.director.instruction !== "string") {
        addError(errors, `${path}.director.instruction`, "director instruction must be a string");
      } else {
        control.director = typeof value.director.instruction === "string" ? { instruction: value.director.instruction } : {};
      }
    } else {
      addError(errors, `${path}.director`, "director must be a boolean or object");
    }
  }
  if (value.chain !== undefined) {
    if (value.chain === false) {
      control.chain = false;
    } else if (isRecord(value.chain)) {
      const chain: TalkControlChain = {};
      if (value.chain.mode !== undefined) {
        if (value.chain.mode === "director" || value.chain.mode === "scripted") chain.mode = value.chain.mode;
        else addError(errors, `${path}.chain.mode`, "chain mode must be director or scripted");
      }
      if (value.chain.max !== undefined) {
        if (typeof value.chain.max !== "number" || !Number.isInteger(value.chain.max) || value.chain.max < 1 || value.chain.max > TALK_CHAIN_MAX_CAP) {
          addError(errors, `${path}.chain.max`, `chain max must be an integer between 1 and ${TALK_CHAIN_MAX_CAP}`);
        } else {
          chain.max = value.chain.max;
        }
      }
      if (value.chain.sequence !== undefined) {
        if (!Array.isArray(value.chain.sequence) || value.chain.sequence.some((entry) => typeof entry !== "string" || !entry.trim())) {
          addError(errors, `${path}.chain.sequence`, "chain sequence must be an array of member names");
        } else {
          chain.sequence = value.chain.sequence as string[];
        }
      }
      for (const key of ["stop_on_transition", "hold_extraction", "stop_on_player", "yield_on_question"] as const) {
        if (value.chain[key] === undefined) continue;
        if (typeof value.chain[key] !== "boolean") addError(errors, `${path}.chain.${key}`, `chain ${key} must be a boolean`);
        else chain[key] = value.chain[key] as boolean;
      }
      if (chain.mode === "scripted" && !chain.sequence?.length) addError(errors, `${path}.chain.sequence`, "a scripted chain needs a sequence");
      control.chain = chain;
    } else {
      addError(errors, `${path}.chain`, "chain must be an object or false");
    }
  }
  return { ...control, ...gameLayer()?.talk.readTalkPacing(value, path, errors) };
};

export const readCheckpoint = (value: unknown, path: string, errors: ValidationError[]): Checkpoint | null => {
  if (!isRecord(value)) {
    addError(errors, path, "checkpoint must be an object");
    return null;
  }

  const id = asString(value.id);
  const name = asString(value.name);
  const objective = typeof value.objective === "string" ? value.objective : null;
  const type = value.type === "anchor" || value.type === "intermediate" ? value.type : null;

  if (!id) addError(errors, `${path}.id`, "checkpoint id is required");
  if (!name) addError(errors, `${path}.name`, "checkpoint name is required");
  if (objective === null) addError(errors, `${path}.objective`, "checkpoint objective is required");
  if (!type) addError(errors, `${path}.type`, "checkpoint type is invalid");
  if (!id || !name || objective === null || !type) return null;

  const checkpoint: Checkpoint = { id, name, objective, type };
  for (const key of ["player_name", "player_text"] as const) {
    const text = value[key];
    if (text !== undefined && typeof text !== "string") addError(errors, `${path}.${key}`, `${key} must be text`);
    else if (typeof text === "string" && text.trim()) checkpoint[key] = text.trim();
  }
  if (value.illustrate !== undefined && typeof value.illustrate !== "boolean") addError(errors, `${path}.illustrate`, "illustrate must be true or false");
  if (value.illustrate === false) checkpoint.illustrate = false;
  if (typeof value.start === "boolean") checkpoint.start = value.start;
  if (isRecord(value.state_snapshot)) checkpoint.state_snapshot = value.state_snapshot as Record<string, PrimitiveValue>;
  if (isOneOf(value.tension_target, TENSION_LEVELS)) checkpoint.tension_target = value.tension_target;
  if (typeof value.target_turn_length === "number" && Number.isFinite(value.target_turn_length)) checkpoint.target_turn_length = value.target_turn_length;
  Object.assign(checkpoint, readMinTurns(value.min_turns, `${path}.min_turns`, errors), readLeads(value, path, errors), readApproachLore(value, path, errors),
    readDiscoveries(value, path, errors));
  if (isRecord(value.effects)) checkpoint.effects = readCheckpointEffects(value.effects, `${path}.effects`, errors) ?? undefined;
  if (value.talk_control !== undefined) checkpoint.talk_control = readTalkControl(value.talk_control, `${path}.talk_control`, errors) ?? undefined;
  if (value.agency !== undefined) {
    const agency = readAgency(value.agency, `${path}.agency`, errors);
    if (agency) checkpoint.agency = agency;
  }
  const guidance = readGuidance(value.guidance, `${path}.guidance`, errors);
  if (guidance !== undefined) checkpoint.guidance = guidance;
  if (typeof value.convergence_threshold === "number" && Number.isFinite(value.convergence_threshold)) {
    checkpoint.convergence_threshold = value.convergence_threshold;
  }
  const motives = value.motives === undefined ? undefined : readMotives(value.motives, `${path}.motives`, errors);
  if (motives) checkpoint.motives = motives;
  if (value.stretch !== undefined) {
    const stretch = gameLayer()?.stretch.readStretch(value.stretch, `${path}.stretch`, errors, type);
    if (stretch) checkpoint.stretch = stretch;
  }
  gameLayer()?.offers.addOffers(checkpoint, value.offers, path, errors);
  readCheckpointChapter(value, checkpoint, path, errors);
  const checks = gameLayer()?.readChecks(value.checks, `${path}.checks`, errors) ?? [];
  return checks.length ? { ...checkpoint, checks } : checkpoint;
};
