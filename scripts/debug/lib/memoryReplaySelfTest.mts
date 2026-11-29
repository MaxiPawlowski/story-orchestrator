// v3.0 66 stage 1: wiring self-test of the replay driver against the real product read path, on a public fixture story and a
// synthetic session (no recorded session, no model). The expected prompt is built from hand-written state; the replay must
// reach the same bytes by rebuilding that state from a session whose memory moved on afterwards.

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARMS, armOf, complete, K3A_ADD, K4A_ATTRIBUTION, privacyItems, promptParity, promptSections, wirePrompt, wireTemplate, type FetchLike, type RecordedSession } from './memoryReplay.mts';
import { loadProduct, type ReadInputs } from './memoryReplayProduct.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const fixture = (name: string) => JSON.parse(readFileSync(join(ROOT, 'test/fixtures', name), 'utf-8'));

const entry = (id: string, tier: string, text: string, createdAt: number, extra: Record<string, unknown> = {}) => ({
  id, tier, text, type: tier === 'facts' ? 'fact' : 'detail', importance: 2, expiration: 'permanent', entities: [], confidence: 1, activationTriggers: [], evidence: text,
  createdAt, messageId: createdAt, recallCount: 0, provenance: { source: 'extractor', messageId: createdAt, boundary: createdAt, pass: 'shared-read', validity: 'live' }, ...extra,
});

export function syntheticSession(): { session: RecordedSession; expected: Omit<ReadInputs, 'story' | 'chat'> } {
  const story = fixture('extractor.story.json');
  const transcript = fixture('extractor.transcript.json') as Array<{ index: number; speaker: string; text: string }>;
  const chat = [
    { name: 'Max', is_user: true, mes: 'I walk up to the cellar door.' },
    { name: 'Mara', is_user: false, mes: 'Mara waits by the door with a lantern.' },
    { name: 'Max', is_user: true, mes: 'Is it locked?' },
    { name: 'Mara', is_user: false, mes: 'It is. The key hangs on a hook nearby.' },
    ...transcript.map((row) => ({ name: row.speaker, is_user: row.speaker === 'Max', mes: row.text })),
  ];
  const base = { blackboard: { values: {}, versions: {}, latched: {} }, activeCheckpointId: 'start', visitedAnchors: ['start'], visitedPath: ['start'], boundary: 0, lastMessageId: -1, chatLength: 0 };
  const at1 = { ...base, boundary: 1, lastMessageId: 3, chatLength: 4 };
  const at2 = { ...base, boundary: 2, lastMessageId: 5, chatLength: 6 };
  const kept = entry('m-kept', 'facts', 'Mara keeps the cellar key on a hook by the door.', 1);
  const folded = entry('m-folded', 'session_details', 'Mara carries a lantern to the cellar door.', 1);
  const superseded = entry('m-sup', 'facts', 'The cellar door is locked.', 1);
  const later = entry('m-later', 'facts', 'Max now holds the brass key.', 2);
  const memory = {
    entries: [kept, { ...superseded, supersededBy: 'm-later', supersededAt: { boundary: 2, messageId: 5 } }, later],
    derived: [{ boundary: 2, messageId: 5, kind: 'scene_summary', inputs: [], range: { from: 0, to: 5 }, removed: [folded] }],
    arcs: [{ id: 'a1', text: 'Find out what is in the cellar.', status: 'resolved', entities: [], openedAt: 1, resolvedAt: 2, resolvedMessageId: 5 }],
    ledger: [{ id: 'l1', entity: 'Cellar', entityType: 'place', field: 'status', value: 'locked', createdAt: 1, messageId: 3, provenance: { source: 'extractor', messageId: 3, boundary: 1, pass: 'shared-read', validity: 'live' } }],
    epistemic: [],
  };
  const settings = { memory: { enabled: true, epistemicLedgerCapable: true, neighbourRead: true, readKeys: true, relationRows: true, socialActs: true, promises: true }, extraction: {} };
  const expected = {
    state: { ...at1, at: 1000 },
    window: { from: 0, to: 3 },
    scopeKeys: ['location', 'mara_trust', 'player_has_key'],
    facts: [kept, superseded].map((row) => ({ text: row.text, evidence: row.evidence, importance: row.importance, boundary: row.createdAt, messageId: row.messageId })),
    firedTransitions: [],
    openArcs: ['Find out what is in the cellar.'],
    openPromises: [],
    epistemicLedgerCapable: true,
    entities: ['Cellar'],
    readPrompt: {},
    readMemory: { neighbours: true, keys: true, relations: true, acts: true, entries: [folded, kept, superseded] as never[] },
  };
  const session: RecordedSession = {
    session: 'synthetic', story, chat, memory, settings, promises: { rows: [] }, payloads: [], calls: [],
    history: { base, log: [{ at: 1000, boundary: 1, after: at1 }, { at: 3000, boundary: 2, after: at2 }] },
    reads: [],
  };
  return { session, expected };
}

