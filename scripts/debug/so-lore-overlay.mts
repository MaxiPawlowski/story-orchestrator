import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { requireStRoot } from "../lib/stRoot.mjs";
import { joinChatFile, mergeOverlay, planOverlayMove, splitChatFile, storyOf, type ChatBlob, type WorldBook } from "./lib/loreOverlayMove.mts";

const USAGE = `Usage: node scripts/debug/so-lore-overlay.mts migrate --chat <chatId> --book <name> --build <campaign build json>
         [--data-root <dir>] [--story <id>] [--backup-dir <dir>] [--adopt-unstamped] [--write] [--allow-running] [--st-url <url>] [--verbose]

v3.0 plan 77. Curator changes now live in each chat's own overlay; a book the old curator patched in place still
holds one playthrough's state for every chat. This command diffs the installed book against the campaign build:
- an entry whose text or on/off switch differs becomes an overlay row of --chat (the chat keeps its state);
- an entry only in the installed book, stamped {{// so:created <chat>}} for --chat, becomes an overlay entry of it
  (stamp dropped); one stamped for another chat is reported and left out; an unstamped one blocks --write unless
  --adopt-unstamped puts it in --chat's overlay;
- with --write: copies the installed book and the chat file to --backup-dir/lore-overlay-<time>/, writes the rows
  into the chat's story state (extras.stagecraft.overlay), then writes the build over the installed book.
Without --write nothing is written (dry run). --write refuses while SillyTavern answers at --st-url
(default http://127.0.0.1:8000): an open page would save its old copy of the chat over this.
--data-root defaults to <ST root>/data/default-user; --backup-dir to C:\\dev\\backups\\story-orchestrator.
Output names entries by uid only; --verbose adds titles.`;

const fail = (message: string): never => {
  process.stderr.write(`${message}\n`);
  process.exit(1);
};

const readJson = <T,>(path: string): T => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")) as T;

const findFile = (dir: string, name: string): string | null => {
  if (!existsSync(dir)) return null;
  const wanted = name.toLowerCase();
  const found = readdirSync(dir).find((file) => file.toLowerCase() === wanted);
  return found ? join(dir, found) : null;
};

