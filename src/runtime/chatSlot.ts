export const pinChatSlot = (payload: Record<string, unknown>, storyChat: boolean, on: boolean, slotOf: (url: string) => number | null): number | null => {
  if (!on || !storyChat || payload.api_type !== "llamacpp" || typeof payload.api_server !== "string" || payload.id_slot !== undefined) return null;
  const slot = slotOf(payload.api_server);
  if (slot !== null) payload.id_slot = slot;
  return slot;
};
