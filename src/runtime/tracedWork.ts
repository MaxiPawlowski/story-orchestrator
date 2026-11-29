import { ExtractionScheduler, type SchedulerJob } from "@extraction/index";
import { traceLog } from "./traceLog";
import type { SpanKind } from "./turnTrace";

const outcomeOf = (value: unknown): string =>
  (value && typeof value === "object" && "ok" in value && value.ok === false ? "refused" : "ok");

const timed = async <T,>(span: ReturnType<typeof traceLog.begin>, run: () => Promise<T>): Promise<T> => {
  try {
    const value = await run();
    span.end({ outcome: outcomeOf(value) });
    return value;
  } catch (error) {
    span.end({ outcome: "error" });
    throw error;
  }
};

type AsyncMethod = (...args: never[]) => Promise<unknown>;

export function traceMethods<T extends object>(target: T, kind: SpanKind, names: ReadonlyArray<keyof T & string>): T {
  for (const name of names) {
    const method = target[name];
    if (typeof method !== "function") continue;
    const run = (method as AsyncMethod).bind(target);
    Object.defineProperty(target, name, {
      configurable: true,
      value: (...args: never[]) => timed(traceLog.begin({ kind, name, startedAt: Date.now() }), () => run(...args)),
    });
  }
  return target;
}

export class TracedScheduler extends ExtractionScheduler {
  schedule(job: SchedulerJob) {
    const run = job.run;
    if (!run) return super.schedule(job);
    const queuedAt = Date.now();
    const chatId = traceLog.openChat();
    const parent = traceLog.parentNow();
    const stamp = traceLog.turnFor(chatId);
    const traced = () => {
      const startedAt = Date.now();
      return timed(traceLog.begin({
        ...stamp, chatId, kind: "boundary-work", name: `job:${job.reason}`, route: job.priority >= 3 ? "heavy lane" : "read lane", startedAt,
        queueMs: startedAt - queuedAt, ...(parent ? { parent } : {}),
      }), run);
    };
    return super.schedule({ ...job, run: traced });
  }
}
