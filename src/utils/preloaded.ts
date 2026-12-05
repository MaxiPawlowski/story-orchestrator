export interface Preloaded<T> {
  load: () => Promise<T | null>;
  read: () => T | null;
  subscribe: (listener: () => void) => () => void;
}

export function preloaded<T>(loader: () => Promise<T>): Preloaded<T> {
  let value: T | null = null;
  let pending: Promise<T | null> | null = null;
  const listeners = new Set<() => void>();
  const load = () => {
    if (value !== null) return Promise.resolve(value);
    pending ??= loader().then((loaded) => {
      value = loaded;
      listeners.forEach((listener) => listener());
      return loaded;
    }, () => {
      pending = null;
      return null;
    });
    return pending;
  };
  return {
    load,
    read: () => value,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
