export const FEEDBACK_RATES = ['swipes', 'edits', 'regenerates', 'deletes', 'flags', 'emptySends'] as const;
export type FeedbackRate = (typeof FEEDBACK_RATES)[number];

export const BY_FEATURE_MIN_REPLIES = 20;

export interface FeedbackTally {
  replies: number;
  counts: Record<FeedbackRate, number>;
  editShares: number[];
  recoveries: number;
}

export interface FeedbackGroup {
  replies: number;
  counts: Record<FeedbackRate, number>;
  rates: Record<FeedbackRate, number | null>;
  meanEditShare: number | null;
  recoveries: number;
}

export interface FeedbackSplit {
  key: string;
  on: FeedbackGroup;
  off: FeedbackGroup;
}

export interface FeedbackReport {
  rows: number;
  totals: FeedbackGroup;
  checkpoints: Record<string, FeedbackGroup>;
  routes: Record<string, FeedbackGroup>;
  byFeature?: { minReplies: number; switches: FeedbackSplit[]; passes: FeedbackSplit[] };
}

type Row = Record<string, any>;

const empty = (): FeedbackTally => ({ replies: 0, counts: Object.fromEntries(FEEDBACK_RATES.map((rate) => [rate, 0])) as Record<FeedbackRate, number>, editShares: [], recoveries: 0 });

const per100 = (count: number, replies: number) => (replies ? Math.round((count / replies) * 10000) / 100 : null);

const group = (tally: FeedbackTally): FeedbackGroup => ({
  replies: tally.replies,
  counts: tally.counts,
  rates: Object.fromEntries(FEEDBACK_RATES.map((rate) => [rate, per100(tally.counts[rate], tally.replies)])) as Record<FeedbackRate, number | null>,
  meanEditShare: tally.editShares.length ? Math.round((tally.editShares.reduce((sum, share) => sum + share, 0) / tally.editShares.length) * 1000) / 1000 : null,
  recoveries: tally.recoveries,
});

export const feedbackRateOf = (detail: Row): FeedbackRate | 'reply' | 'recovery' | null => {
  if (detail.by === 'auto') return 'recovery';
  if (detail.kind === 'reply') return 'reply';
  if (detail.kind === 'swipe') return detail.generated === false ? null : 'swipes';
  if (detail.kind === 'edit') return detail.line === 'player' ? null : 'edits';
  if (detail.kind === 'regenerate') return 'regenerates';
  if (detail.kind === 'delete') return 'deletes';
  if (detail.kind === 'flag') return detail.by === 'author' ? null : 'flags';
  if (detail.kind === 'empty-send') return 'emptySends';
  return null;
};

const count = (tally: FeedbackTally, detail: Row) => {
  const rate = feedbackRateOf(detail);
  if (rate === 'reply') tally.replies += 1;
  else if (rate === 'recovery') tally.recoveries += 1;
  else if (rate) {
    tally.counts[rate] += 1;
    if (rate === 'edits' && typeof detail.share === 'number') tally.editShares.push(detail.share);
  }
};

const into = (map: Map<string, FeedbackTally>, key: string, detail: Row) => {
  if (!map.has(key)) map.set(key, empty());
  count(map.get(key) as FeedbackTally, detail);
};

export function turnPasses(rows: ReadonlyArray<Row>): Map<string, Set<string>> {
  const passes = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.turnId || (row.kind !== 'judge' && row.kind !== 'model-call')) continue;
    const name = row.kind === 'judge' ? `judge:${row.detail?.use ?? '?'}` : `model:${row.detail?.pass ?? row.detail?.role ?? '?'}`;
    if (!passes.has(row.turnId)) passes.set(row.turnId, new Set());
    (passes.get(row.turnId) as Set<string>).add(name);
  }
  return passes;
}

const splits = (details: Row[], keysOf: (detail: Row) => Set<string> | null, universe: Set<string>, minReplies: number): FeedbackSplit[] => {
  const out: FeedbackSplit[] = [];
  for (const key of [...universe].sort()) {
    const on = empty();
    const off = empty();
    for (const detail of details) {
      const keys = keysOf(detail);
      if (!keys) continue;
      count(keys.has(key) ? off : on, detail);
    }
    if (on.replies >= minReplies && off.replies >= minReplies) out.push({ key, on: group(on), off: group(off) });
  }
  return out;
};

