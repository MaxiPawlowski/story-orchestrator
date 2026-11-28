import { renderMemoryContractAddendum, renderMemoryContractParts, DURABLE_FIELD, DURABLE_RULES } from "./contract";
import { readMemoryParts } from "@extraction/readMemory";
import { parseSharedReadResponse } from "@extraction/parse";

describe("v3.0 66 K1: durable=yes|no on every memory line (memory.durableField, off by default)", () => {
  const window = { from: 0, to: 0, messages: [] };

  it("asks the field and the recall-later rule only when the read tag is on", () => {
    const on = renderMemoryContractAddendum([], false, [], null, { durable: true });
    const off = renderMemoryContractAddendum([], false, [], null, {});
    expect(on).toContain(`MEMORY type=<type>${DURABLE_FIELD} importance=`);
    expect(on).toContain(DURABLE_RULES[1]);
    expect(on).not.toContain("Facts tier types");
    expect(off).not.toContain("durable=");
    expect(off).toContain("Facts tier types");
    expect(renderMemoryContractParts([], false, [], null, { durable: true }).rules).toContain(DURABLE_FIELD);
  });

  it("the read memory flag turns the tag on for a full read only", () => {
    const memory = { entries: [], neighbours: false, keys: false, relations: false, acts: false, durable: true };
    expect(readMemoryParts(memory, window, [], {}).contract.readTags).toEqual({ durable: true });
    expect(readMemoryParts(memory, window, [], { deltasOnly: true }).contract.readTags).toBeUndefined();
    expect(readMemoryParts({ ...memory, durable: false }, window, [], {}).contract.readTags).toBeUndefined();
  });

  it("the shared-read parser files a durable session-type line in the facts tier only with the option", () => {
    const raw = 'MEMORY type=detail durable=yes importance=2 expiration=permanent text="Mara keeps the cellar key." evidence="the key"';
    expect(parseSharedReadResponse(raw, { qualityByKey: {} }).memory[0]?.tier).toBe("session_details");
    expect(parseSharedReadResponse(raw, { qualityByKey: {} }, {}, { durableField: true }).memory[0]?.tier).toBe("facts");
  });
});
