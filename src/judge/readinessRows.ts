import { canonicalModel, isFloatingModel } from "./policy";
import { JUDGE_USE_KEYS, routedProvider, type JudgeSettings, type JudgeUseKey } from "./settings";
import { DEFAULT_JUDGE_PROVIDER, type JudgeProviderId } from "./providers";
import {
  calibrationProblem, fixtureStale, judgeRoute, MEASURED_FIXTURE_REVISION, ROUTED_READINESS, RING_USE_ROUTE_KEYS, servedId, UNCALIBRATED_FACT, withFixtureRevisions,
  type JudgeModelMismatch, type JudgeReadinessFact, type JudgeReadinessKey, type JudgeReadinessRow,
  type JudgeServedModels, type ReadinessFacts,
} from "./readiness";

const MEASURED_ON = "jev-1.13.0";

export const JUDGE_READINESS: Record<JudgeReadinessKey, JudgeReadinessFact> = {
  canonDraft: {
    calibration: 1,
    latencyP50Ms: 291,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation:
      "Shares the canon verifier's twice-passed fixture; no unsupported sentence inserted in either recorded run. Browser draft review validation owed.",
  },
  canonVerify: {
    calibration: 1,
    latencyP50Ms: 291,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation:
      "Synthetic fixture passed twice; browser consumer validation and private-session replay remain owed.",
  },
  pictureCue: {
    calibration: 1,
    latencyP50Ms: 247,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation:
      "Synthetic fixture passed twice; browser consumer validation and private-session replay remain owed.",
  },
  adversityTrend: {
    calibration: 1,
    latencyP50Ms: 251,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation:
      "Synthetic fixture passed twice; browser consumer validation and private-session replay remain owed.",
  },
  idleCheck: {
    calibration: 1,
    latencyP50Ms: 219,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation:
      "Synthetic fixture passed twice; browser consumer validation and private-session replay remain owed. Extractor tension comparison owed; judge-only columns passed.",
  },
  toneCheck: {
    calibration: 1,
    latencyP50Ms: 228,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation:
      "Synthetic fixture passed twice; browser consumer validation and private-session replay remain owed.",
  },
  repetitionCheck: {
    calibration: null,
    latencyP50Ms: null,
    live: null,
    measuredOn: null,
    recommendation: "Pure phrase miner; synthetic loop/fresh fixture passed twice. No provider call or provider calibration.",
  },
  directorCritic: {
    calibration: 0.9694,
    latencyP50Ms: 141,
    live: null,
    measuredOn: MEASURED_ON,
    recommendation: "One judge call instead of a second authoring-model call; player-act recall 14/14, false refusals 1/28 on labelled drafts (v3.0 43 P2). Live row M21 owed.",
  },
  stallCheck: { calibration: 1, latencyP50Ms: 243, live: "J11.23", measuredOn: MEASURED_ON, recommendation: "The strongest measured use: both families clean." },
  memoryVerify: { calibration: 0.9722, latencyP50Ms: 236, live: "J11.7, J11.8", measuredOn: MEASURED_ON, recommendation: "Cheap against its 3000 ms budget." },
  warden: {
    calibration: 0.9701,
    latencyP50Ms: 247,
    live: "J8.5, J8.6",
    measuredOn: MEASURED_ON,
    recommendation: "Recommended in review mode: auto puts a note in the prompt without an author seeing it.",
  },
  expansionCritic: { calibration: 0.9853, latencyP50Ms: 245, live: "J11.25", measuredOn: MEASURED_ON, recommendation: "Replaces a second model call, so it pays for itself." },
  expansionLookahead: { calibration: 1, latencyP50Ms: 270, live: "J11.25", measuredOn: MEASURED_ON, recommendation: "Worth it where prepare-ahead is wanted; dead weight otherwise." },
  lookahead: { calibration: 1, latencyP50Ms: 270, live: "J11.25", measuredOn: MEASURED_ON, recommendation: "Worth it where prepare-ahead is wanted; dead weight otherwise." },
  curatorFilter: { calibration: 0.8889, latencyP50Ms: 281, live: "J11.26, J8", measuredOn: MEASURED_ON, recommendation: "Worth it once a curator scope exceeds ~40 entries; pointless below that." },
  typedExtraction: {
    calibration: 0.8295,
    latencyP50Ms: 260,
    live: "J11.20, J11.21",
    measuredOn: MEASURED_ON,
    recommendation: "Needs the author to mark which story values it reads, or it does nothing. " +
      "The rate is lower than first reported because it now counts the coverage family — how often the judge answers " +
      "at all — whose own floor is 0.",
  },
  memoryPairs: { calibration: 0.931, latencyP50Ms: 254, live: "J11.9, J11.10", measuredOn: MEASURED_ON, recommendation: "Measured on the consolidation path." },
  sceneTrigger: {
    calibration: 0.9673,
    latencyP50Ms: 243,
    live: "J11.11–J11.15",
    measuredOn: MEASURED_ON,
    recommendation: "Off the reply path, against a 2500 ms budget, so lateness costs nothing a player feels.",
  },
  sceneTracker: { calibration: 0.9673, latencyP50Ms: 243, live: "J11.11–J11.15", measuredOn: MEASURED_ON, recommendation: "As Notice scene changes: measured, and off the reply path." },
  director: {
    calibration: 0.88,
    latencyP50Ms: 245,
    live: "J11.3, J11.4",
    measuredOn: MEASURED_ON,
    recommendation: "Only with an authored role on every candidate — without roles it does nothing. Fits its 1500 ms reply-path budget at p50.",
  },
  agencyCheck: {
    calibration: 1,
    latencyP50Ms: 241,
    live: "J8.10, J8.11",
    measuredOn: MEASURED_ON,
    recommendation: "Its notes go in on their own by default, so a player who never opens the drawer still gets them; the other warden notes still wait for review. " +
      "Rides the warden's call off the reply path; stands down where a checkpoint allows narrating the player.",
  },
  houseRules: {
    calibration: 0.965,
    latencyP50Ms: 235,
    live: "J8.12, J8.13",
    measuredOn: MEASURED_ON,
    passed: false,
    recommendation:
      "Below its floor on the re-measure with the scene and the fired world-book entries " +
      "(2026-10-02, the Adolion saga's 8 house rules: broken 18/18, kept 10/10, untouched 165/172 vs 0.966): on by default all the same (owner decision 2026-10-09). " +
      "Every broken rule is now caught; the false alarms sit on judgement rules that overlap " +
      "(the player's action read as a group member's, a spent mystery read as a spent secret); objective rules alone cleared every floor (0.9875).",
  },
  loreSelect: {
    calibration: 0.8966,
    latencyP50Ms: 291,
    live: "J11.16–J11.19",
    measuredOn: MEASURED_ON,
    recommendation: "Known weakness: ranking by a compressed, heavily tied probability, so which entries win is weaker than the rate suggests. Fits its 1500 ms reply-path budget at p50.",
  },
  wardenLore: {
    calibration: 1,
    latencyP50Ms: 233,
    live: null,
    measuredOn: MEASURED_ON,
    recommendation: "Review mode recommended, as for the warden. Its own call, off the reply path, only on the story's own lore that fired for the reply; " +
      "not yet measured live (latency bar and over-steer).",
  },
  loreExclusive: {
    calibration: 0.8429,
    latencyP50Ms: 184,
    live: null,
    measuredOn: MEASURED_ON,
    passed: false,
    recommendation: "Below its X1 floor (v3.0 67, 2026-11-28, twice, 32 English lore windows offline): exclusive recall 59/70 against 0.85, within 0.05 of the " +
      "keyword+force arm (61/70); noise 0.31-0.38 against 4.5-4.8 non-needed entries a turn (X2 passed). On by default all the same (owner decision 2026-10-09).",
  },
  expressions: {
    calibration: 0.9796,
    latencyP50Ms: 145,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation: "Presentation only. Synthetic replies twice (v3.0 67): who 74/74, face 96/98 and 98/98, p95 under 220 ms. Live check on a sprite stage owed.",
  },
  attentionCheck: {
    calibration: 1,
    latencyP50Ms: 235,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation: "Synthetic fixture passed twice; browser consumer validation and private-session replay remain owed.",
  },
  divergence: {
    calibration: 1,
    latencyP50Ms: 136,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation: "Synthetic labelled windows twice (v3.0 67, shipped thresholds): no single-reading branch on 48 rows that should not branch, 16/16 off-script " +
      "actions counted, commits and fit 64/64. Real-play false divergence (M22) still owed; the branch it starts is reviewable in Author view.",
  },
  wardenVoice: {
    calibration: 0.9,
    latencyP50Ms: 145,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation: "Met the frozen 37 L6-C floors on a synthetic set twice (v3.0 67): out of character noted 16/20 and 17/20, 0/20 false notes, no fallbacks. " +
      "L6-C's real-reply set is still owed. Rides the warden's call.",
  },
  beatSame: {
    calibration: 0.9565,
    latencyP50Ms: 137,
    live: null,
    measuredOn: MEASURED_ON,
    passed: true,
    recommendation: "Held-out same-event recall 22/23, new events wrongly held 0/55, p95 256 ms, twice (v3.0 67, threshold 0.85 chosen on dev; synthetic pairs plus " +
      "private session pairs). Off the reply path; asked only when a feeling would step again within 8 boundaries. Live row owed.",
  },
};

