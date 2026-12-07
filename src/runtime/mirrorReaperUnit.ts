import { askConfirm, DEFAULT_VECTOR_SOURCE, deleteLorebook, listAllLorebooks, probeChatFile, readWIEntry, vectorPurge } from "@services/STAPI";
import { couldNot, wrote } from "@utils/writeResult";
import { recallCollectionOf } from "./recallIndex";
import { OWNER_COMMENT, reapLog, reapQuestion } from "./mirrorReaper";
import { MirrorReaper } from "./mirrorReaperCore";
import type { RunGuard, RunOwnership } from "./runToken";

const reapContent = (book: string, chatId: string, title: string | null, index: string | null) => (doc: Document): HTMLElement => {
  const root = doc.createElement("div");
  root.setAttribute("data-so-reap-chat", chatId);
  const question = doc.createElement("p");
  question.textContent = reapQuestion(book, chatId, title, index);
  const name = doc.createElement("p");
  name.style.opacity = "0.7";
  name.textContent = index ? `Lorebook: ${book} · Recall index: ${index}` : `Lorebook: ${book}`;
  root.append(question, name);
  return root;
};

const purgeIndex = async (collection: string, guard: RunGuard) => {
  if (!guard.stillOwns()) return couldNot("the extension stopped before it could be deleted");
  try {
    await vectorPurge(collection);
    return wrote({ name: collection });
  } catch (error) {
    return couldNot(error instanceof Error ? error.message : String(error));
  }
};

export const buildReapers = (notify: () => void, lifetime: { ownership: RunOwnership }) => {
  const reaper = new MirrorReaper({
    listLorebooks: listAllLorebooks,
    readMarker: async (book) => (await readWIEntry(book, OWNER_COMMENT))?.content ?? null,
    probeChat: probeChatFile,
    confirm: (book, chatId, title, index) => askConfirm(reapContent(book, chatId, title, index),
      { okButton: index ? "Delete both" : "Delete lorebook", cancelButton: "Keep it", safeDefault: true }),
    deleteLorebook,
    recallIndexOf: (chatId) => recallCollectionOf(chatId, DEFAULT_VECTOR_SOURCE),
    purgeIndex,
    notify,
    record: (decision) => reapLog.note(decision),
    ownership: lifetime.ownership,
  });
  return { reaper };
};
