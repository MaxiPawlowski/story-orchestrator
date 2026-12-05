import type { LifeAuthorView } from "@runtime/lifeSnapshot";
import type { LabelAuthorRow } from "@engine/life/labels";
import type { AxisStep } from "@engine/life/beats";
import type { CommitmentAuthorRow } from "@engine/life/commitments";
import type { CuesAuthorView } from "@runtime/cuePort";
import { Button } from "@components/ui/Button";

const towardLabel = (toward: string, names: Record<string, string>) => (toward === "player" ? "the player" : names[toward] ?? toward);

const WRITER_LABEL = { read: "the reader", checkpoint: "a checkpoint", transition: "a transition", author: "you" } as const;

export type MeanwhileDecide = (id: string, status: "accepted" | "rejected") => void;

const AxisWhy = ({ steps }: { steps: AxisStep[] | undefined }) => (steps?.length ? (
  <details data-so="life-axis-why" className="ml-2">
    <summary className="opacity-70">why this number</summary>
    <ul className="list-none p-0 m-0">
      {steps.map((step) => (
        <li key={step.boundary} data-so="life-axis-step">
          {step.from ?? "start"} → {step.to} <span className="opacity-70">(boundary {step.boundary}, message {step.messageId})</span>
          {step.evidence ? <span> “{step.evidence}”</span> : null}
        </li>
      ))}
    </ul>
  </details>
) : null);

const Labels = ({ rows, names }: { rows: LabelAuthorRow[]; names: Record<string, string> }) => (rows.length ? (
  <ul data-so="life-labels" className="list-none p-0 m-0">
    {rows.map((row) => (
      <li key={row.toward} data-so="life-label" data-toward={row.toward}>
        <div>labels toward {towardLabel(row.toward, names)}: {row.shown ? <span>shown “{row.shown}”</span> : <span className="opacity-70">no public label holds</span>}</div>
        {row.public.map((label, at) => (
          <div key={at} data-so="life-label-public" data-holds={label.holds} className="ml-2 opacity-80">
            public “{label.label}” {label.gate ? `when ${label.gate}` : "always"}{label.follows ? " · follows the feeling" : ""}{label.hold ? ` · hold ${label.hold}` : ""}
          </div>
        ))}
        {row.secrets.map((secret) => (
          <div key={secret.id} data-so="life-label-secret" data-revealed={secret.boundary !== null} className="ml-2 opacity-80">
            secret “{secret.label}” when {secret.gate} · {secret.boundary === null ? "not revealed" : `revealed at boundary ${secret.boundary}, message ${secret.messageId ?? "?"}`}
          </div>
        ))}
      </li>
    ))}
  </ul>
) : null);

const Commitments = ({ rows, names }: { rows: CommitmentAuthorRow[]; names: Record<string, string> }) => (rows.length ? (
  <ul data-so="life-commitments" className="list-none p-0 m-0">
    {rows.map((row) => (
      <li key={row.id} data-so="life-commitment" data-state={row.state} data-overdue={row.overdue} data-to={row.to}>
        promised {towardLabel(row.to, names)}: {row.what} · {row.state === "waiting" ? "not made yet" : `${row.state} at boundary ${row.at}`}
        {row.overdue ? " · overdue" : ""}{row.heard ? "" : " · out of the player's hearing"}
      </li>
    ))}
  </ul>
) : null);

const Cues = ({ cues, member }: { cues: CuesAuthorView | null | undefined; member: string }) => {
  const rows = (cues?.rows ?? []).filter((row) => row.member === member);
  const preview = cues?.previews.find((entry) => entry.member === member);
  const lapses = (cues?.lapses ?? []).filter((lapse) => lapse.recipient === member).slice(-3);
  if (!rows.length && !preview) return null;
  return (
    <ul data-so="life-cues" className="list-none p-0 m-0">
      {rows.map((row) => (
        <li key={row.key} data-so="life-cue" data-key={row.key} data-lane={row.lane}>
          {row.kind} cue{row.lane === "must" ? " (must)" : ""}: {row.text} · offered {row.offers}
          {row.latchedAt !== null ? ` · since boundary ${row.latchedAt}` : ""}{row.landedAt !== null ? ` · landed at boundary ${row.landedAt}` : ""}
        </li>
      ))}
      {preview ? (
        <li data-so="life-cue-next" className="opacity-80">
          next reply: {preview.winner ?? "no cue"}{preview.tiedWith.length ? ` · tied with ${preview.tiedWith.join(", ")} (declaration order decides)` : ""}
          {preview.ranked.length > 1 ? ` · then ${preview.ranked.slice(1).join(", ")}` : ""}
          {preview.dropped.length ? ` · held: ${preview.dropped.map((entry) => `${entry.key} (${entry.reason})`).join(", ")}` : ""}
        </li>
      ) : null}
      {lapses.map((lapse) => (
        <li key={`${lapse.key}:${lapse.at}`} data-so="life-cue-lapse" className="opacity-70">lapsed: {lapse.key} ({lapse.reason}) at boundary {lapse.at}</li>
      ))}
    </ul>
  );
};

