jest.mock("@services/STAPI", () => ({ getContext: jest.fn(() => ({ chat: [], extensionSettings: {} })), settingsAreLoaded: () => true }));

import { loadTrialsKit, trialsKit } from "./trialsPort";

describe("plan 75 batch 2: the trials kit loads off the main bundle", () => {
  it("is absent until loaded, then answers the place, told and hand-over trials", async () => {
    expect(trialsKit()).toBeNull();
    const kit = await loadTrialsKit();
    expect(trialsKit()).toBe(kit);
    expect(kit.placeExpired([], undefined).size).toBe(0);
    expect(kit.toldBy([])({ id: "a", subject: "Wren", tag: "unaware", content: "x", createdAt: 0 } as never)).toBe(false);
    expect(typeof kit.handOverGate).toBe("function");
    expect(typeof kit.placeBreakOf).toBe("function");
  });
});
