import {
  defaultJudgeSettings, JUDGE_PROVIDERS, JUDGE_PROVIDER_IDS, JUDGE_ROUTE_KEYS, judgeRoute, providerLeavesMachine, providerServesRoute, sanitizeJudgeSettings,
  type JudgeProviderId, type JudgeSettings,
} from "@judge/index";
import { JUDGE_READINESS_BY_PROVIDER } from "@judge/readinessRows";

const RERANK: JudgeProviderId = "rerank-local";
const LOCAL: JudgeProviderId = "systemone-local";

const routed = (routes: Partial<Record<(typeof JUDGE_ROUTE_KEYS)[number], JudgeProviderId>>): JudgeSettings => {
  const base = defaultJudgeSettings();
  return { ...base, provider: { ...base.provider, ...routes } };
};

describe("local reranker provider (v3.0 92 B3)", () => {
  it("is a provider on this machine that serves lore selection only, with no calibration row yet", () => {
    expect(JUDGE_PROVIDER_IDS).toContain(RERANK);
    expect(JUDGE_PROVIDERS[RERANK].remote).toBe(false);
    expect(providerLeavesMachine(RERANK, { configured: true, local: true, host: "127.0.0.1:8097" })).toBe(false);
    expect(JUDGE_ROUTE_KEYS.filter((key) => providerServesRoute(RERANK, key))).toEqual(["loreSelect"]);
    expect(JUDGE_ROUTE_KEYS.every((key) => providerServesRoute(LOCAL, key) && providerServesRoute("typesafe", key))).toBe(true);
    expect(JUDGE_READINESS_BY_PROVIDER[RERANK]).toEqual({});
  });

  it("a stored route to it for any other use falls back to the default; lore selection keeps it", () => {
    const settings = sanitizeJudgeSettings({ provider: { loreSelect: RERANK, director: RERANK, warden: RERANK } });
    expect([settings.provider.loreSelect, settings.provider.director, settings.provider.warden]).toEqual([RERANK, "typesafe", "typesafe"]);
  });

  it("lore selection routed to it is refused uncalibrated until a row passes", () => {
    expect(judgeRoute(routed({ loreSelect: RERANK }), "lore").refused).toBe("uncalibrated");
    expect(judgeRoute(defaultJudgeSettings(), "lore").provider).toBe("typesafe");
  });
});

describe("d1-2B as a systemone-local model (v3.0 92 B2)", () => {
  it("the decider row never clears d1: memory pairs answered by d1 is refused before sending, every other use stays uncalibrated", () => {
    const served = { [LOCAL]: "d1-2B-b5e57368-bfloat16" };
    expect(judgeRoute(routed({ memoryPairs: LOCAL }), "memoryPairs", served).refused).toBe("uncalibrated");
    expect(judgeRoute(routed({ memoryPairs: LOCAL }), "memoryPairs", { [LOCAL]: "decider-4b-v2.1-Q4_K_M" }).refused).toBeUndefined();
    expect(judgeRoute(routed({ director: LOCAL }), "director", served).refused).toBe("uncalibrated");
  });
});
