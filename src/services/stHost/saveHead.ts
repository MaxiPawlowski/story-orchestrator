import type { ChatSaveTarget } from "./persistence";

const HEADER_END = '"user_name":"unused","character_name":"unused"}';

export const chatSaveHead = (body: string): { chatId: string; empty: boolean } | null => {
  const open = body.indexOf('"chat":[');
  const end = body.lastIndexOf(HEADER_END);
  if (open < 0 || end < 0) return null;
  try {
    const head = JSON.parse(`${body.slice(0, open).replace(/,\s*$/, "")}}`) as { id?: unknown; file_name?: unknown };
    const chatId = typeof head.id === "string" ? head.id : typeof head.file_name === "string" ? head.file_name : null;
    if (!chatId) return null;
    const rest = body.slice(end + HEADER_END.length);
    let empty = false;
    if (rest[0] === "]") try { JSON.parse(`{${rest.slice(1).replace(/^,/, "")}`); empty = true; } catch { empty = false; }
    return { chatId, empty };
  } catch {
    return null;
  }
};

export const saveTarget = (body: string, full: () => ChatSaveTarget | null): ChatSaveTarget | null => {
  const head = chatSaveHead(body);
  if (!head || head.empty) return full();
  let read: ChatSaveTarget | null | undefined;
  const parsed = () => (read === undefined ? (read = full()) : read);
  return {
    chatId: head.chatId, empty: false,
    get messages() { return parsed()?.messages ?? 1; }, get integrity() { return parsed()?.integrity ?? true; }, get slug() { return parsed()?.slug ?? null; },
  };
};
