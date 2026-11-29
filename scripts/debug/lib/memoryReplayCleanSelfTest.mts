import { pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARMS, complete, wireTemplate, type FetchLike } from './memoryReplay.mts';
import { armOf, filingCounts, withClean, type CleanFocus } from './memoryReplayClean.mts';
import { loadProduct } from './memoryReplayProduct.mts';
import { syntheticSession } from './memoryReplaySelfTest.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const load = (path: string) => import(pathToFileURL(join(ROOT, path)).href);

export async function loadCleanFocus(): Promise<CleanFocus> {
  const focused = await load('src/extraction/focusedRead.ts');
  return { prompt: focused.passPrompt, join: focused.joinedPasses };
}

const ANSWER = [
  'DELTA q=player_has_key value=true evidence="I lift the brass key from the hook and show it to Mara."',
  'FACT importance=2 text="Max holds the brass key." evidence="I lift the brass key from the hook and show it to Mara."',
  'MEMORY type=fact importance=2 text="Max holds the brass key." evidence="I lift the brass key from the hook and show it to Mara."',
  'MEMORY type=claim speaker="Mara" importance=2 text="Mara says the cellar floods every spring." evidence="I lift the brass key"',
  '[knows] Max | the key opens the cellar',
  'SCENE_NONE',
].join('\n');

const commonPrefix = (texts: readonly string[]) => {
  let at = 0;
  while (texts.every((text) => at < text.length && text[at] === texts[0][at])) at += 1;
  return texts[0].slice(0, at);
};

export async function cleanSelfTest() {
  const product = await loadProduct();
  const focus = await loadCleanFocus();
  const { session } = syntheticSession();
  const inputs = product.windowInputsFor(session, { from: 4, to: 5 });
  const base = await product.buildRead(inputs);
  const template = wireTemplate({ prompt: `<|turn>user\n${base.prompt}<turn|>\n<|turn>model\n`, body: { temperature: 0.1, n_predict: 2048, stop: ['<turn|>'] } }, base.prompt);
  const fake: FetchLike = async () => ({ ok: true, status: 200, json: async () => ({ content: ANSWER, stop_type: 'eos' }), text: async () => '' });
  const call = (_pass: string, prompt: string) => complete('http://fake:1', template as never, prompt, fake);
  const context = { inputs, build: async (built: typeof inputs) => (await product.buildRead(built)).prompt, call, clean: product.clean, sources: product.sources, focus };
  const control = await ARMS.control.run(context);
  const c = await armOf('C').run(context);
  const cp = await armOf('C+P').run(context);
  const ck = await armOf('C+K4a').run(context);
  const productRun = async (readMemory: Record<string, unknown>) => {
    const prompts: string[] = [];
    const run = await product.runRead({ ...inputs, readMemory: readMemory as never }, (prompt) => { prompts.push(prompt); return call('read', prompt); });
    return { ...run, prompts };
  };
  const productC = await productRun(withClean(inputs).readMemory as Record<string, unknown>);
  const productCP = await productRun(withClean(inputs, true).readMemory as Record<string, unknown>);
  const productCK = await productRun({ ...(withClean(inputs).readMemory as Record<string, unknown>), focused: true });
  const head = commonPrefix(ck.passes.map((pass) => pass.prompt));
  const derived = { fact: 'permanent', relationship: 'permanent', preference: 'permanent', event: 'permanent', scene: 'scene', revelation: 'session', development: 'session', detail: 'session' };
  const filed = filingCounts('MEMORY type=revelation importance=2 expiration=permanent text="x" evidence="y"\nMEMORY type=fact importance=2 expiration=session text="x" evidence="y"\nFACT importance=2 text="x" evidence="y"',
    ['fact', 'relationship', 'preference', 'event'], derived);
  const checks = {
    controlKeepsFact: control.passes[0].prompt.includes('FACT importance=<1|2|3>') && !control.passes[0].prompt.includes('type=claim'),
    cDropsFact: !c.passes[0].prompt.includes('FACT importance=<1|2|3>') && c.passes[0].prompt.includes('MEMORY type=claim speaker=') && !c.passes[0].prompt.includes('expiration=<scene'),
    cpAsksExpiration: cp.passes[0].prompt.includes('expiration=<scene|session|permanent>') && cp.passes[0].prompt.includes('expiration=permanent: a character will need it'),
    cRecapBeforeOutput: c.passes[0].prompt.endsWith('never a fact; a private telling carries character= of the one who heard it.\nOutput:'),
    cProductParity: productC.prompts.length === 1 && productC.prompts[0] === c.passes[0].prompt && productC.answer === c.answer,
    cpProductParity: productCP.prompts.length === 1 && productCP.prompts[0] === cp.passes[0].prompt && productCP.answer === cp.answer,
    ck4aProductParity: productCK.prompt === c.passes[0].prompt && productCK.prompts.length === 3 && productCK.prompts.every((prompt, at) => prompt === ck.passes[at].prompt)
      && productCK.answer === ck.answer && productCK.passes.map((pass) => pass.pass).join(',') === 'deltas,knowledge,memory',
    ck4aSharedHead: head.includes('Transcript:') && ck.passes.every((pass) => pass.prompt.slice(head.length).split('\n').length <= 5),
    ck4aMemoryRecapOnly: ck.passes.map((pass) => pass.prompt.includes('Memory: fact, relationship')).join(',') === 'false,false,true',
    ck4aDeltasDropFact: !ck.answer.includes('FACT ') && ck.answer.includes('MEMORY type=claim') && ck.answer.includes('DELTA q='),
    filing: filed.promoted === 1 && filed.demoted === 1 && filed.factLines === 1 && filed.offContractTypes === 1 && filed.expirationDiffers === 2,
  };
  return { ok: Object.values(checks).every(Boolean), checks };
}
