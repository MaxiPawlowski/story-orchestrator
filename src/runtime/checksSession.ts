import type { Check } from "./checks";
import { sessionExpired } from "./saveHealth";

const SESSION_EXPIRED_PLAYER_TEXT = "This page lost its connection to SillyTavern, so nothing has been saved since. Reload the page to keep playing.";

export const SESSION_EXPIRED_CHECK: Check = {
  id: "session-expired", area: "session", scope: "story", audience: "player", severity: "blocks",
  detect: (snapshot) => (snapshot.saveHealth && sessionExpired(snapshot.saveHealth) ? {
    consequence: "Nothing this page sends reaches SillyTavern any more, so turns are not saved and the story does not advance.",
    detail: `SillyTavern refused the last save with 403: this page's session token went stale (${snapshot.saveHealth.consecutiveFailures} failed saves in a row). `
      + "Turns since the last saved one are lost on reload. Reload the page.",
    player: SESSION_EXPIRED_PLAYER_TEXT,
    action: { kind: "reload-page", label: "Reload the page" },
  } : null),
};
