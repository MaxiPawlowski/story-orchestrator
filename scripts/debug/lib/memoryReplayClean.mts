import { ARMS, type Arm, type ArmContext, type ArmInputs, type ArmPass } from './memoryReplay.mts';

export type CleanArmId = 'C' | 'C+P' | 'C+K4a';
export const CLEAN_PASSES = ['deltas', 'knowledge', 'memory'] as const;
export type CleanPass = (typeof CLEAN_PASSES)[number];

export interface CleanFocus {
  prompt: (prompt: string, pass: CleanPass, clean: boolean) => string;
  join: (replies: ReadonlyArray<{ pass: CleanPass; text: string }>, clean: boolean) => string;
}

export interface CleanArmContext<I extends ArmInputs = ArmInputs> extends ArmContext<I> { focus?: CleanFocus }

const NO_FLAGS = { entries: [], neighbours: false, keys: false, relations: false, acts: false };

export const withClean = <I extends ArmInputs>(inputs: I, permanent = false): I => ({
  ...inputs,
  readMemory: { ...(inputs.readMemory ?? NO_FLAGS), clean: true, ...(permanent ? { permanent: true } : {}) },
}) as I;

const single = async <I extends ArmInputs>(context: ArmContext<I>, inputs: I): Promise<{ answer: string; passes: ArmPass[] }> => {
  const prompt = await context.build(inputs);
  const reply = await context.call('read', prompt);
  return { answer: reply.text, passes: [{ pass: 'read', prompt, response: reply.text, finish: reply.finish }] };
};

export const CLEAN_ARMS: Record<CleanArmId, Arm> = {
  C: { id: 'C' as Arm['id'], summary: 'v3.0 69 clean contract, type decides (product memory.cleanContract)', model: true, parse: { clean: true },
    run: async (context) => single(context, withClean(context.inputs)) },
  'C+P': { id: 'C+P' as Arm['id'], summary: 'v3.0 69 clean contract, expiration decides (cleanContract + permanentFacts)', model: true, parse: { clean: true, permanentFacts: true },
    run: async (context) => single(context, withClean(context.inputs, true)) },
  'C+K4a': { id: 'C+K4a' as Arm['id'], summary: 'v3.0 69 clean contract + focused passes with per-pass tails (cleanContract + focusedPasses)', model: true, parse: { clean: true },
    run: async (context) => {
      const focus = (context as CleanArmContext).focus;
      if (!focus) throw new Error('C+K4a needs the product pass prompts (context.focus)');
      const base = await context.build(withClean(context.inputs));
      const passes: ArmPass[] = [];
      for (const pass of CLEAN_PASSES) {
        const prompt = focus.prompt(base, pass, true);
        const reply = await context.call(pass, prompt);
        passes.push({ pass, prompt, response: reply.text, finish: reply.finish });
      }
      return { answer: focus.join(passes.map((pass) => ({ pass: pass.pass as CleanPass, text: pass.response })), true), passes };
    } },
};

export const ALL_ARMS: Record<string, Arm> = { ...ARMS, ...CLEAN_ARMS };

export function armOf(id: string): Arm {
  const arm = ALL_ARMS[id];
  if (!arm) throw new Error(`unknown arm ${id}; one of ${Object.keys(ALL_ARMS).join(', ')}`);
  return arm;
}

export interface FilingCounts { rows: number; promoted: number; demoted: number; expirationDiffers: number; factLines: number; offContractTypes: number; claims: number }

const FIELD = (line: string, key: string): string | undefined => {
  const match = new RegExp(`(?:^|\\s)${key}=(?:"([^"]*)"|(\\S+))`, 'i').exec(line);
  return match ? match[1] ?? match[2] : undefined;
};

export function filingCounts(answer: string, factTypes: readonly string[], derived: Readonly<Record<string, string>>): FilingCounts {
  const lines = answer.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const counts: FilingCounts = { rows: 0, promoted: 0, demoted: 0, expirationDiffers: 0, factLines: 0, offContractTypes: 0, claims: 0 };
  for (const line of lines) {
    if (/^FACT\s/i.test(line)) counts.factLines += 1;
    if (!/^MEMORY\s/i.test(line)) continue;
    const type = FIELD(line, 'type') ?? '';
    const expiration = FIELD(line, 'expiration');
    counts.rows += 1;
    if (type === 'claim') counts.claims += 1;
    if (type === 'revelation' || type === 'development') counts.offContractTypes += 1;
    if (!expiration || !(type in derived)) continue;
    const factType = factTypes.includes(type);
    if (!factType && type !== 'claim' && expiration === 'permanent') counts.promoted += 1;
    if (factType && expiration !== 'permanent') counts.demoted += 1;
    if (derived[type] !== expiration) counts.expirationDiffers += 1;
  }
  return counts;
}
