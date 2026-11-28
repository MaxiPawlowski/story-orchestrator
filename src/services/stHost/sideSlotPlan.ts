export interface ServerSlots {
  slots: number;
  broker: boolean;
}

export const serverKey = (url: string | null | undefined): string => (url ?? "").trim().toLowerCase().replace("://localhost", "://127.0.0.1").replace(/\/+$/, "").replace(/\/v1$/, "");

export const SIDE_CHAT_SLOT = 0;

export const sideSlotOf = (replyUrl: string | null | undefined, sideUrl: string | null | undefined, probe: ServerSlots | null): number | null => {
  if (!probe || probe.broker || probe.slots < 2 || !serverKey(replyUrl) || serverKey(replyUrl) !== serverKey(sideUrl)) return null;
  return probe.slots - 1;
};

export const chatSlotOf = (replyUrl: string | null | undefined, probe: ServerSlots | null): number | null =>
  (sideSlotOf(replyUrl, replyUrl, probe) === null ? null : SIDE_CHAT_SLOT);
