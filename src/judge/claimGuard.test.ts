import { buildClaimGuardRequest, claimGuardDemotes, readClaimGuard } from "./claimGuard";
import { validateJudgeRequest } from "./questions";

describe("v3.0 66 S3-3 claim guard question", () => {
  const request = buildClaimGuardRequest({
    storyTitle: "S", cast: ["Ana", "Bo"], transcript: [{ id: "msg_1", speaker: "Ana", text: "Bo stole the lamp, I swear it." }], lines: ["Bo stole the lamp.", "The lamp is gone."],
  });

  it("asks one noul question per line over the transcript, valid for the judge plugin", () => {
    expect(Object.keys(request.questions)).toEqual(["line:0", "line:1"]);
    expect(request.questions["line:0"].instructions).toContain('"Bo stole the lamp."');
    expect(validateJudgeRequest(request)).toEqual([]);
  });

  it("reads one probability per line, a missing answer as null, and demotes only at or above the threshold", () => {
    expect(readClaimGuard({ "line:0": { type: "noul", noul: 0.9 } } as never, 2)).toEqual([0.9, null]);
    expect(claimGuardDemotes(0.9, 0.5)).toBe(true);
    expect(claimGuardDemotes(0.49, 0.5)).toBe(false);
    expect(claimGuardDemotes(null, 0.5)).toBe(false);
  });
});
