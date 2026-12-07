type WiringKit = typeof import("./wiring/kit");

let kit: WiringKit | null = null;

export const wiringKit = (): WiringKit | null => kit;

export const loadWiringKit = async (): Promise<WiringKit> => (kit ??= await import("./wiring/kit"));

export const wired = (): WiringKit => {
  if (!kit) throw new Error("the story runtime wiring is not loaded; await loadWiringKit() before startRuntime()");
  return kit;
};
