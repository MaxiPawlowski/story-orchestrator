import { readServedBuild, type ServedBuildHost } from "@services/stHost/servedBuild";
import { CHECKS, runCheck } from "./checks";
import { buildMismatchOf, checkServedBuild, servedBuildMismatch } from "./servedBuild";
import type { RuntimeSnapshot } from "./types";

const A = "a".repeat(64);
const B = "b".repeat(64);
const BUNDLE = "/scripts/extensions/third-party/story-orchestrator/dist/index.js";

const host = (manifest: unknown, bundleHash: string | null, calls: Array<[string, RequestInit]> = []): ServedBuildHost => ({
  fetch: async (url, init) => {
    calls.push([url, init]);
    if (url.endsWith("manifest.json")) return { ok: manifest !== null, json: async () => manifest, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: bundleHash !== null, json: async () => null, arrayBuffer: async () => new TextEncoder().encode(bundleHash ?? "").buffer as ArrayBuffer };
  },
  hash: async (bytes) => new TextDecoder().decode(bytes),
  bundleUrl: () => BUNDLE,
});

const manifest = (sha: string) => ({ kind: "build-manifest", bundle: { path: "dist/index.js", sha256: sha } });
const stale = runCheck.bind(null, CHECKS.find((check) => check.id === "stale-build")!);
const snapshot = (servedBuild: RuntimeSnapshot["servedBuild"]) => ({ storyId: null, servedBuild } as unknown as RuntimeSnapshot);

describe("v2.8 69 G03: the page runs the installed build", () => {
  it("compares the bundle bytes the browser holds with the installed manifest's bundle hash, revalidating the manifest", async () => {
    const calls: Array<[string, RequestInit]> = [];
    expect(await readServedBuild(host(manifest(A), B, calls))).toEqual({ installed: A, running: B });
    expect(calls).toEqual([
      ["/scripts/extensions/third-party/story-orchestrator/dist/manifest.json", { cache: "no-cache" }],
      [BUNDLE, { cache: "force-cache" }],
    ]);
    expect(await checkServedBuild(() => readServedBuild(host(manifest(A), B)))).toEqual({ running: B, installed: A });
    expect(servedBuildMismatch()).toEqual({ running: B, installed: A });
  });

  it("control: matching bytes, no manifest, a foreign manifest, an unreadable bundle or a failed read report nothing", async () => {
    expect(buildMismatchOf(await readServedBuild(host(manifest(A), A)))).toBeNull();
    expect(await readServedBuild(host(null, B))).toEqual({ installed: null, running: null });
    expect(await readServedBuild(host({ kind: "other", bundle: { sha256: A } }, B))).toEqual({ installed: null, running: null });
    expect(await readServedBuild(host(manifest("v1.2.3"), B))).toEqual({ installed: null, running: null });
    expect(buildMismatchOf(await readServedBuild(host(manifest(A), null)))).toBeNull();
    expect(await checkServedBuild(() => Promise.reject(new Error("offline")))).toBeNull();
    expect(servedBuildMismatch()).toBeNull();
  });

  it("the check is install-wide info with plain player copy, and quiet without a mismatch", () => {
    const fired = stale(snapshot({ running: B, installed: A }));
    expect(fired).toMatchObject({ check: "stale-build", severity: "info", area: "display" });
    expect(fired?.detail).toContain(B.slice(0, 12));
    expect(fired?.player).toBe("This page is running an older copy of Story Orchestrator than the one installed. Reload the page.");
    expect(stale(snapshot(null))).toBeNull();
    expect(stale(snapshot(undefined))).toBeNull();
  });
});
