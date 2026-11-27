import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dedupe, emptyCorpus, loadLaneCorpus, loadProse, loadSessionCorpus, readChatFile, repairCorpus, scoreCorpus } from './lib/proseCorpus.mts';

const USAGE = `Usage: node scripts/debug/so-prose-measures.mts <corpus|score|diff|repair> ...

v3.0 59 D1 + 64 E1 offline prose measures (src/polish/measures.ts). Prints counts only, never text.
  corpus [--root C:/dev/so-lanes ...] [--sessions C:/dev/so-sessions.git]
          replies of every lane group chat and archived session chat (deduplicated), and SO's own summaries
          (scene, arc, chapter, canon, era) from each chat's story metadata
  score <chat.jsonl|chat-full.json> ...   the same counts for named chat files
  diff <a> <b>                            per-1,000-word change from arm a to arm b (chat files)
  repair [--root ...] [--sessions ...] [chat files]  59 D2 offline: gaze and dash counts before and after
          src/polish/proseRepair.ts on the same replies (chat files given = only those)`;

const values = (args: string[], name: string) => args.flatMap((arg, at) => (arg === name && args[at + 1] ? [args[at + 1]] : []));
const positional = (args: string[]) => args.filter((arg, at) => !arg.startsWith('--') && !(at > 0 && args[at - 1].startsWith('--')));

const scoreFiles = async (files: string[]) => {
  const corpus = emptyCorpus();
  for (const file of files) readChatFile(file, corpus);
  return scoreCorpus(await loadProse(), dedupe(corpus));
};

const main = async () => {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'corpus') {
    const corpus = emptyCorpus();
    const roots = values(args, '--root');
    loadLaneCorpus(roots.length ? roots : ['C:/dev/so-lanes'], corpus);
    loadSessionCorpus(values(args, '--sessions')[0] ?? 'C:/dev/so-sessions.git', corpus);
    console.log(JSON.stringify(scoreCorpus(await loadProse(), dedupe(corpus)), null, 1));
  } else if (command === 'repair') {
    const corpus = emptyCorpus();
    if (positional(args).length) for (const file of positional(args)) readChatFile(file, corpus);
    else {
      const roots = values(args, '--root');
      loadLaneCorpus(roots.length ? roots : ['C:/dev/so-lanes'], corpus);
      loadSessionCorpus(values(args, '--sessions')[0] ?? 'C:/dev/so-sessions.git', corpus);
    }
    console.log(JSON.stringify(repairCorpus(await loadProse(), dedupe(corpus)), null, 1));
  } else if (command === 'score' && positional(args).length) {
    console.log(JSON.stringify(await scoreFiles(positional(args)), null, 1));
  } else if (command === 'diff' && positional(args).length === 2) {
    const [a, b] = positional(args);
    const prose = await loadProse();
    const left = await scoreFiles([a]);
    const right = await scoreFiles([b]);
    console.log(JSON.stringify({ version: prose.PROSE_MEASURES_VERSION, replies: prose.diffTallies(left.replies, right.replies), summaries: prose.diffTallies(left.allSummaries, right.allSummaries) }, null, 1));
  } else {
    console.log(USAGE);
    process.exit(command ? 1 : 0);
  }
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
