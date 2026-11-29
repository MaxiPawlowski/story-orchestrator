import { chatSlotOf } from "@services/stHost/sideSlotPlan";
import { pinChatSlot } from "./chatSlot";

describe("v3.0 38 R4: the chat keeps its own llama-server slot", () => {
  const plain = { slots: 2, broker: false };

  it("pins a loud llama.cpp request in the story chat to the chat slot, and nothing else", () => {
    const slot = (url: string) => chatSlotOf(url, plain);
    const loud = { api_type: "llamacpp", api_server: "http://127.0.0.1:18080", prompt: "x" };
    const pinned = { ...loud };
    expect(pinChatSlot(pinned, true, true, slot)).toBe(0);
    expect(pinned).toMatchObject({ id_slot: 0 });
    for (const [payload, story, on] of [[{ ...loud }, false, true], [{ ...loud }, true, false], [{ ...loud, api_type: "koboldcpp" }, true, true], [{ ...loud, id_slot: 2 }, true, true]] as const) {
      const copy: Record<string, unknown> = { ...payload };
      expect(pinChatSlot(copy, story, on, slot)).toBeNull();
      expect(copy.id_slot).toBe("id_slot" in payload ? payload.id_slot : undefined);
    }
  });
});