export const CharacterLifePanel = ({ life, onDecide, cues }: { life: LifeAuthorView; onDecide?: MeanwhileDecide; cues?: CuesAuthorView | null }) => {
  const names = Object.fromEntries(life.rows.map((row) => [row.id, row.name]));
  const waiting = life.proposals.filter((proposal) => proposal.status === "proposed");
  const settled = life.proposals.filter((proposal) => proposal.status === "accepted" || proposal.status === "applied").slice(-6);
  return (
    <section id="so-character-life" aria-label="Character life" className="mt-3 text-xs">
      <div className="font-medium mb-1">Character life</div>
      {life.clock ? (
        <div data-so="life-clock" className="mb-2">
          Story time: {life.clock.label} <span className="opacity-70">(story_time {life.clock.time})</span>
          {life.clock.move ? (
            <span data-so="life-clock-move" className="opacity-70">
              {" "}· moved {life.clock.move.from} → {life.clock.move.to} by {WRITER_LABEL[life.clock.move.writer]} at message {life.clock.move.messageId}, boundary {life.clock.move.boundary}
            </span>
          ) : null}
        </div>
      ) : null}
      {life.rows.map((row) => (
        <div key={row.id} data-so="life-member" data-member={row.id} className="mb-2">
          <div className="font-medium">
            {row.name}
            {row.mood ? <span className="opacity-70"> · {row.mood}</span> : null}
            {row.away ? <span data-so="life-away" className="opacity-70"> · away at {row.away}</span> : null}
          </div>
          {row.relationships.length > 0 && (
            <ul className="list-none p-0 m-0">
              {row.relationships.map((axis) => (
                <li key={axis.key} data-so="life-axis" data-key={axis.key}>
                  {axis.axis} toward {towardLabel(axis.toward, names)}: {axis.value} <span className="opacity-70">({axis.range[0]} to {axis.range[1]})</span>
                  <AxisWhy steps={life.history?.[axis.key]} />
                </li>
              ))}
            </ul>
          )}
          <Labels rows={(life.labels ?? []).filter((label) => label.member === row.id)} names={names} />
          <Commitments rows={(life.commitments ?? []).filter((commitment) => commitment.member === row.id)} names={names} />
          <Cues cues={cues} member={row.id} />
          {row.agendas.map((agenda) => (
            <div key={agenda.id} data-so="life-agenda" data-agenda={agenda.id} data-method={agenda.method ?? undefined} data-ended={agenda.end ? "true" : undefined}>
              {agenda.goal}: {agenda.method ? `way ${agenda.method}, ` : ""}{agenda.done} of {agenda.of}
              {agenda.next ? <span className="opacity-70"> · next: {agenda.next}</span> : null}
              {agenda.left.length ? <span data-so="life-agenda-left" className="opacity-70"> · gave up: {agenda.left.join(", ")}</span> : null}
              {agenda.end ? <span data-so="life-agenda-end" className="opacity-70"> · ended: {agenda.end}</span> : null}
              {agenda.paused ? <span data-so="life-agenda-paused" className="opacity-70"> · paused (Adaptive agendas is off)</span> : null}
            </div>
          ))}
        </div>
      ))}
      {life.scopeOverflow.length > 0 && (
        <div data-so="life-overflow" className="opacity-70">Not read this turn: {life.scopeOverflow.join(", ")}</div>
      )}
      {waiting.length > 0 && (
        <div data-so="life-proposals">
          <div className="font-medium">Meanwhile, proposed</div>
          {waiting.map((proposal) => (
            <div key={proposal.id} data-so="life-proposal" data-id={proposal.id} className="flex flex-wrap items-center gap-1">
              <span>{names[proposal.memberId] ?? proposal.memberId}: {proposal.text}</span>
              {onDecide && (
                <>
                  <Button type="button" data-so="life-proposal-accept" onClick={() => onDecide(proposal.id, "accepted")}>Accept</Button>
                  <Button type="button" data-so="life-proposal-reject" onClick={() => onDecide(proposal.id, "rejected")}>Reject</Button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {settled.length > 0 && (
        <div data-so="life-proposals-settled">
          <div className="font-medium">Meanwhile, accepted</div>
          {settled.map((proposal) => (
            <div key={proposal.id} data-so="life-proposal-settled" data-status={proposal.status}>
              {names[proposal.memberId] ?? proposal.memberId}: {proposal.text}
              <span className="opacity-70"> · {proposal.status === "applied" ? "in their private notes" : "lands at the next reply"}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
