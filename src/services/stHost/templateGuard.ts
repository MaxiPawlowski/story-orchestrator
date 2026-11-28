import { isRecord } from "@utils/guards";
import { inertLoreText, inertTemplateText } from "@utils/templateText";

export const EJS_TEMPLATE_FOLDER = "third-party/ST-Prompt-Template";

export interface TemplateEngineHost {
  settings: unknown;
  manifest?: (name: string) => unknown;
}

export function templateEngineLoadedWith(host: TemplateEngineHost): boolean {
  const disabled = isRecord(host.settings) && Array.isArray(host.settings.disabledExtensions) ? host.settings.disabledExtensions : [];
  return !disabled.includes(EJS_TEMPLATE_FOLDER) && typeof host.manifest === "function" && Boolean(host.manifest(EJS_TEMPLATE_FOLDER));
}

export const templateHostOf = (context: { extensionSettings?: unknown; getExtensionManifest?: (name: string) => unknown } | null | undefined): TemplateEngineHost =>
  ({ settings: context?.extensionSettings, manifest: context?.getExtensionManifest });

export const inertWhileLoaded = (host: TemplateEngineHost, text: string, lore = false): string =>
  (templateEngineLoadedWith(host) ? (lore ? inertLoreText(text) : inertTemplateText(text)) : text);

export function inertMacroValue<T extends string | ((nonce: string) => string)>(value: T, host: () => TemplateEngineHost): T | ((nonce: string) => string) {
  return typeof value === "function" ? (nonce: string) => inertWhileLoaded(host(), value(nonce)) : value;
}

export const inertMacroHandler = (handler: (args: string[]) => string, host: () => TemplateEngineHost) =>
  (args: string[]): string => inertWhileLoaded(host(), handler(args));