const chatFile = (dataRoot: string, chatId: string): string | null => {
  const group = findFile(join(dataRoot, "group chats"), `${chatId}.jsonl`);
  if (group) return group;
  const chats = join(dataRoot, "chats");
  if (!existsSync(chats)) return null;
  for (const dir of readdirSync(chats, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const found = findFile(join(chats, dir.name), `${chatId}.jsonl`);
    if (found) return found;
  }
  return null;
};

const stAnswers = async (url: string): Promise<boolean> => {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
};

const writeAtomic = (path: string, text: string) => {
  const temp = `${path}.so-lore-overlay.tmp`;
  writeFileSync(temp, text, "utf8");
  renameSync(temp, path);
};

async function moveToOverlay(argv: string[]) {
  const { values } = parseArgs({
    args: argv,
    options: {
      chat: { type: "string" }, book: { type: "string" }, build: { type: "string" }, "data-root": { type: "string" }, story: { type: "string" },
      "backup-dir": { type: "string" }, "adopt-unstamped": { type: "boolean" }, write: { type: "boolean" }, "allow-running": { type: "boolean" },
      "st-url": { type: "string" }, verbose: { type: "boolean" },
    },
  });
  const chatId = values.chat ?? fail("--chat is required");
  const book = values.book ?? fail("--book is required");
  const buildPath = values.build ?? fail("--build is required");
  const dataRoot = values["data-root"] ?? join(requireStRoot(), "data", "default-user");
  const bookPath = findFile(join(dataRoot, "worlds"), `${book}.json`) ?? fail(`no lorebook file "${book}.json" under ${join(dataRoot, "worlds")}`);
  const chatPath = chatFile(dataRoot, chatId) ?? fail(`no chat file "${chatId}.jsonl" under ${dataRoot}`);
  const build = readJson<WorldBook>(buildPath);
  if (!build?.entries || typeof build.entries !== "object") fail(`${buildPath} is not a lorebook (no entries)`);
  const current = readJson<WorldBook>(bookPath);
  const raw = readFileSync(chatPath, "utf8");
  const { header, rest } = splitChatFile(raw);
  const metadata = (header.chat_metadata ?? {}) as Record<string, unknown>;
  const blob = metadata.story_orchestrator as ChatBlob | undefined;
  if (!blob) fail(`chat ${chatId} holds no story state`);
  const story = storyOf(blob!, chatId, values.story);
  if (story.problem) fail(story.problem);
  const record = blob!.stories[story.id];
  const stagecraft = record.extras!.stagecraft!;
  const curatorBooks = (record.pinnedStory?.stagecraft?.lorebooks ?? []).map((name) => name.toLowerCase());
  const plan = planOverlayMove({ book, chatId, current, build, existing: stagecraft.overlay, adoptUnstamped: values["adopt-unstamped"] === true });
  const titles = (uids: number[]) => (values.verbose ? uids.map((uid) => `${uid} ${String(current.entries[uid]?.comment ?? build.entries[uid]?.comment ?? "")}`) : uids);
  const report = {
    mode: values.write ? "write" : "dry-run",
    chat: chatId, story: story.id, book: basename(bookPath), chatFile: chatPath,
    curatorBook: curatorBooks.includes(book.toLowerCase()),
    entries: { installed: Object.keys(current.entries).length, build: Object.keys(build.entries).length },
    overlayRows: plan.rows.length,
    patched: titles(plan.patched),
    created: titles(plan.created),
    replacedExistingRows: plan.replaced,
    foreignCreated: plan.foreignCreated.map((row) => ({ uid: row.uid, chats: row.chats })),
    unstampedOnlyInstalled: titles(plan.unstamped),
    restoredFromBuild: titles(plan.restored),
    otherFieldsNotCarried: plan.otherFields,
  };
  if (!values.write) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }
  if (plan.unstamped.length) fail(`${JSON.stringify(report, null, 2)}\nrefused: ${plan.unstamped.length} entr(ies) only in the installed book carry no stamp; review them, then pass --adopt-unstamped to keep them in this chat's overlay, or remove them by hand`);
  const stUrl = values["st-url"] ?? "http://127.0.0.1:8000";
  if (!values["allow-running"] && await stAnswers(stUrl)) fail(`refused: SillyTavern answers at ${stUrl}; stop it first (an open page would save its old copy of the chat over this)`);
  const backupRoot = join(values["backup-dir"] ?? "C:\\dev\\backups\\story-orchestrator", `lore-overlay-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  mkdirSync(backupRoot, { recursive: true });
  copyFileSync(bookPath, join(backupRoot, basename(bookPath)));
  copyFileSync(chatPath, join(backupRoot, basename(chatPath)));
  stagecraft.overlay = mergeOverlay(stagecraft.overlay, plan, book);
  writeAtomic(chatPath, joinChatFile(header, rest));
  writeAtomic(bookPath, `${JSON.stringify(build, null, 4)}\n`);
  const check = splitChatFile(readFileSync(chatPath, "utf8"));
  const kept = ((check.header.chat_metadata as Record<string, unknown>).story_orchestrator as ChatBlob).stories[story.id].extras?.stagecraft?.overlay?.length ?? 0;
  const restored = Object.keys(readJson<WorldBook>(bookPath).entries).length;
  process.stdout.write(`${JSON.stringify({ ...report, backup: backupRoot, written: { overlayRows: kept, bookEntries: restored } }, null, 2)}\n`);
}

const [command, ...rest] = process.argv.slice(2);
if (command === "migrate") await moveToOverlay(rest);
else {
  process.stdout.write(`${USAGE}\n`);
  if (command && command !== "--help" && command !== "-h") process.exit(1);
}
