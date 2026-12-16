import { contentWords, restatesWords } from "./words";
import { dropCommonKnowledge } from "./epistemic";
import type { EpistemicEntry, ParsedEpistemicSignal } from "./types";

const EVERYONE = /^(?:everyone|everybody|all|the others|others)$/i;

const nameWords = (name: string): string[] => name.trim().toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3 && word !== "and");

export const sameName = (left: string, right: string): boolean => nameWords(left).some((word) => nameWords(right).includes(word));

const people = (names: string): string[] => names.split(/,|\band\b/i).map((name) => name.trim()).filter(Boolean);

export const hiddenFromEveryone = (hiddenFrom: string | undefined): boolean => EVERYONE.test((hiddenFrom ?? "").trim());

const knowersOf = (hiding: ParsedEpistemicSignal, read: readonly ParsedEpistemicSignal[]): string[] => {
  const words = contentWords(hiding.content);
  return read.filter((signal) => signal.tag === "knows" && restatesWords(words, contentWords(signal.content))).map((signal) => signal.subject);
};

const knownBy = (name: string, knowers: readonly string[]): boolean => knowers.some((knower) => sameName(knower, name));

export function settleHidingTargets(kept: readonly ParsedEpistemicSignal[], read: readonly ParsedEpistemicSignal[], cast: readonly string[], toldRetires: boolean): ParsedEpistemicSignal[] {
  return kept.flatMap((signal) => {
    if (signal.tag !== "hiding" || !signal.hiddenFrom?.trim()) return [signal];
    const knowers = knowersOf(signal, read);
    if (hiddenFromEveryone(signal.hiddenFrom)) {
      const rest = cast.filter((name) => name.trim() && !sameName(name, signal.subject) && !knownBy(name, knowers));
      if (rest.length) return [{ ...signal, hiddenFrom: rest.join(", ") }];
      return toldRetires && cast.length ? [] : [signal];
    }
    const targets = people(signal.hiddenFrom);
    return toldRetires && targets.length && targets.every((target) => knownBy(target, knowers)) ? [] : [signal];
  });
}

export function settledEpistemic(folded: ParsedEpistemicSignal[], player: string, present: string[], stored: EpistemicEntry[], toldRetires: boolean | undefined,
  admitIntents: ((common: ParsedEpistemicSignal[]) => ParsedEpistemicSignal[]) | null, omniscient: readonly string[] = []): ParsedEpistemicSignal[] {
  const cast = [...present, player].filter((name) => !omniscient.some((narrator) => narrator.trim().toLowerCase() === name.trim().toLowerCase()));
  const common = settleHidingTargets(dropCommonKnowledge(folded, present, stored), folded, cast, toldRetires === true);
  return admitIntents ? admitIntents(common) : common.filter((signal) => signal.tag !== "intends");
}
