import { EARLY_FIRE_TEXT, type AuditLeafView, type TransitionAuditView } from "@runtime/transitionAuditView";
import { Button } from "@components/ui/Button";
import { StatusText } from "@components/ui/StatusText";

const SOURCE_TEXT: Record<AuditLeafView["source"], string> = {
  read: "a story read", reconciliation: "a stall re-check", author: "you (/cp set)", code: "code", roll: "a seeded roll", start: "the story's start",
};

const leafSource = (leaf: AuditLeafView): string => {
  const read = leaf.origin ? ` ${leaf.origin}` : "";
  const range = leaf.range ? `, messages ${leaf.range.from}-${leaf.range.to}` : "";
  const at = leaf.boundary === null ? "" : `, turn ${leaf.boundary}`;
  const agree = (leaf.reads?.length ?? 0) > 1 ? `, ${leaf.reads?.length} reads agree` : "";
  const player = leaf.player ? ", the player's line" : "";
  return `${SOURCE_TEXT[leaf.source]}${read}${range}${at}${agree}${player}`;
};

export const TransitionAuditPanel = ({ view, onJump }: { view: TransitionAuditView | null | undefined; onJump?: (messageId: number) => void }) => {
  if (!view) return null;
  return (
    <div className="so-console-block" data-so="transition-audit">
      <h4>Why the story moved</h4>
      <div className="text-xs st-muted" data-so="early-fire-rate">
        {view.rate.early} of {view.rate.fired} fired transition{view.rate.fired === 1 ? "" : "s"} flagged as early
      </div>
      <ol className="list-none m-0 p-0 flex flex-col gap-1">
        {[...view.rows].reverse().map((row) => (
          <li key={row.boundary} data-so="transition-audit-row" data-early={row.early.length ? "true" : "false"}>
            <div>
              <Button variant="ghost" size="sm" onClick={() => onJump?.(row.messageId)}>Turn {row.boundary}</Button> · {row.from} → {row.to}
              <span className="text-xs st-muted"> · turn {row.inCheckpoint} in {row.from}{row.pace ? ` (${row.pace})` : ""}</span>
            </div>
            {row.early.map((reason) => (
              <StatusText key={reason} tone="warn" as="div" data-so="early-fire" data-reason={reason}>Early fire: {EARLY_FIRE_TEXT[reason]}</StatusText>
            ))}
            <ul className="m-0 pl-4 text-xs">
              {row.leaves.map((leaf) => (
                <li key={`${leaf.q}:${leaf.op}`} data-so="audit-leaf" data-source={leaf.source}>
                  {leaf.label} = {String(leaf.value)} <span className="st-muted">from {leafSource(leaf)}</span>
                  {leaf.quote && <div className="st-muted" data-so="audit-quote">“{leaf.quote}”</div>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
};

export default TransitionAuditPanel;
