let slotFor: (profileId: string) => number | null = () => null;

export const readSideSlotWith = (read: (profileId: string) => number | null): (() => void) => {
  slotFor = read;
  return () => {
    if (slotFor === read) slotFor = () => null;
  };
};

export const sideSlotFor = (profileId: string): number | null => slotFor(profileId);
