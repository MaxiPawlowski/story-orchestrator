import { chatSlotOf, serverKey, sideSlotOf } from "./sideSlotPlan";
import { serverSlotsOf } from "./servedContext";

describe("v3.0 38 R4: side passes on their own llama-server slot", () => {
  const plain = { slots: 2, broker: false };

  it("reads total_slots and the controller marker from /props", () => {
    expect(serverSlotsOf({ total_slots: 2, default_generation_settings: { n_ctx: 32768 } })).toEqual(plain);
    expect(serverSlotsOf({ total_slots: 2, so_broker: true })).toEqual({ slots: 2, broker: true });
    expect(serverSlotsOf({})).toBeNull();
    expect(serverSlotsOf(null)).toBeNull();
  });

  it("a plain server with two slots sends side passes to the last slot and the chat to slot 0", () => {
    expect(sideSlotOf("http://127.0.0.1:18080", "http://localhost:18080/", plain)).toBe(1);
    expect(sideSlotOf("http://127.0.0.1:18080/v1", "http://127.0.0.1:18080", { slots: 4, broker: false })).toBe(3);
    expect(chatSlotOf("http://127.0.0.1:18080", plain)).toBe(0);
  });

  it("controls: the local controller, one slot, an unknown server or another server keep today's routing", () => {
    expect(sideSlotOf("http://127.0.0.1:18080", "http://127.0.0.1:18080", { slots: 2, broker: true })).toBeNull();
    expect(sideSlotOf("http://127.0.0.1:18080", "http://127.0.0.1:18080", { slots: 1, broker: false })).toBeNull();
    expect(sideSlotOf("http://127.0.0.1:18080", "http://127.0.0.1:18080", null)).toBeNull();
    expect(sideSlotOf("http://127.0.0.1:18080", "http://127.0.0.1:18090", plain)).toBeNull();
    expect(sideSlotOf("", "", plain)).toBeNull();
    expect(chatSlotOf("http://127.0.0.1:18080", { slots: 2, broker: true })).toBeNull();
    expect(serverKey("HTTP://LOCALHOST:8080/v1/")).toBe("http://127.0.0.1:8080");
  });

});