export const JUDGE_READINESS_BY_PROVIDER: Record<JudgeProviderId, ReadinessFacts> = {
  typesafe: withFixtureRevisions(JUDGE_READINESS, MEASURED_FIXTURE_REVISION),
  "llama-logprob": ROUTED_READINESS["llama-logprob"] ?? {},
  "systemone-local": ROUTED_READINESS["systemone-local"] ?? {},
  "rerank-local": ROUTED_READINESS["rerank-local"] ?? {},
};

const readinessFact = (provider: JudgeProviderId, key: JudgeReadinessKey): JudgeReadinessFact =>
  JUDGE_READINESS_BY_PROVIDER[provider][key] ?? UNCALIBRATED_FACT;

/**
 * The models a measurement has to hold for: a pinned configured id (the next call asks it) and the
 * version that last answered. A floating alias names no version until it has answered, so an alias
 * with no answer yet is unknown, and unknown is never a match.
 */
function modelMismatch(configured: string, answered: string | null, measuredOn: string | null): JudgeModelMismatch | undefined {
  if (measuredOn === null) return undefined;
  const inEffect = [isFloatingModel(configured) ? null : canonicalModel(configured), answered ? canonicalModel(answered) ?? answered : null].filter((id): id is string => id !== null);
  if (inEffect.length && inEffect.every((id) => id === measuredOn)) return undefined;
  return { configured, answered, measuredOn };
}

