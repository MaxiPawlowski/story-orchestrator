import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { FOCUS_FOLDER, destinationOf, preparedExists, prepPrefixFor, promotePrepared, readLedger, savePrepared, validatePrepGraph, writeLedgerRows } from './prep.mjs';
import { testTempDir } from '../../scripts/lib/testTemp.mjs';

const KEY = 'ab'.repeat(8);
const png = (size = 32) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(size)]);
const dirsFor = async () => {
    const root = await testTempDir('so-prep-');
    const dirs = { files: path.join(root, 'files'), backgrounds: path.join(root, 'backgrounds'), userImages: path.join(root, 'images') };
    await fs.mkdir(dirs.backgrounds, { recursive: true });
    return dirs;
};
const save = (prefix = prepPrefixFor(KEY)) => ({ class_type: 'SaveImage', inputs: { filename_prefix: prefix, images: ['8', 0] } });

test('a prep recipe takes only allowed nodes, owned inputs and exactly one owned save', async () => {
    const owns = async (name) => name === 'story-orchestrator/mine.png';
    await validatePrepGraph({ 1: { class_type: 'LoadImage', inputs: { image: 'story-orchestrator/mine.png' } }, 9: save() }, KEY, owns);
    await assert.rejects(validatePrepGraph({ 9: save() }, 'short', owns), /key is invalid/);
    await assert.rejects(validatePrepGraph({ 1: { class_type: 'CheckpointLoaderSimple', inputs: {} }, 9: save() }, KEY, owns), /unsupported node/);
    await assert.rejects(validatePrepGraph({ 1: { class_type: 'LoadImage', inputs: { image: 'theirs.png' } }, 9: save() }, KEY, owns), /does not belong/);
    await assert.rejects(validatePrepGraph({ 9: save('so_prep_other') }, KEY, owns), /owned output prefix/);
    await assert.rejects(validatePrepGraph({ 8: save(), 9: save() }, KEY, owns), /exactly one/);
});

test('a destination is a plain png in the backgrounds or the focus folder', async () => {
    const dirs = await dirsFor();
    assert.equal(destinationOf(dirs, { kind: 'background', file: 'tavern day__night.png' }).url, '/backgrounds/tavern%20day__night.png');
    assert.equal(destinationOf(dirs, { kind: 'focus', file: 'so-focus-x.png' }).abs, path.join(dirs.userImages, FOCUS_FOLDER, 'so-focus-x.png'));
    for (const file of ['../evil.png', 'a/b.png', 'x.jpg', '.hidden.png']) assert.throws(() => destinationOf(dirs, { kind: 'background', file }));
    assert.throws(() => destinationOf(dirs, { kind: 'characters', file: 'x.png' }));
});

test('a prepared picture never overwrites a file Prepare story did not make, and may replace its own', async () => {
    const dirs = await dirsFor();
    await fs.writeFile(path.join(dirs.backgrounds, 'mine.png'), 'owner art');
    await assert.rejects(savePrepared(dirs, { kind: 'background', file: 'mine.png' }, png()), /left as it is/);
    assert.equal(await fs.readFile(path.join(dirs.backgrounds, 'mine.png'), 'utf8'), 'owner art');
    const first = await savePrepared(dirs, { kind: 'background', file: 'tavern.png' }, png(16));
    const second = await savePrepared(dirs, { kind: 'background', file: 'tavern.png' }, png(40));
    assert.notEqual(first.sha256, second.sha256);
    assert.deepEqual(await preparedExists(dirs, { kind: 'background', file: 'tavern.png' }), { exists: true, owned: true, sha256: second.sha256, url: '/backgrounds/tavern.png' });
    await assert.rejects(savePrepared(dirs, { kind: 'focus', file: 'x.png' }, Buffer.from('not a png')), /not a PNG/);
});

test('the ledger merges rows per story, drops a null row and refuses an unknown status', async () => {
    const dirs = await dirsFor();
    assert.deepEqual(await readLedger(dirs, 'demo'), { story: 'demo', rows: {} });
    await writeLedgerRows(dirs, 'demo', { 'place:tavern': { key: KEY, status: 'done', attempts: 1, file: 'tavern.png' }, 'place:forest': { key: KEY, status: 'pending' } });
    await writeLedgerRows(dirs, 'demo', { 'place:forest': null, 'focus:x': { key: KEY, status: 'rejected', reason: 'hands' } });
    const ledger = await readLedger(dirs, 'demo');
    assert.deepEqual(Object.keys(ledger.rows).sort(), ['focus:x', 'place:tavern']);
    assert.equal(ledger.rows['focus:x'].reason, 'hands');
    await assert.rejects(writeLedgerRows(dirs, 'demo', { y: { key: KEY, status: 'maybe' } }), /known status/);
    await assert.rejects(readLedger(dirs, '../x'), /story id/);
});

test('a candidate is promoted to its final name only when it is ours and the target is ours or free', async () => {
    const dirs = await dirsFor();
    const candidate = { kind: 'candidate', file: `${KEY}.png` };
    await savePrepared(dirs, candidate, png(20));
    const done = await promotePrepared(dirs, candidate, { kind: 'background', file: 'forest__rain.png' });
    assert.equal(done.url, '/backgrounds/forest__rain.png');
    assert.equal((await preparedExists(dirs, candidate)).exists, false);
    await savePrepared(dirs, candidate, png(24));
    await fs.writeFile(path.join(dirs.backgrounds, 'owner.png'), 'owner art');
    await assert.rejects(promotePrepared(dirs, candidate, { kind: 'background', file: 'owner.png' }), /left as it is/);
    await assert.rejects(promotePrepared(dirs, { kind: 'focus', file: 'x.png' }, { kind: 'background', file: 'y.png' }), /Only a candidate/);
});
