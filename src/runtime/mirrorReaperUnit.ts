import { askConfirm, deleteLorebook, listAllLorebooks, probeChatFile, readWIEntry } from "@services/STAPI";
import { OWNER_COMMENT, reapLog, reapQuestion } from "./mirrorReaper";
import { MirrorReaper } from "./mirrorReaperCore";
import type { RunOwnership } from "./runToken";

const reapContent = (book: string, chatId: string, title: string | null) => (doc: Document): HTMLElement => {
  const root = doc.createElement("div");
  root.setAttribute("data-so-reap-chat", chatId);
  const question = doc.createElement("p");
  question.textContent = reapQuestion(book, chatId, title);
  const name = doc.createElement("p");
  name.style.opacity = "0.7";
  name.textContent = `Lorebook: ${book}`;
  root.append(question, name);
  return root;
};

export const buildReapers = (notify: () => void, lifetime: { ownership: RunOwnership }) => {
  const reaper = new MirrorReaper({
    listLorebooks: listAllLorebooks,
    readMarker: async (book) => (await readWIEntry(book, OWNER_COMMENT))?.content ?? null,
    probeChat: probeChatFile,
    confirm: (book, chatId, title) => askConfirm(reapContent(book, chatId, title), { okButton: "Delete lorebook", cancelButton: "Keep it", safeDefault: true }),
    deleteLorebook,
    notify,
    record: (decision) => reapLog.note(decision),
    ownership: lifetime.ownership,
  });
  return { reaper };
};
