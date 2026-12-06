import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOB_VERSION, joinChatFile, mergeOverlay, planOverlayMove, splitChatFile, storyOf, type WorldBook } from "./loreOverlayMove.mts";

const entry = (uid: number, content: string, extra: Record<string, unknown> = {}) => ({ uid, comment: `Entry ${uid}`, content, key: [`k${uid}`], disable: false, order: 100, ...extra });

const build: WorldBook = { entries: { 0: entry(0, "The square is quiet."), 1: entry(1, "The gate is shut."), 2: entry(2, "The well is dry.") } };

const installed: WorldBook = {
  entries: {
    0: entry(0, "The square is quiet."),
    1: entry(1, "The gate was broken by the flood."),
    2: entry(2, "The well is dry.", { disable: true, order: 50 }),
    7: entry(7, "A tinker camps by the road.\n{{// so:created chat-a | g1}}", { key: ["tinker"] }),
    8: entry(8, "A stranger's horse.\n{{// so:created chat-b}}"),
    9: entry(9, "A note the author added."),
  },
};

test("text and switch differences become the chat's rows; created entries of this chat move over without their stamp", () => {
  const plan = planOverlayMove({ book: "Town Lore", chatId: "chat-a", current: installed, build, adoptUnstamped: false });
  assert.deepEqual(plan.patched, [1, 2]);
  assert.deepEqual(plan.created, [7]);
  assert.deepEqual(plan.foreignCreated, [{ uid: 8, chats: ["chat-b"] }]);
  assert.deepEqual(plan.unstamped, [9]);
  assert.deepEqual(plan.otherFields, [{ uid: 2, fields: ["order"] }]);
  assert.deepEqual(plan.rows, [
    { lorebook: "Town Lore", uid: 1, comment: "Entry 1", content: "The gate was broken by the flood.", disabled: false },
    { lorebook: "Town Lore", uid: 2, comment: "Entry 2", content: "The well is dry.", disabled: true },
    { lorebook: "Town Lore", uid: 7, comment: "Entry 7", content: "A tinker camps by the road.", disabled: false, keys: ["tinker"], created: true },
  ]);
});

test("--adopt-unstamped keeps an unstamped installed-only entry in the chat's overlay; a build-only entry is restored", () => {
  const trimmed: WorldBook = { entries: { 1: installed.entries[1], 9: installed.entries[9] } };
  const plan = planOverlayMove({ book: "Town Lore", chatId: "chat-a", current: trimmed, build, adoptUnstamped: true });
  assert.deepEqual(plan.created, [9]);
  assert.deepEqual(plan.restored, [0, 2]);
});

test("rows the chat already holds for this book are replaced, other books kept", () => {
  const existing = [{ lorebook: "town lore", uid: 1, comment: "x", content: "old", disabled: false }, { lorebook: "Other", uid: 1, comment: "y", content: "z", disabled: false }];
  const plan = planOverlayMove({ book: "Town Lore", chatId: "chat-a", current: installed, build, existing });
  assert.deepEqual(plan.replaced, [1]);
  const merged = mergeOverlay(existing, plan, "Town Lore");
  assert.equal(merged.filter((row) => row.uid === 1 && row.lorebook.toLowerCase() === "town lore").length, 1);
  assert.ok(merged.some((row) => row.lorebook === "Other"));
});

test("the chat header round-trips byte for byte, CRLF included", () => {
  for (const eol of ["\n", "\r\n"]) {
    const raw = `{"chat_metadata":{"a":1}}${eol}{"mes":"hi"}${eol}`;
    const { header, rest } = splitChatFile(raw);
    assert.equal(joinChatFile(header, rest), raw);
  }
});

test("a blob for another chat or version, or without the story, is refused", () => {
  const blob = { version: 7, chatId: "chat-a", selectedStoryId: "s", stories: { s: { extras: { stagecraft: {} } } } };
  assert.equal(storyOf(blob, "chat-a").problem, null);
  assert.match(storyOf(blob, "chat-b").problem ?? "", /belongs to chat chat-a/);
  assert.match(storyOf({ ...blob, version: BLOB_VERSION - 1 }, "chat-a").problem ?? "", /version /);
  assert.match(storyOf(blob, "chat-a", "t").problem ?? "", /no story state/);
});
