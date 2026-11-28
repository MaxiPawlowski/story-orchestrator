import { useState } from "react";
import type { LivingAuthorView, LivingChoiceRow, LivingProposalRow, LivingSceneRow } from "@runtime/livingSnapshot";
import { savedLine, type LivingSaveResult } from "./LivingSave";
import { Button } from "@components/ui/Button";
import { StatusText } from "@components/ui/StatusText";

export interface LivingActions {
  decide(id: string, status: "accepted" | "rejected", edit?: { name?: string; objective?: string }): Promise<boolean> | void;
  regenerate(id: string): Promise<unknown> | void;
  runNow(): Promise<unknown> | void;
  save(includeUnreached: boolean): Promise<LivingSaveResult>;
}

const STATUS_COPY: Record<LivingProposalRow["status"], string> = {
  proposed: "waiting for you",
  accepted: "lands at the next reply",
  applied: "in the story",
  rejected: "rejected",
  withdrawn: "withdrawn",
  failed: "nothing usable",
};

const sceneLine = (scene: LivingSceneRow): string => `Scene test: ${scene.applied}${scene.applied === scene.drawn ? "" : ` (drawn ${scene.drawn}, spaced)`}`
  + ` · chaos ${scene.chaos} of 4 · odds ${scene.odds.toFixed(2)}${scene.focus ? ` · focus: ${scene.focus}` : ""}`
  + `${scene.changed ? ` · changed: ${scene.changed}` : ""}${scene.advances ? ` · advances: ${scene.advances}` : ""}`;

const choiceLine = (choice: LivingChoiceRow): string => (choice.chosen
  ? `Answers ${choice.chosen.id} (${choice.chosen.kind}, score ${choice.chosen.score}, of ${choice.offered}): ${choice.chosen.text}`
  : `No candidate (${choice.offered} offered): the director wrote as it would with the switch off`);

const ProposalCard = ({ row, actions }: { row: LivingProposalRow; actions?: LivingActions }) => {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(row.name);
  const [objective, setObjective] = useState(row.objective);
  const waiting = row.status === "proposed" && !row.stale;
  return (
    <div data-so="living-proposal" data-id={row.id} data-status={row.status} data-kind={row.branch ? "branch" : "next"} className="border-t border-solid border-[var(--so-line)] mt-1 pt-1">
      <div className="opacity-100">
        {row.branch ? "Branch: " : "Next: "}{row.name || "(nothing written)"}{" "}
        <span className="opacity-70">· {row.stale ? "out of date" : STATUS_COPY[row.status]} · after {row.frontierId}</span>
      </div>
      {row.branch && (
        <div data-so="living-branch-why">
          {row.branch.prepared ? "Prepared ahead: one more way forward from here" : `The story branched because ${row.branch.why || "the player went another way"}`}
          {row.branch.toName ? <span className="opacity-70"> · rejoins at {row.branch.toName}</span> : null}
        </div>
      )}
      {row.scene && <div data-so="living-scene" data-applied={row.scene.applied} className="opacity-70">{sceneLine(row.scene)}</div>}
      {row.choice && <div data-so="living-choice" data-kind={row.choice.chosen?.kind ?? "none"} className="opacity-70" title={row.choice.reasons.join("; ")}>{choiceLine(row.choice)}</div>}
      {row.objective && !editing && <div className="opacity-80">{row.objective}</div>}
      {row.reason && row.status !== "failed" && <div className="opacity-70">Why: {row.reason}</div>}
      {row.issues.length > 0 && <StatusText as="div" tone="warn" data-so="living-issues">{row.issues.join("; ")}</StatusText>}
      {editing && (
        <div className="flex flex-col gap-1">
          <label className="flex flex-col">Name<input data-so="living-edit-name" className="text_pole" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="flex flex-col">
            What happens
            <textarea data-so="living-edit-objective" className="text_pole" rows={3} value={objective} onChange={(event) => setObjective(event.target.value)} />
          </label>
        </div>
      )}
      {actions && (
        <div className="flex flex-wrap items-center gap-1 mt-1">
          {waiting && !editing && (
            <>
              <Button type="button" data-so="living-accept" onClick={() => void actions.decide(row.id, "accepted")}>Accept</Button>
              <Button type="button" data-so="living-reject" onClick={() => void actions.decide(row.id, "rejected")}>Reject</Button>
              <Button type="button" data-so="living-edit" onClick={() => setEditing(true)}>Edit</Button>
            </>
          )}
          {waiting && editing && (
            <>
              <Button type="button" data-so="living-accept-edited"
                onClick={() => { setEditing(false); void actions.decide(row.id, "accepted", { name, objective }); }}>Accept edited</Button>
              <Button type="button" data-so="living-edit-cancel"
                onClick={() => { setEditing(false); setName(row.name); setObjective(row.objective); }}>Cancel</Button>
            </>
          )}
          {(waiting || row.status === "failed") && !editing && (
            <Button type="button" data-so="living-regenerate" onClick={() => void actions.regenerate(row.id)}>Write it again</Button>
          )}
        </div>
      )}
    </div>
  );
};

