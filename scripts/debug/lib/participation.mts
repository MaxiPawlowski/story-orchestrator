export const PARTICIPATION_MIN_ROUNDS = 20;
export const QUIET_ROUND_SHARE = 0.1;
export const DOMINANT_REPLY_SHARE = 0.5;

export interface MemberParticipation {
  name: string;
  replies: number;
  replyShare: number | null;
  roundsSpoken: number;
  roundsSince: number;
  roundsAway: number;
  roundShare: number | null;
  longestSilence: number;
  currentSilence: number;
  picks: Record<string, number>;
}

export interface ParticipationReport {
  rounds: number;
  roundsWithPresence: number;
  replies: number;
  voicesPerRound: number | null;
  members: MemberParticipation[];
  silencePicks: Record<string, number>;
  checkpoints: Record<string, Record<string, number>>;
  flags: string[];
}

type Row = Record<string, any>;

const share = (count: number, total: number) => (total ? Math.round((count / total) * 1000) / 1000 : null);

const memberLine = (row: Row) => !row.is_user && !row.is_system && typeof row.name === 'string' && !row.extra?.so_row && typeof row.mes === 'string' && row.mes.trim() !== '';

const PICK = /^(.+) speaks \(([^)]+)\)$/;

export function parsePick(summary: unknown): { name: string; source: string } | null {
  const match = typeof summary === 'string' ? PICK.exec(summary.trim()) : null;
  return match ? { name: match[1], source: match[2] } : null;
}

function rounds(chat: ReadonlyArray<Row>): { played: string[][]; starts: number[] } {
  const played: string[][] = [];
  const starts: number[] = [];
  let index = -1;
  for (const row of chat) {
    if (row.chat_metadata) continue;
    index += 1;
    if (row.is_user) {
      played.push([]);
      starts.push(index);
    } else if (played.length && memberLine(row)) played[played.length - 1].push(row.name);
  }
  return { played, starts };
}

function roundOf(starts: number[], messageId: number): number {
  let round = -1;
  for (let i = 0; i < starts.length && starts[i] <= messageId; i += 1) round = i;
  return round;
}

export function presence(talkRows: ReadonlyArray<Row>, starts: number[]): Array<Set<string> | null> {
  const out: Array<Set<string> | null> = starts.map(() => null);
  for (const row of talkRows) {
    const eligible = row.kind === 'talk' ? row.detail?.eligible : null;
    if (!Array.isArray(eligible) || typeof row.messageId !== 'number') continue;
    const round = roundOf(starts, row.messageId);
    if (round < 0) continue;
    const seen = out[round] ?? new Set<string>();
    for (const name of eligible) if (typeof name === 'string') seen.add(name);
    out[round] = seen;
  }
  return out;
}

function silences(spoke: boolean[], present: Array<Set<string> | null>, name: string) {
  const first = spoke.indexOf(true);
  const firstPresent = present.findIndex((round) => round?.has(name) === true);
  const starts = [first, firstPresent].filter((index) => index >= 0);
  if (!starts.length) return { roundsSince: 0, away: 0, longest: 0, current: 0 };
  const start = Math.min(...starts);
  let run = 0;
  let longest = 0;
  let counted = 0;
  for (let i = start; i < spoke.length; i += 1) {
    if (!spoke[i] && present[i] && !present[i]!.has(name)) continue;
    counted += 1;
    run = spoke[i] ? 0 : run + 1;
    longest = Math.max(longest, run);
  }
  return { roundsSince: counted, away: spoke.length - start - counted, longest, current: run };
}

const bump = (into: Record<string, number>, key: string) => {
  into[key] = (into[key] ?? 0) + 1;
};

function tallyPicks(talkRows: ReadonlyArray<Row>) {
  const byMember = new Map<string, Record<string, number>>();
  const silencePicks: Record<string, number> = {};
  const checkpoints: Record<string, Record<string, number>> = {};
  for (const row of talkRows) {
    const pick = row.kind === 'talk' ? parsePick(row.summary) : null;
    if (!pick) continue;
    if (pick.name === 'silence') {
      bump(silencePicks, pick.source);
      continue;
    }
    const picks = byMember.get(pick.name) ?? {};
    bump(picks, pick.source);
    byMember.set(pick.name, picks);
    const cp = String(row.detail?.checkpointId ?? 'unknown');
    checkpoints[cp] ??= {};
    bump(checkpoints[cp], pick.name);
  }
  return { byMember, silencePicks, checkpoints };
}

