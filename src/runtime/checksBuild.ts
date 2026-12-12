import type { Check } from "./checks";

export const BUILD_CHECKS: readonly Check[] = [
  {
    id: "stale-build", area: "display", scope: "install", audience: "player", severity: "info", feature: "capabilities",
    detect: (snapshot) => (snapshot.servedBuild ? {
      consequence: "This page runs a different copy of Story Orchestrator than the one installed, so changes and fixes installed since it loaded are not running here.",
      detail: `The browser ran a cached dist/index.js (sha256 ${snapshot.servedBuild.running.slice(0, 12)}) while the installed build's dist/manifest.json names `
        + `${snapshot.servedBuild.installed.slice(0, 12)}. Reload the page; on a phone, close the tab and open it again. If it stays, the installed files are incomplete: build and install again.`,
      player: "This page is running an older copy of Story Orchestrator than the one installed. Reload the page.",
    } : null),
  },
];
