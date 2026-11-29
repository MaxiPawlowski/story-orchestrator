type LoreKit = typeof import("./wiring/lore");

let kit: LoreKit | null = null;

export const loreKit = (): LoreKit | null => kit;

export const loadLoreKit = async (): Promise<LoreKit> => (kit ??= await import("./wiring/lore"));
