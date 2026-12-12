import type { ServedBuildRead } from "@services/stHost/servedBuild";

export interface BuildMismatch {
  running: string;
  installed: string;
}

let mismatch: BuildMismatch | null = null;

export const buildMismatchOf = (read: ServedBuildRead): BuildMismatch | null =>
  read.running && read.installed && read.running !== read.installed ? { running: read.running, installed: read.installed } : null;

export const servedBuildMismatch = (): BuildMismatch | null => mismatch;

export async function checkServedBuild(read: () => Promise<ServedBuildRead>): Promise<BuildMismatch | null> {
  mismatch = await read().then(buildMismatchOf, () => null);
  return mismatch;
}
