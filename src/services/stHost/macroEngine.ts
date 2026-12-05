import { couldNot, wrote, type WriteResult } from "@utils/writeResult";

export interface HostArgMacro {
  unnamedArgs: Array<{ name: string; description?: string }>;
  handler: (args: string[]) => string;
}

interface MacroRegistryOptions {
  unnamedArgs: HostArgMacro["unnamedArgs"];
  strictArgs: boolean;
  description: string;
  handler: (context: { unnamedArgs: string[] }) => string;
}

interface NewMacroEngine {
  register?: (name: string, options: MacroRegistryOptions) => unknown;
  registry?: { unregisterMacro?: (name: string) => boolean };
}

export interface ArgMacroSeam {
  available(): boolean;
  register(name: string, macro: HostArgMacro, description?: string): WriteResult;
  unregister(name: string): WriteResult;
  owns(name: string): boolean;
}

export function argMacroSeam(context: () => unknown): ArgMacroSeam {
  const owned = new Set<string>();
  const engine = (): NewMacroEngine | null => {
    try {
      const macros = (context() as { macros?: unknown } | null | undefined)?.macros;
      return macros && typeof macros === "object" ? (macros as NewMacroEngine) : null;
    } catch {
      return null;
    }
  };
  return {
    available: () => typeof engine()?.register === "function",
    register(name, macro, description = "") {
      const register = engine()?.register;
      if (typeof register !== "function") return couldNot("this SillyTavern exposes no macros.register");
      const definition = register(name, { unnamedArgs: macro.unnamedArgs, strictArgs: true, description, handler: ({ unnamedArgs }) => macro.handler(unnamedArgs) });
      if (!definition) return couldNot(`SillyTavern refused to register {{${name}}}`);
      owned.add(name);
      return wrote();
    },
    unregister(name) {
      if (!owned.has(name)) return couldNot(`{{${name}}} was not registered here`);
      owned.delete(name);
      const registry = engine()?.registry;
      if (typeof registry?.unregisterMacro !== "function") return couldNot("this SillyTavern exposes no macros.registry.unregisterMacro");
      registry.unregisterMacro(name);
      return wrote();
    },
    owns: (name) => owned.has(name),
  };
}

export type PlainMacroValue = string | ((nonce: string) => string);

export interface PlainMacroParser {
  registerMacro: (key: string, value: PlainMacroValue, description?: string) => void;
  unregisterMacro: (key: string) => void;
}

export interface PlainMacroSeam {
  register(key: string, value: PlainMacroValue, description?: string): void;
  unregister(key: string): void;
  rearm(): number;
}

export interface PlainMacroEngine {
  register?: (name: string, options: { description: string; handler: () => string }) => unknown;
  registry?: { unregisterMacro?: (name: string) => unknown };
}

const readValue = (value: PlainMacroValue): string => {
  try {
    return typeof value === "function" ? value("") : value;
  } catch {
    return "";
  }
};

export function plainMacroSeam(parser: () => PlainMacroParser, newEngineOn: () => boolean | null, engine: () => PlainMacroEngine | null = () => null): PlainMacroSeam {
  const live = new Map<string, { value: PlainMacroValue; description?: string; on: boolean | null }>();
  const direct = () => {
    const found = newEngineOn() === true ? engine() : null;
    return typeof found?.register === "function" && typeof found.registry?.unregisterMacro === "function" ? found : null;
  };
  const put = (key: string, value: PlainMacroValue, description?: string) => {
    const host = direct();
    if (host?.register?.(key, { description: description ?? "", handler: () => readValue(value) })) return;
    parser().registerMacro(key, value, description);
  };
  return {
    register(key, value, description) {
      put(key, value, description);
      live.set(key, { value, description, on: newEngineOn() });
    },
    unregister(key) {
      const host = direct();
      if (host) host.registry?.unregisterMacro?.(key);
      else parser().unregisterMacro(key);
      live.delete(key);
    },
    rearm() {
      const now = newEngineOn();
      if (now === null) return 0;
      let moved = 0;
      for (const [key, entry] of live) {
        if (entry.on === now) continue;
        put(key, entry.value, entry.description);
        entry.on = now;
        moved += 1;
      }
      return moved;
    },
  };
}