export function feedbackKpis(rows: ReadonlyArray<Row>, { byFeature = false, minReplies = BY_FEATURE_MIN_REPLIES } = {}): FeedbackReport | null {
  const details = rows.filter((row) => row.kind === 'feedback' && row.detail && typeof row.detail.kind === 'string').map((row) => row.detail as Row);
  if (!details.length) return null;
  const totals = empty();
  const checkpoints = new Map<string, FeedbackTally>();
  const routes = new Map<string, FeedbackTally>();
  for (const detail of details) {
    count(totals, detail);
    into(checkpoints, String(detail.checkpoint ?? '(none)'), detail);
    into(routes, String(detail.route ?? '(unknown)'), detail);
  }
  const report: FeedbackReport = {
    rows: details.length,
    totals: group(totals),
    checkpoints: Object.fromEntries([...checkpoints.entries()].sort().map(([key, tally]) => [key, group(tally)])),
    routes: Object.fromEntries([...routes.entries()].sort().map(([key, tally]) => [key, group(tally)])),
  };
  if (byFeature) {
    const switches = new Set(details.flatMap((detail) => (Array.isArray(detail.off) ? detail.off as string[] : [])));
    const passes = turnPasses(rows);
    const ranAnywhere = new Set([...passes.values()].flatMap((set) => [...set]));
    report.byFeature = {
      minReplies,
      switches: splits(details, (detail) => (Array.isArray(detail.off) ? new Set(detail.off as string[]) : null), switches, minReplies),
      passes: splits(details, (detail) => {
        if (!detail.turnId) return null;
        const ran = passes.get(detail.turnId) ?? new Set<string>();
        return new Set([...ranAnywhere].filter((name) => !ran.has(name)));
      }, ranAnywhere, minReplies),
    };
  }
  return report;
}

const fmt = (value: number | null) => (value === null ? '—' : String(value));

export function renderFeedback(report: FeedbackReport | null | undefined): string {
  if (!report) return '## Play feedback\n\nNo feedback rows (diagnostics.feedback off, or a journal from before W-E).\n';
  const lines = ['## Play feedback', '', `- ${report.rows} feedback rows; replies ${report.totals.replies}; mean edited share ${fmt(report.totals.meanEditShare)}; automatic recoveries ${report.totals.recoveries ?? 0} (not in the rates)`, ''];
  lines.push('| scope | replies | ' + FEEDBACK_RATES.join(' | ') + ' |', '|---|---|' + FEEDBACK_RATES.map(() => '---').join('|') + '|');
  const row = (label: string, entry: FeedbackGroup) => lines.push(`| ${label} | ${entry.replies} | ${FEEDBACK_RATES.map((rate) => fmt(entry.rates[rate])).join(' | ')} |`);
  row('all', report.totals);
  for (const [key, entry] of Object.entries(report.checkpoints)) row(`checkpoint ${key}`, entry);
  for (const [key, entry] of Object.entries(report.routes)) row(`route ${key}`, entry);
  lines.push('', 'Rates are per 100 replies (every rendered reply, swipes included). Swipes count new replies, not browsing; edits count replies, not player lines; flags count Flag, not /cp case.');
  if (report.byFeature) {
    const split = (title: string, entries: FeedbackSplit[], offLabel: string, onLabel: string) => {
      lines.push('', `### ${title}`, '');
      if (!entries.length) {
        lines.push(`None with at least ${report.byFeature?.minReplies} replies on each side.`);
        return;
      }
      lines.push(`| key | ${onLabel} replies | swipes | edits | ${offLabel} replies | swipes | edits |`, '|---|---|---|---|---|---|---|');
      for (const entry of entries) {
        lines.push(`| ${entry.key} | ${entry.on.replies} | ${fmt(entry.on.rates.swipes)} | ${fmt(entry.on.rates.edits)} | ${entry.off.replies} | ${fmt(entry.off.rates.swipes)} | ${fmt(entry.off.rates.edits)} |`);
      }
    };
    split('By switch (off vs on)', report.byFeature.switches, 'off', 'on');
    split('By pass on the turn (did not run vs ran)', report.byFeature.passes, 'not run', 'ran');
  }
  lines.push('');
  return lines.join('\n');
}
