export const FAILED_REPLY_CHIP = "a reply did not arrive";

export const failedReplyText = (members: readonly string[], errored: boolean): string => {
  const who = members.length === 0 ? "A reply" : members.length === 1 ? `${members[0]}'s reply` : `Replies from ${members.slice(0, -1).join(", ")} and ${members[members.length - 1]}`;
  return `${who} did not arrive: ${errored ? "the text model stopped answering" : "it came back with no text"}. Try again asks for ${members.length > 1 ? "them" : "it"}.`;
};

export interface FailedReply {
  chatId: string;
  members: string[];
  messageIds: number[];
  errored: boolean;
  removed: boolean;
  at: number;
}

let readFailure: () => FailedReply | null = () => null;

export const readFailedReplyWith = (read: () => FailedReply | null): (() => void) => {
  readFailure = read;
  return () => {
    if (readFailure === read) readFailure = () => null;
  };
};

export const failedReplyNow = (): FailedReply | null => readFailure();

let retryHook: (() => Promise<unknown>) | null = null;

export const retryFailedReplyWith = (retry: () => Promise<unknown>): (() => void) => {
  retryHook = retry;
  return () => {
    if (retryHook === retry) retryHook = null;
  };
};

export const retryPipeline = (fallback: () => Promise<unknown>): Promise<unknown> => (failedReplyNow() && retryHook ? retryHook() : fallback());