function servedMismatch(provider: JudgeProviderId, served: string | null, measuredOn: string | null): JudgeModelMismatch | undefined {
  if (measuredOn === null) return undefined;
  return served && servedId(served) === measuredOn ? undefined : { configured: provider, answered: served, measuredOn };
}

const splitPartners = (settings: JudgeSettings, key: JudgeReadinessKey): JudgeReadinessKey[] => {
  const use = Object.keys(RING_USE_ROUTE_KEYS).find((ring) => RING_USE_ROUTE_KEYS[ring].includes(key));
  if (!use) return [];
  const route = judgeRoute(settings, use);
  return route.refused === "split" && route.keys.includes(key) ? route.keys.filter((other) => routedProvider(settings, other) !== routedProvider(settings, key)) : [];
};

/**
 * One row per use, in the order the settings declare them, plus the warden when its own switch is
 * on. `blocked` is its own verdict because an enabled use whose dependency is off is not doing
 * anything — saying "measured" there would be the over-claim this report exists to avoid.
 */
export function judgeReadiness(
  settings: JudgeSettings,
  dependencies: Partial<Record<JudgeUseKey, JudgeUseKey>> = {},
  lastAnswered: string | null = null,
  extra: { warden?: boolean; fixtureRevisions?: Partial<Record<JudgeReadinessKey, string>>; served?: JudgeServedModels } = {},
): JudgeReadinessRow[] {
  const row = (key: JudgeReadinessKey, enabled: boolean): JudgeReadinessRow => {
    const provider = routedProvider(settings, key);
    const fact = readinessFact(provider, key);
    const base = { key, ...fact, enabled, provider };
    if (!settings.enabled || !enabled) return { ...base, verdict: "off" };
    const dependency = key === "warden" ? undefined : dependencies[key];
    if (dependency && settings.uses[dependency] !== true) return { ...base, verdict: "blocked", blockedBy: dependency };
    const typesafe = provider === DEFAULT_JUDGE_PROVIDER;
    const served = extra.served?.[provider] ?? null;
    const problem = typesafe ? null : calibrationProblem(key, fact, null);
    if (problem === "unmeasured") return { ...base, verdict: "unproven", uncalibratedOn: provider };
    if (problem === "failed" || problem === "stale") {
      const stale = fixtureStale(key, fact, extra.fixtureRevisions);
      return { ...base, verdict: "unproven", uncalibratedOn: provider, calibrationProblem: problem, ...(stale ? { fixtureStale: stale } : {}) };
    }
    if (typesafe && fact.passed === false) return { ...base, verdict: "unproven", calibrationProblem: "failed" };
    const split = settings.provider ? splitPartners(settings, key) : [];
    if (split.length) return { ...base, verdict: "unproven", splitFrom: split };
    if (fact.calibration === null) return { ...base, verdict: "unproven" };
    const mismatch = typesafe ? modelMismatch(settings.model, lastAnswered, fact.measuredOn) : servedMismatch(provider, served, fact.measuredOn);
    if (mismatch) return { ...base, verdict: "unproven", modelMismatch: mismatch };
    const stale = fixtureStale(key, fact, extra.fixtureRevisions);
    return stale ? { ...base, verdict: "unproven", fixtureStale: stale } : { ...base, verdict: "measured" };
  };
  const rows = JUDGE_USE_KEYS.map((key) => row(key, settings.uses[key] === true));
  return extra.warden ? [...rows, row("warden", true)] : rows;
}

/** Only what an author needs to look at: what is on, and what is on but not doing anything. */
export const judgeReadinessConcerns = (rows: JudgeReadinessRow[]): JudgeReadinessRow[] => rows.filter((row) => row.verdict === "unproven" || row.verdict === "blocked");
