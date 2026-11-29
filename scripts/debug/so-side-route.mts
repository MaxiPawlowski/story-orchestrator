import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { evaluateInST } from './lib/evaluate.mts';
import { runCli, hasHelpFlag, stripCommonArgs } from './lib/cli.mts';
import { saveSettingsNow } from './lib/settingsSave.mts';

export const SIDE_PROFILES = ['Story Orchestrator Memory RunPod', 'Image Director'];
export const ROUTES: Record<string, string> = { gpu0: 'http://127.0.0.1:18890', gpu1: 'http://127.0.0.1:18087' };
const BACKUP_DIR = 'C:/dev/backups/story-orchestrator/side-route';

const USAGE = `Usage: node so-side-route.mts status | gpu0 | gpu1

Moves the side-pass connection profiles (${SIDE_PROFILES.join(', ')}) of the open ST between the
rented box's GPU 0 controller (${ROUTES.gpu0}) and its GPU-1 lane server (${ROUTES.gpu1}, pod 7 tunnel).
Replies keep their own profiles. Each move writes a backup of the previous URLs to ${BACKUP_DIR}.`;

interface ProfileRow { id: string; name: string; url: string | null }

export const planMove = (rows: ProfileRow[], target: string): Array<{ id: string; name: string; from: string | null; to: string }> =>
  rows.filter((row) => SIDE_PROFILES.includes(row.name) && row.url !== target).map((row) => ({ id: row.id, name: row.name, from: row.url, to: target }));

const readProfiles = (page) => evaluateInST(page, () => {
  const ctx = (globalThis as any).SillyTavern.getContext();
  return (ctx.extensionSettings.connectionManager?.profiles ?? []).map((profile) => ({ id: profile.id, name: profile.name, url: profile['api-url'] ?? null }));
}) as Promise<ProfileRow[]>;

const writeUrls = (page, moves: Array<{ id: string; to: string }>) => evaluateInST(page, (list) => {
  const ctx = (globalThis as any).SillyTavern.getContext();
  for (const move of list) {
    const profile = ctx.extensionSettings.connectionManager.profiles.find((entry) => entry.id === move.id);
    if (profile) profile['api-url'] = move.to;
  }
  return list.length;
}, moves);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mode] = stripCommonArgs(process.argv.slice(2));
  if (!mode || hasHelpFlag() || !(mode === 'status' || mode in ROUTES)) {
    console.log(USAGE);
    process.exit(mode ? 0 : 1);
  }
  runCli(async (page) => {
    const out = await route(page, mode);
    console.log(JSON.stringify(out, null, 2));
    return { ok: true };
  });
}

async function route(page, mode: string) {
  const rows = await readProfiles(page);
  const side = rows.filter((row) => SIDE_PROFILES.includes(row.name));
  if (mode === 'status') return { side };
  const moves = planMove(rows, ROUTES[mode]);
  if (!moves.length) return { mode, moved: 0, side };
  await mkdir(BACKUP_DIR, { recursive: true });
  const backup = join(BACKUP_DIR, `before-${mode}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  await writeFile(backup, `${JSON.stringify({ at: new Date().toISOString(), side }, null, 2)}\n`);
  await writeUrls(page, moves);
  const saved = await saveSettingsNow(page);
  return { mode, moved: moves.length, moves, backup, saved: saved.status, side: (await readProfiles(page)).filter((row) => SIDE_PROFILES.includes(row.name)) };
}
