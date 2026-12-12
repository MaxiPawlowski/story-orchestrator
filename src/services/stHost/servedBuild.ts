import { sha256Hex } from "@utils/sha256";

export const EXTENSION_DIR = "/scripts/extensions/third-party/story-orchestrator/";

export interface ServedBuildRead {
  installed: string | null;
  running: string | null;
}

export interface ServedBuildHost {
  fetch: (url: string, init: RequestInit) => Promise<Pick<Response, "ok" | "json" | "arrayBuffer">>;
  hash: (bytes: ArrayBuffer) => Promise<string>;
  bundleUrl: () => string;
}

const ownBundleUrl = (): string => {
  const script = typeof document === "undefined" ? null : document.querySelector<HTMLScriptElement>('script[type="module"][src*="story-orchestrator"][src$="dist/index.js"]');
  return script?.src || `${EXTENSION_DIR}dist/index.js`;
};

const DEFAULT_HOST: ServedBuildHost = {
  fetch: (url, init) => fetch(url, init),
  hash: (bytes) => sha256Hex(bytes),
  bundleUrl: ownBundleUrl,
};

const isSha = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

export async function readServedBuild(host: ServedBuildHost = DEFAULT_HOST): Promise<ServedBuildRead> {
  const bundleUrl = host.bundleUrl();
  const manifestUrl = bundleUrl.replace(/index\.js(?:[?#].*)?$/, "manifest.json");
  const manifest = await host.fetch(manifestUrl, { cache: "no-cache" })
    .then((response) => (response.ok ? response.json() : null), () => null) as { kind?: unknown; bundle?: { sha256?: unknown } } | null;
  const installed = manifest?.kind === "build-manifest" && isSha(manifest.bundle?.sha256) ? manifest.bundle.sha256 : null;
  if (!installed) return { installed: null, running: null };
  const bytes = await host.fetch(bundleUrl, { cache: "force-cache" }).then((response) => (response.ok ? response.arrayBuffer() : null), () => null);
  const running = bytes ? await host.hash(bytes) : null;
  return { installed, running };
}
