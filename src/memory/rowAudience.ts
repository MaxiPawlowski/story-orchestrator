export const UNRESOLVED_HOLDER_PREFIX = "?";

export interface HolderMember {
  id: string;
  name?: string;
}

export const isUnresolvedHolder = (characterId: string | undefined): boolean => Boolean(characterId?.startsWith(UNRESOLVED_HOLDER_PREFIX));

export function resolveHolder(roster: readonly HolderMember[], raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  if (isUnresolvedHolder(value)) return value;
  const key = value.toLowerCase();
  const member = roster.find((candidate) => candidate.id.toLowerCase() === key) ?? roster.find((candidate) => candidate.name?.trim().toLowerCase() === key);
  return member ? member.id : `${UNRESOLVED_HOLDER_PREFIX}${value}`;
}

export const sharedHolder = (characterId: string | undefined): string | undefined => (isUnresolvedHolder(characterId) ? undefined : characterId);

export const heardBy = (row: { characterId?: string }, member: string | null): boolean => !row.characterId || row.characterId === member;

export const audienceRows = <T extends { characterId?: string }>(rows: readonly T[], member: string | null): T[] => rows.filter((row) => heardBy(row, member));

export const storedHolders = (roster: readonly HolderMember[], enforce: boolean) => ({
  fact: (raw: string | undefined): string | undefined => (enforce ? resolveHolder(roster, raw) : raw),
  line: (characterId: string | undefined): string | undefined => (enforce ? characterId : sharedHolder(characterId)),
});
