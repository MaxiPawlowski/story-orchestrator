import { register } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { ActFeature, ActsKit, Markers, ProtectRow, RecordedSummary, Told } from './ablationActs.mts';
import type { ChatRow } from './ablation.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export interface PrivacyModel { (prompt: string): Promise<string> }

export async function loadActsKit(rawStory: unknown) {
  register(pathToFileURL(join(ROOT, 'scripts/spike/typesafe/lib/loader.mts')).href);
  const load = (path: string) => import(pathToFileURL(join(ROOT, path)).href);
  const [engine, removal, parse, ledger, told, held, privacy, roster, privacyKit] = await Promise.all([
    load('src/engine/index.ts'), load('src/memory/removalHold.ts'), load('src/extraction/parse.ts'), load('src/memory/ledger.ts'), load('src/memory/told.ts'),
    load('src/memory/heldSecrets.ts'), load('src/memory/summaryPrivacy.ts'), load('src/runtime/roster.ts'), load('src/memory/privacySecrets.ts'),
  ]);
  await Promise.all([load('src/engine/storyParser.ts').then((kit) => kit.loadStoryParser()), load('src/engine/validate/gameLayer.ts').then((kit) => kit.loadGameLayer())]);
  const story = engine.parseStoryOrThrow(rawStory);
  const cast: string[] = story.roster.flatMap((member: { id: string }) => roster.namesForRosterId(story, member.id));
  const read = (raw: string) => parse.parseSharedReadResponse(raw, story, {});
  const kit: ActsKit = {
    initialValues: () => {
      const run = new engine.StoryEngine();
      run.loadStory(story);
      return { ...run.serialize().blackboard.values };
    },
    removalsHeld: (values, readings) => removal.heldRemovals(story, values, readings).held.length,
    ledgerSignals: (raw) => read(raw).ledger,
    flipsHeld: (signals, rows, scene) => removal.heldFlips(signals, rows, scene).held.length,
    applyLedger: (rows, signals, at) => ledger.applyLedgerSignals(rows, signals, new Set<string>(), at),
    epistemicSignals: (raw) => read(raw).epistemic as Told[],
    told: (row, signals) => told.toldAloud(row, signals),
    restates: (text, rows) => held.keptFrom(text, held.heldSecrets(rows, cast), null),
  };
  const markers: Markers = {
    removalHold: (summary) => summary.includes(removal.REMOVALS_HELD) || summary.includes(removal.FLIP_HELD),
    summaryPrivacy: (summary) => summary.startsWith('summary privacy check: ') && !summary.endsWith(': clean'),
    toldRetires: (summary) => summary.includes(told.TOLD_RETIRED),
    placeBreaks: () => false,
  } satisfies Record<ActFeature, (summary: string) => boolean>;
  const privacyActs = async (summaries: readonly RecordedSummary[], protect: readonly ProtectRow[], chat: readonly ChatRow[], model: PrivacyModel) => {
    const acts: number[] = [];
    for (const summary of summaries) {
      const from = summary.range?.from ?? Math.max(0, summary.messageId - privacy.K2C_WINDOW);
      const transcript = chat.slice(from, summary.messageId + 1).map((row, at) => ({ row, id: from + at })).filter(({ row }) => !row.is_system).slice(-privacy.K2C_WINDOW)
        .map(({ row, id }) => `[${id}] ${row.name ?? ''}: ${row.mes ?? ''}`).join('\n');
      const items = privacy.privacyItems(parse.stripChannelNoise(await model(privacy.k2PrivacyPrompt(transcript, summary.text))));
      const before = protect.filter((row) => row.messageId < summary.messageId);
      const secrets = [...held.heldSecrets(before, cast), ...privacyKit.privacySecrets(items, cast)];
      if (held.keptFrom(summary.text, secrets, null)) acts.push(summary.messageId);
    }
    return acts;
  };
  return { kit, markers, privacyActs, cast };
}

export const llamaChat = (base: string, maxTokens = 256): PrivacyModel => async (prompt) => {
  const response = await fetch(`${base.replace(/\/$/, '')}/v1/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], max_tokens: maxTokens, temperature: 0, chat_template_kwargs: { enable_thinking: false } }),
  });
  if (!response.ok) throw new Error(`privacy read ${response.status} at ${base}`);
  const body = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  return String(body.choices?.[0]?.message?.content ?? '');
};
