export const CLAIM_TYPE = "claim";

type CleanText = typeof import("./cleanContractText");

let text: CleanText | null = null;

export const loadCleanText = async (): Promise<CleanText> => (text ??= await import("./cleanContractText"));

export const cleanText = (): CleanText => {
  if (!text) throw new Error("clean contract text not loaded (loadCleanText)");
  return text;
};
