import type { TraceProjection, TraceSpan, TurnTrace } from "@runtime/turnTrace";
import { summarizeTurn, type TurnSummary } from "@runtime/turnTraceView";
import { Badge } from "@components/ui/Badge";
import { Section } from "@components/ui/Section";

export const WATERFALL_ROWS = 40;

const seconds = (ms: number | null) => (ms === null ? "none yet" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const percent = (share: number | undefined) => `${Math.round((share ?? 0) * 100)}%`;

const KIND_WORD: Record<TraceSpan["kind"], string> = {
  reply: "reply", judge: "judge", "model-call": "model", "boundary-work": "boundary", read: "read", effect: "effect", image: "picture",
};

const shareWord = (kind: string) => (kind === "untraced" ? "untraced wait" : KIND_WORD[kind as TraceSpan["kind"]]);

const tokenText = (summary: TurnSummary) => {
  const known = summary.tokens.input + summary.tokens.output;
  const unknown = summary.tokens.unknown ? `, ${summary.tokens.unknown} call${summary.tokens.unknown === 1 ? "" : "s"} unmetered` : "";
  return `${known} tokens (${summary.tokens.input} in, ${summary.tokens.output} out${unknown})`;
};

const SpanRow = ({ span, turn, scale, critical }: { span: TraceSpan; turn: TurnTrace; scale: number; critical: boolean }) => {
  const left = Math.max(0, ((span.startedAt - turn.startedAt) / scale) * 100);
  const width = Math.max(0.5, (span.ms / scale) * 100);
  return (
    <li data-so="trace-span" data-kind={span.kind} data-critical={critical ? "true" : undefined} className="so-waterfall-row">
      <span className="so-waterfall-label" title={span.route ?? undefined}>
        {span.parent ? "· " : ""}{KIND_WORD[span.kind]} {span.name}
      </span>
      <span className="so-waterfall-track">
        <span className="so-waterfall-bar" style={{ left: `${Math.min(left, 99.5)}%`, width: `${Math.min(width, 100 - Math.min(left, 99.5))}%` }} />
      </span>
      <span className="so-waterfall-ms">
        {seconds(span.ms)}{span.queueMs ? ` (waited ${seconds(span.queueMs)})` : ""}{span.outcome === "ok" ? "" : ` · ${span.outcome}`}
      </span>
    </li>
  );
};

const TurnBlock = ({ turn, open }: { turn: TurnTrace; open: boolean }) => {
  const summary = summarizeTurn(turn);
  const critical = new Set(summary.critical);
  const spans = [...turn.spans].sort((left, right) => left.startedAt - right.startedAt);
  const scale = Math.max(1, summary.wallMs, ...spans.map((span) => span.endedAt - turn.startedAt));
  const shown = spans.slice(0, WATERFALL_ROWS);
  const share = Object.entries(summary.share).filter(([, value]) => (value ?? 0) >= 0.01).sort((left, right) => (right[1] ?? 0) - (left[1] ?? 0));
  return (
    <Section collapsible defaultOpen={open} data-so="trace-turn" title={<>Message {turn.messageId} · {seconds(summary.wallMs)}</>}>
      <ul className="so-plain-list" data-so="trace-totals">
        <li>First reply after {seconds(summary.firstReplyMs)}; {summary.replies} repl{summary.replies === 1 ? "y" : "ies"}</li>
        <li>{summary.judgeCalls} judge calls, {summary.modelCalls} model calls, {tokenText(summary)}</li>
        <li data-so="trace-share">
          Critical path {seconds(summary.criticalMs)}: {share.map(([kind, value]) => `${shareWord(kind)} ${percent(value)}`).join(", ") || "nothing yet"}
        </li>
      </ul>
      <ol className="so-waterfall" data-so="trace-spans">
        {shown.map((span) => <SpanRow key={span.spanId} span={span} turn={turn} scale={scale} critical={critical.has(span.spanId)} />)}
      </ol>
      {spans.length > shown.length && <p className="so-muted">{spans.length - shown.length} more in the export.</p>}
    </Section>
  );
};

export const TurnWaterfall = ({ view }: { view: TraceProjection | null | undefined }) => {
  if (!view) return null;
  const turns = [...view.turns].reverse();
  return (
    <section id="so-turn-trace" data-so="turn-trace" className="so-console-block" aria-labelledby="so-turn-trace-title">
      <h4 id="so-turn-trace-title">Turns</h4>
      <p className="so-muted">
        What each player turn set off, on one timeline. Bars on the critical path are marked. Author view only;{" "}
        <code>storyOrchestratorTrace.export()</code> gives the whole record.
      </p>
      {turns.length === 0
        ? <p data-so="trace-empty">No player turn traced since this page loaded.</p>
        : turns.map((turn, index) => <TurnBlock key={turn.turnId} turn={turn} open={index === 0} />)}
      {view.untraced > 0 && <p className="so-muted" data-so="trace-untraced"><Badge>{view.untraced}</Badge> calls served no player line (author actions, startup).</p>}
    </section>
  );
};

export default TurnWaterfall;