function flagsOf(members: MemberParticipation[], replies: number): string[] {
  const flags: string[] = [];
  const voiced = members.filter((member) => member.replies > 0).length;
  for (const member of members) {
    if (member.roundsSince >= PARTICIPATION_MIN_ROUNDS && (member.roundShare ?? 0) < QUIET_ROUND_SHARE) flags.push(`quiet: ${member.name} spoke in ${member.roundsSpoken} of ${member.roundsSince} rounds present${member.roundsAway ? ` (away ${member.roundsAway})` : ''}`);
    if (voiced >= 3 && replies >= PARTICIPATION_MIN_ROUNDS && (member.replyShare ?? 0) > DOMINANT_REPLY_SHARE) flags.push(`dominant: ${member.name} wrote ${member.replies} of ${replies} member replies`);
  }
  return flags;
}

function memberRow(name: string, played: string[][], present: Array<Set<string> | null>, replies: number, picks: Record<string, number>): MemberParticipation {
  const spoke = played.map((round) => round.includes(name));
  const { roundsSince, away, longest, current } = silences(spoke, present, name);
  const roundsSpoken = spoke.filter(Boolean).length;
  const count = played.reduce((sum, round) => sum + round.filter((speaker) => speaker === name).length, 0);
  return { name, replies: count, replyShare: share(count, replies), roundsSpoken, roundsSince, roundsAway: away, roundShare: share(roundsSpoken, roundsSince), longestSilence: longest, currentSilence: current, picks };
}

export function participation(chat: ReadonlyArray<Row>, talkRows: ReadonlyArray<Row> = []): ParticipationReport {
  const { played, starts } = rounds(chat);
  const present = presence(talkRows, starts);
  const { byMember, silencePicks, checkpoints } = tallyPicks(talkRows);
  const names = [...new Set([...played.flat(), ...byMember.keys(), ...present.flatMap((round) => (round ? [...round] : []))])];
  const replies = played.reduce((sum, round) => sum + round.length, 0);
  const members = names.map((name) => memberRow(name, played, present, replies, byMember.get(name) ?? {})).sort((a, b) => b.replies - a.replies || a.name.localeCompare(b.name));
  return { rounds: played.length, roundsWithPresence: present.filter(Boolean).length, replies, voicesPerRound: played.length ? Math.round((replies / played.length) * 100) / 100 : null, members, silencePicks, checkpoints, flags: flagsOf(members, replies) };
}

const fmt = (value: number | null) => (value === null ? '—' : String(value));

export function renderParticipation(report: ParticipationReport | null | undefined): string {
  if (!report) return '## Participation\n\nNo chat file (pass --chat <group chat .jsonl>, or put chat.jsonl beside the journal).\n';
  const sources = [...new Set(report.members.flatMap((member) => Object.keys(member.picks)))].sort();
  const lines = ['## Participation', '', `- ${report.rounds} player rounds (${report.roundsWithPresence} with presence recorded), ${report.replies} member replies, ${fmt(report.voicesPerRound)} voices a round`, ''];
  lines.push(`| member | replies | reply share | rounds spoken | rounds present | away | round share | longest silence | current silence | ${sources.map((source) => `picks ${source}`).join(' | ')} |`);
  lines.push(`|---|---|---|---|---|---|---|---|---|${sources.map(() => '---').join('|')}|`);
  for (const m of report.members) lines.push(`| ${m.name} | ${m.replies} | ${fmt(m.replyShare)} | ${m.roundsSpoken} | ${m.roundsSince} | ${m.roundsAway} | ${fmt(m.roundShare)} | ${m.longestSilence} | ${m.currentSilence} | ${sources.map((source) => m.picks[source] ?? 0).join(' | ')} |`);
  const silence = Object.entries(report.silencePicks).map(([source, count]) => `${source} ${count}`).join(', ');
  lines.push('', `Silence picks: ${silence || 'none'}. Picks are talk-control decisions (journal); replies are what the chat holds, so a pick can differ from a posted reply (vetoed or empty).`);
  lines.push(`Silences count player rounds without a reply where the member was present, from its first reply or first recorded presence on; presence is the talk rows' eligible members (rounds without them count everyone present, the old rule). Flags: quiet below ${QUIET_ROUND_SHARE} of rounds over ${PARTICIPATION_MIN_ROUNDS}+ rounds; dominant above ${DOMINANT_REPLY_SHARE} of replies with 3+ voices. A member never seen and never eligible is not listed.`);
  if (report.flags.length) lines.push('', ...report.flags.map((flag) => `- ${flag}`));
  return `${lines.join('\n')}\n`;
}