export const LivingPanel = ({ view, canSave, actions }: { view: LivingAuthorView; canSave: boolean; actions?: LivingActions }) => {
  const [includeUnreached, setIncludeUnreached] = useState(false);
  const [saved, setSaved] = useState<LivingSaveResult | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!actions) return;
    setSaving(true);
    try {
      setSaved(await actions.save(includeUnreached));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section id="so-living" aria-label={view.living ? "Living story" : "Story branches"} className="text-xs opacity-90">
      <div className="font-medium">{view.living ? "Living story" : "Story branches"}</div>
      {view.living && (
        <div data-so="living-summary" className="opacity-80">
          {view.enabled ? `Director on, ${view.autonomy === "auto" ? "writes on its own" : "suggests, you decide"}` : "Director off in settings"}
          {` · ${view.reachedGenerated} of ${view.generated} written turning points reached · ${view.chapters} chapter(s) · ${view.passes} pass(es)`}
          {view.frontierId ? ` · next after ${view.frontierId}` : " · nothing to write yet"}
        </div>
      )}
      {!view.branching && <div className="opacity-70">Branching off in settings.</div>}
      {view.living && actions && (
        <div className="flex flex-wrap items-center gap-1 mt-1">
          <Button id="so-living-run" type="button" disabled={!view.enabled || !view.frontierId} onClick={() => void actions.runNow()}>Write the next turning point now</Button>
        </div>
      )}
      {view.sceneTest && (
        <details id="so-living-scene-tests" className="mt-1">
          <summary>Scene tests ({view.sceneTests?.length ?? 0})</summary>
          {(view.sceneTests ?? []).length === 0
            ? <div className="opacity-70">No scene test drawn yet.</div>
            : (view.sceneTests ?? []).map((scene) => (
              <div key={`${scene.frontierId}:${scene.plannedAt}`} data-so="living-scene-test" data-applied={scene.applied} className="opacity-80">
                After {scene.fromName} (turn {scene.plannedAt}): {sceneLine(scene)}
              </div>
            ))}
        </details>
      )}
      {view.proposals.length === 0
        ? <div className="opacity-70 mt-1">Nothing written yet.</div>
        : view.proposals.map((row) => <ProposalCard key={row.id} row={row} actions={actions} />)}
      {canSave && actions && (
        <div data-so="living-author-save" className="flex flex-col gap-1 mt-2">
          <label className="flex items-center gap-1">
            <input id="so-living-include-unreached" type="checkbox" checked={includeUnreached} onChange={(event) => setIncludeUnreached(event.target.checked)} />
            Keep turning points nobody reached
          </label>
          <div className="flex flex-wrap items-center gap-1">
            <Button id="so-living-author-save" type="button" disabled={saving} onClick={() => void save()}>Save as story</Button>
          </div>
          {saved && <StatusText as="div" data-so="living-save-result" tone={saved.ok ? "neutral" : "warn"}>{savedLine(saved)}</StatusText>}
        </div>
      )}
    </section>
  );
};

export default LivingPanel;