export async function selfTest() {
  const product = await loadProduct();
  const { session, expected } = syntheticSession();
  const want = await product.buildRead({ ...expected, story: session.story, chat: session.chat });
  session.reads.push({ index: 0, at: 2000, startedAt: 1500, messageId: 3, reason: 'cadence', window: expected.window, scope: expected.scopeKeys, judged: [], prompt: want.prompt, rawResponse: 'NO_DELTA' });
  const inputs = product.readInputsFor(session, session.reads[0]);
  const rebuilt = await product.buildRead(inputs);
  const parity = promptParity(want.prompt, rebuilt.prompt);
  const stable = await product.buildRead({ ...product.readInputsFor(session, session.reads[0]), readPrompt: { readLayout: 'stable-first' } });
  const template = wireTemplate({ prompt: `<|turn>user\n${want.prompt}<turn|>\n<|turn>model\n`, body: { temperature: 0.1, n_predict: 2048, stop: ['<turn|>'], api_server: 'x' } }, want.prompt);
  const posted: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fake: FetchLike = async (url, init) => {
    posted.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ content: 'FACT importance=2 text="Max holds the brass key." evidence="I lift the brass key from the hook and show it to Mara."\nSCENE_NONE', stop_type: 'eos' }), text: async () => '' };
  };
  const windowInputs = product.windowInputsFor(session, { from: 4, to: 5 });
  const inWindow = entry('m-inwin', 'facts', 'Max lifts the brass key from its hook.', 1, { messageId: 4 });
  const covered: RecordedSession = { ...session, memory: { ...session.memory, entries: [...session.memory.entries, inWindow] },
    reads: [...session.reads, { index: 1, at: 2600, startedAt: 2500, messageId: 5, reason: 'cadence', window: { from: 3, to: 5 }, scope: expected.scopeKeys, judged: [], prompt: '', rawResponse: null }] };
  const atStart = product.windowInputsFor(covered, { from: 4, to: 5 });
  const atEnd = product.windowInputsFor(covered, { from: 4, to: 5 }, { context: 'end' });
  const factTexts = (built: ReadInputs) => built.facts.map((fact) => fact.text);
  const control = await ARMS.control.run({ inputs: windowInputs, build: async (inputs) => (await product.buildRead(inputs)).prompt, call: (_pass, prompt) => complete('http://fake:1', template as never, prompt, fake) });
  const context = { inputs: windowInputs, build: async (built: typeof windowInputs) => (await product.buildRead(built)).prompt, call: (_pass: string, prompt: string) => complete('http://fake:1', template as never, prompt, fake), clean: product.clean };
  const k1 = await armOf('K1').run(context);
  const k3 = await armOf('K3').run(context);
  const k4 = await armOf('K4').run(context);
  const k4a = await armOf('K4a').run(context);
  const k3a = await armOf('K3a').run({ ...context, sources: product.sources });
  const productPrompts: string[] = [];
  const focusedInputs = { ...windowInputs, readMemory: { ...(windowInputs.readMemory as NonNullable<typeof windowInputs.readMemory>), focused: true } };
  const productK4 = await product.runRead(focusedInputs, (prompt) => { productPrompts.push(prompt); return complete('http://fake:1', template as never, prompt, fake); });
  const items = privacyItems('[hiding] Mara from everyone | the cellar key hangs on the hook behind the barrel\nNONE');
  const privacyHeld = product.heldFromItems(session, items);
  const rows = product.parseRows(control.answer);
  const durableRows = product.parseRows('MEMORY type=scene durable=yes importance=2 expiration=session text="The cellar door is now open." evidence="x"', { durableField: true });
  const typeRows = product.parseRows('MEMORY type=scene durable=yes importance=2 expiration=session text="The cellar door is now open." evidence="x"');
  const checks = {
    rebuildExact: parity.exact,
    diverging: parity.diverging,
    laterRowAbsent: !rebuilt.prompt.includes('Max now holds the brass key.'),
    foldedRowRestored: (inputs.readMemory?.entries ?? []).map((row) => row.id).join(',') === 'm-folded,m-kept,m-sup',
    supersedeUndone: inputs.facts.length === 2,
    resolvedArcReopened: rebuilt.prompt.includes('[arc] Find out what is in the cellar.'),
    stableFirstReorders: stable.prompt !== want.prompt && promptSections(stable.prompt).findIndex((section) => section.name === 'rules') < promptSections(stable.prompt).findIndex((section) => section.name === 'checkpoint'),
    wireWrapped: posted[0]?.url === 'http://fake:1/completion' && posted[0]?.body.prompt === wirePrompt(template as never, control.passes[0].prompt) && !('api_server' in (posted[0]?.body ?? {})),
    windowPromptHasWindow: control.passes[0].prompt.includes('[4] Max') && !control.passes[0].prompt.includes('[3] Mara'),
    answerParsed: rows.some((row) => row.tier === 'facts' && row.text.includes('brass key')),
    k1AsksDurable: k1.passes[0].prompt.includes('durable=<yes|no>') && !control.passes[0].prompt.includes('durable=<yes|no>'),
    durableFieldFilesFacts: durableRows[0]?.tier === 'facts' && typeRows[0]?.tier === 'session_details',
    k3VerifyPass: k3.passes.length === 2 && k3.passes[1].prompt.startsWith('[MEMORY CHECK') && k3.passes[1].prompt.includes('[m1] FACT'),
    k4ThreePasses: k4.passes.map((pass) => pass.pass).join(',') === 'deltas,knowledge,memory' && k4.passes.every((pass) => pass.prompt.includes('THIS PASS:')),
    k4aProductParity: productK4.prompt === control.passes[0].prompt && productPrompts.length === 3 && productPrompts.every((prompt, at) => prompt === k4a.passes[at].prompt)
      && productK4.answer === k4a.answer && productK4.passes.map((pass) => pass.pass).join(',') === 'deltas,knowledge,memory',
    k4aAttribution: k4a.passes.map((pass) => pass.prompt.includes(K4A_ATTRIBUTION)).join(',') === 'true,false,true' && !k4.passes.some((pass) => pass.prompt.includes(K4A_ATTRIBUTION)),
    k3aVerifyPass: k3a.passes.length === 2 && k3a.passes[1].prompt.includes(K3A_ADD) && k3a.answer.includes('brass key'),
    windowEndLeaks: factTexts(atEnd).includes(inWindow.text) && factTexts(atEnd).includes('Max now holds the brass key.') && atEnd.state.boundary === 2,
    windowStartClean: !factTexts(atStart).includes(inWindow.text) && !factTexts(atStart).includes('Max now holds the brass key.')
      && factTexts(atStart).includes('Mara keeps the cellar key on a hook by the door.') && atStart.state.boundary === 1 && atStart.window.from === 4,
    k2cPrivacyHeld: items.length === 1 && privacyHeld.length === 1 && product.keptFrom('Mara hides the cellar key on the hook behind the barrel.', privacyHeld as never[], null)
      && !product.keptFrom('Max walks to the door.', privacyHeld as never[], null),
  };
  return { ok: Object.entries(checks).every(([key, value]) => key === 'diverging' || value === true), checks };
}
