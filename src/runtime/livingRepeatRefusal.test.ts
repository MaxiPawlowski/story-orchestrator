import { repeatedRefusal } from "./livingProposals";
import type { DirectorProposal } from "@generation/living/types";

const failed = (frontierId: string, issues: string[], kind?: "branch"): DirectorProposal => ({
  id: `p${issues.join()}`, status: "failed", epoch: "0", frontierId, anchorId: "", draft: null, ops: [], issues, reason: "refused",
  boundary: 1, messageId: 1, attempts: 2, autonomy: "auto", ...(kind ? { kind } : {}), at: "t",
});

describe("v3.0 86 H1: a repeated refusal holds the director at that frontier", () => {
  const never = "the way into 'liv_b3_way' can never open: it reads 'player_turns_in_checkpoint', which play cannot move (it is set in code)";

  it("two refusals of the same shape hold, numbers in ids and paths ignored", () => {
    const again = never.replace("liv_b3", "liv_b4");
    expect(repeatedRefusal("cp", [failed("cp", [never], "branch"), failed("cp", [again], "branch")], "branch")).toBe(never);
  });

  it("one refusal, a different refusal, another frontier or another kind does not hold", () => {
    expect(repeatedRefusal("cp", [failed("cp", [never], "branch")], "branch")).toBeNull();
    expect(repeatedRefusal("cp", [failed("cp", [never], "branch"), failed("cp", ["a gate reads unknown 'x'"], "branch")], "branch")).toBeNull();
    expect(repeatedRefusal("cp", [failed("cp", [never], "branch"), failed("other", [never], "branch")], "branch")).toBeNull();
    expect(repeatedRefusal("cp", [failed("cp", [never], "branch"), failed("cp", [never], "branch")])).toBeNull();
  });

  it("planted control: the latest two decide, an older different refusal does not matter", () => {
    expect(repeatedRefusal("cp", [failed("cp", ["older"]), failed("cp", [never]), failed("cp", [never])])).toBe(never);
  });
});
