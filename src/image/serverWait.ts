import { anySignal, timeoutAbortReason } from "@utils/signals";

export const IMAGE_UNAVAILABLE = "Pictures are unavailable: the image server is not running.";
export const IMAGE_NO_MEMORY = "Pictures are paused: there is not enough memory to start the image server while the story model is loaded.";
export const IMAGE_TIMED_OUT = "Pictures are unavailable: the image server did not answer in time.";
export const WAKE_DEADLINE_MS = 180_000;
export const LEASE_DEADLINE_MS = 600_000;

export class ImageUnavailable extends Error {
  constructor(message: string, readonly detail: string) {
    super(message);
    this.name = "ImageUnavailable";
  }
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export async function imageServerWait<T>(signal: AbortSignal, ms: number, work: (signal: AbortSignal) => Promise<T>, unreachable = false): Promise<T> {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(timeoutAbortReason(IMAGE_TIMED_OUT)), ms);
  try { return await work(anySignal([signal, deadline.signal])); } catch (error) {
    if (signal.aborted || error instanceof ImageUnavailable) throw error;
    if (deadline.signal.aborted) throw new ImageUnavailable(IMAGE_TIMED_OUT, reason(error));
    if (unreachable) throw new ImageUnavailable(IMAGE_UNAVAILABLE, reason(error));
    throw error;
  } finally { clearTimeout(timer); }
}
