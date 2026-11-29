import type { PipelineStatus } from "./pipeline";

let readStatus: () => PipelineStatus | null = () => null;

export const readFailedReplyWith = (read: () => PipelineStatus | null): (() => void) => {
  readStatus = read;
  return () => {
    if (readStatus === read) readStatus = () => null;
  };
};

export const failedReplyStatus = (): PipelineStatus | null => readStatus();

let retryHook: (() => Promise<unknown>) | null = null;

export const retryFailedReplyWith = (retry: () => Promise<unknown>): (() => void) => {
  retryHook = retry;
  return () => {
    if (retryHook === retry) retryHook = null;
  };
};

export const retryPipeline = (fallback: () => Promise<unknown>): Promise<unknown> => (failedReplyStatus() && retryHook ? retryHook() : fallback());
