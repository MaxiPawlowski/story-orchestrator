import fs from 'node:fs/promises';
import path from 'node:path';
import { digest, ownsReference } from './files.mjs';
import { ComfyJobs } from './jobs.mjs';

export const PREP_NODES = Object.freeze(['LoadImage', 'UNETLoader', 'QwenImage21Cache', 'CLIPLoader', 'VAELoader', 'TextEncodeQwenImage21', 'EmptySD3LatentImage',
    'KSampler', 'VAEDecode', 'ImageScale', 'EmptyImage', 'ImageBlend', 'AdjustBrightness', 'AdjustContrast', 'SaveImage']);
export const FOCUS_FOLDER = 'so-focus';
export const PREP_FOLDER = 'so-prep';
export const CANDIDATE_FOLDER = 'so-prep-candidates';
const KEY = /^[a-f0-9]{16}$/;
const STORY = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
const FILE = /^[^\\/:*?"<>|\u0000-\u001f]{1,120}\.png$/;
const STATUSES = new Set(['pending', 'running', 'done', 'graded', 'rejected', 'failed']);
const MAX_ROWS = 2000;
const MAX_BYTES = 24 * 1024 * 1024;
const allowed = new Set(PREP_NODES);
const isPng = (bytes) => bytes.length > 8 && bytes.readUInt32BE(0) === 0x89504e47;

export const prepPrefixFor = (key) => `so_prep_${key}`;

export async function validatePrepGraph(graph, key, owns) {
    if (!KEY.test(key ?? '')) throw new Error('The preparation key is invalid.');
    if (!graph || typeof graph !== 'object' || Array.isArray(graph) || Object.keys(graph).length > 64) throw new Error('Invalid preparation recipe.');
    let saves = 0;
    for (const node of Object.values(graph)) {
        if (!node || !allowed.has(node.class_type) || !node.inputs || typeof node.inputs !== 'object') throw new Error('The preparation recipe contains an unsupported node.');
        if (node.class_type === 'LoadImage' && !(await owns(node.inputs.image))) throw new Error('This picture does not belong to this user. Upload it first.');
        if (node.class_type === 'SaveImage') {
            saves += 1;
            if (node.inputs.filename_prefix !== prepPrefixFor(key)) throw new Error('A prepared picture needs its owned output prefix.');
        }
    }
    if (saves !== 1) throw new Error('A preparation recipe saves exactly one picture.');
}

const ledgerFile = (dirs, story) => path.join(dirs.files, PREP_FOLDER, `${story}.json`);
const ownedFile = (dirs) => path.join(dirs.files, PREP_FOLDER, 'owned.json');

export const destinationOf = (dirs, dest) => {
    if (!dest || !FILE.test(dest.file ?? '') || dest.file.startsWith('.')) throw new Error('A prepared picture needs a plain .png file name.');
    if (dest.kind === 'background') return { abs: path.join(dirs.backgrounds, dest.file), url: `/backgrounds/${encodeURIComponent(dest.file)}`, id: `background/${dest.file}` };
    if (dest.kind === 'candidate') return { abs: path.join(dirs.userImages, CANDIDATE_FOLDER, dest.file), url: `/user/images/${CANDIDATE_FOLDER}/${encodeURIComponent(dest.file)}`, id: `candidate/${dest.file}` };
    if (dest.kind === 'focus') return { abs: path.join(dirs.userImages, FOCUS_FOLDER, dest.file), url: `/user/images/${FOCUS_FOLDER}/${encodeURIComponent(dest.file)}`, id: `focus/${dest.file}` };
    throw new Error('A prepared picture goes to the backgrounds or the focus shots.');
};

const readJson = (file, fallback) => fs.readFile(file, 'utf8').then(JSON.parse).catch((error) => {
    if (error.code === 'ENOENT') return fallback;
    throw error;
});

const writeJson = async (file, value) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.part`;
    await fs.writeFile(temp, JSON.stringify(value, null, 1));
    await fs.rename(temp, file);
};

export async function readLedger(dirs, story) {
    if (!STORY.test(story ?? '')) throw new Error('The story id is invalid.');
    const ledger = await readJson(ledgerFile(dirs, story), { story, rows: {} });
    return { story, rows: ledger.rows ?? {} };
}

export async function writeLedgerRows(dirs, story, rows) {
    if (!STORY.test(story ?? '')) throw new Error('The story id is invalid.');
    if (!rows || typeof rows !== 'object' || Array.isArray(rows)) throw new Error('Ledger rows are an object keyed by item id.');
    const ledger = await readLedger(dirs, story);
    for (const [id, row] of Object.entries(rows)) {
        if (typeof id !== 'string' || id.length > 200) throw new Error('A ledger row id is invalid.');
        if (row === null) { delete ledger.rows[id]; continue; }
        if (!row || !KEY.test(row.key ?? '') || !STATUSES.has(row.status)) throw new Error(`Ledger row ${id} needs a key and a known status.`);
        ledger.rows[id] = { key: row.key, status: row.status, attempts: Number.isInteger(row.attempts) ? row.attempts : 0,
            ...(typeof row.file === 'string' ? { file: row.file.slice(0, 200) } : {}), ...(typeof row.sha256 === 'string' ? { sha256: row.sha256.slice(0, 64) } : {}),
            ...(typeof row.reason === 'string' ? { reason: row.reason.slice(0, 300) } : {}), ...(Number.isFinite(row.ms) ? { ms: Math.round(row.ms) } : {}),
            at: new Date().toISOString() };
    }
    if (Object.keys(ledger.rows).length > MAX_ROWS) throw new Error('The preparation ledger is full.');
    await writeJson(ledgerFile(dirs, story), ledger);
    return ledger;
}

export async function savePrepared(dirs, dest, bytes) {
    if (!isPng(bytes) || bytes.length > MAX_BYTES) throw new Error('The prepared picture is not a PNG of a usable size.');
    const target = destinationOf(dirs, dest);
    const owned = await readJson(ownedFile(dirs), { files: {} });
    const exists = await fs.stat(target.abs).then(() => true, () => false);
    if (exists && !owned.files[target.id]) throw new Error(`${dest.file} already exists and was not made by Prepare story; it is left as it is.`);
    await fs.mkdir(path.dirname(target.abs), { recursive: true });
    const temp = `${target.abs}.part`;
    await fs.writeFile(temp, bytes);
    await fs.rename(temp, target.abs);
    const sha256 = digest(bytes);
    owned.files[target.id] = { sha256, at: new Date().toISOString() };
    await writeJson(ownedFile(dirs), owned);
    return { url: target.url, file: dest.file, sha256, bytes: bytes.length };
}

export async function promotePrepared(dirs, from, dest) {
    if (from?.kind !== 'candidate') throw new Error('Only a candidate picture can be promoted.');
    const source = destinationOf(dirs, from);
    const target = destinationOf(dirs, dest);
    const owned = await readJson(ownedFile(dirs), { files: {} });
    if (!owned.files[source.id]) throw new Error('This candidate was not made by Prepare story.');
    const exists = await fs.stat(target.abs).then(() => true, () => false);
    if (exists && !owned.files[target.id]) throw new Error(`${dest.file} already exists and was not made by Prepare story; it is left as it is.`);
    await fs.mkdir(path.dirname(target.abs), { recursive: true });
    await fs.rename(source.abs, target.abs);
    owned.files[target.id] = { ...owned.files[source.id], at: new Date().toISOString() };
    delete owned.files[source.id];
    await writeJson(ownedFile(dirs), owned);
    return { url: target.url, file: dest.file, sha256: owned.files[target.id].sha256 };
}

export async function preparedExists(dirs, dest) {
    const target = destinationOf(dirs, dest);
    const owned = await readJson(ownedFile(dirs), { files: {} });
    const stat = await fs.stat(target.abs).catch(() => null);
    return { exists: Boolean(stat), owned: Boolean(owned.files[target.id]), sha256: owned.files[target.id]?.sha256 ?? null, url: stat ? target.url : null };
}

export function mountPrepRoutes(router, { target, owner, makeJobs = (url) => new ComfyJobs({ url }) }) {
    const pool = new Map();
    const prepJobs = (url) => {
        if (!pool.has(url)) pool.set(url, makeJobs(url));
        return pool.get(url);
    };
    const route = (method, name, run, comfy = true) => router[method](name, async (req, res) => {
        try {
            const user = owner(req);
            const dirs = req.user?.directories;
            if (!dirs?.files || !dirs.backgrounds || !dirs.userImages) throw new Error('Open SillyTavern with a user session first.');
            const jobs = comfy ? prepJobs((await target(req)).url) : null;
            res.json(await run(req, { user, dirs, jobs }));
        } catch (error) { res.status(400).json({ error: error.message }); }
    });
    route('get', '/prep/ledger/:story', (req, { dirs }) => readLedger(dirs, req.params.story), false);
    route('post', '/prep/ledger/:story', (req, { dirs }) => writeLedgerRows(dirs, req.params.story, req.body.rows), false);
    route('post', '/prep/exists', async (req, { dirs }) => ({ files: await Promise.all((req.body.files ?? []).slice(0, MAX_ROWS).map((dest) => preparedExists(dirs, dest).then((found) => ({ ...dest, ...found }), (error) => ({ ...dest, error: error.message })))) }), false);
    route('post', '/prep/promote', (req, { dirs }) => promotePrepared(dirs, req.body.from, req.body.dest), false);
    route('post', '/prep/jobs', async (req, { user, jobs }) => {
        await validatePrepGraph(req.body.graph, req.body.key, (name) => ownsReference(user, name));
        const job = await jobs.submit(user, req.body.id, req.body.graph);
        if (jobs.jobs.has(req.body.id)) jobs.jobs.get(req.body.id).prepKey = req.body.key;
        return job;
    });
    route('get', '/prep/jobs/:id', (req, { user, jobs }) => jobs.poll(user, req.params.id));
    route('post', '/prep/jobs/:id/cancel', (req, { user, jobs }) => jobs.cancel(user, req.params.id));
    route('post', '/prep/jobs/:id/save', async (req, { user, dirs, jobs }) => {
        const job = jobs.get(user, req.params.id);
        if (job.status !== 'complete' || !job.promptId) throw new Error('This picture is not finished.');
        if (!job.prepKey || job.prepKey !== req.body.key) throw new Error('This picture was rendered for another item.');
        const result = await jobs.result(user, req.params.id);
        return savePrepared(dirs, req.body.dest, Buffer.from(result.data, 'base64'));
    });
}
