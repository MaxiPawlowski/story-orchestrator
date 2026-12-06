import { boundedMemo } from "./similarity";

describe("boundedMemo", () => {
  it("makes each key once and starts over at the cap", () => {
    const make = jest.fn((key: string) => key.length);
    const memo = boundedMemo(make, 2);
    expect(memo("ab")).toBe(2);
    expect(memo("ab")).toBe(2);
    expect(make).toHaveBeenCalledTimes(1);
    memo("c");
    memo("def");
    memo("ab");
    expect(make).toHaveBeenCalledTimes(4);
  });
});
