import { traceLog } from "./traceLog";
import type { SpanKind } from "./turnTrace";

const outcomeOf = (value: unknown): string =>
  (value && typeof value === "object" && "ok" in value && value.ok === false ? "refused" : "ok");

export const timed = <T,>(span: ReturnType<typeof traceLog.begin>, run: () => Promise<T>): Promise<T> => {
  const pending = run();
  void pending.then((value) => span.end({ outcome: outcomeOf(value) }), () => span.end({ outcome: "error" }));
  return pending;
};

type AsyncMethod = (...args: never[]) => Promise<unknown>;

export function traceMethods<T extends object>(target: T, kind: SpanKind, names: ReadonlyArray<keyof T & string>): T {
  for (const name of names) {
    const method = target[name];
    if (typeof method !== "function") continue;
    const run = (method as AsyncMethod).bind(target);
    Object.defineProperty(target, name, {
      configurable: true,
      writable: true,
      value: (...args: never[]) => timed(traceLog.begin({ kind, name, startedAt: Date.now() }), () => run(...args)),
    });
  }
  return target;
}
