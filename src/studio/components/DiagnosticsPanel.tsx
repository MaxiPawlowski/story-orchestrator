import React from "react";
import type { ValidationError } from "@engine/index";
import { useDraftStore } from "../draft";
import type { Diagnostic } from "../diagnostics";
import { placeOf, schemaConsequence } from "../schemaErrors";
import { diagnosticTarget, type DiagnosticTarget } from "../diagnosticTarget";
import { Button } from "@components/ui/Button";
import { Callout } from "@components/ui/Callout";
import { getGlobalSettings } from "@runtime/settingsStore";
import TryLinePanel from "./TryLinePanel";

// The plain consequence first, the technical line second. An author reads the first
// line to decide whether to care and the second to find the thing.
type RowProps = { label: string; message: string; path: string; tone: "error" | "warn" | "muted"; consequence?: string; onGoTo?: () => void };

const DiagnosticRow: React.FC<RowProps> = ({ label, message, path, tone, consequence, onGoTo }) => {
  const body = <>
    <div className="flex items-start gap-2">
      <span data-so="repair-code" className={`st-pill px-2 py-0.5 text-[10px] ${tone === "warn" ? "st-text-error" : ""}`}>{label}</span>
      <span className="flex flex-col gap-0.5">
        <span data-so="diagnostic-consequence">{consequence ?? message}</span>
        {consequence && <span className="text-[11px] st-muted">{message}</span>}
      </span>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <span data-so="diagnostic-place" className="text-[11px] st-muted">{path}</span>
      {onGoTo && <Button size="sm" variant="ghost" icon="fa-arrow-right" data-so="diagnostic-goto" onClick={onGoTo}>Go to</Button>}
    </div>
  </>;
  return tone === "error"
    ? <li data-so="diagnostic" data-severity={tone}><Callout tone="error" size="sm">{body}</Callout></li>
    : <li data-so="diagnostic" data-severity={tone} className="st-subpanel flex flex-col gap-0.5 p-2 text-sm">{body}</li>;
};

const DiagnosticsPanel: React.FC<{ onGoTo?: (target: DiagnosticTarget) => void }> = ({ onGoTo }) => {
  const diagnostics = useDraftStore((state) => state.diagnostics);
  const errors = useDraftStore((state) => state.errors);
  const draft = useDraftStore((state) => state.draft);
  const place = (path: string) => placeOf(draft, path);
  const goTo = (path: string) => {
    const target = onGoTo ? diagnosticTarget(draft, path) : null;
    return target && onGoTo ? () => onGoTo(target) : undefined;
  };
  const blocking = diagnostics.filter((entry: Diagnostic) => entry.severity === "blocking");
  const warnings = diagnostics.filter((entry: Diagnostic) => entry.severity === "warning");
  const notes = diagnostics.filter((entry: Diagnostic) => entry.severity === "info");
  const issues = errors.length + blocking.length + warnings.length;
  const tester = getGlobalSettings().copilot.tryLine ? <TryLinePanel /> : null;
  const notesSection = notes.length ? (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold st-muted">Notes ({notes.length})</h3>
      <ul className="flex flex-col gap-1">
        {notes.map((entry, index) => <DiagnosticRow key={index} label={entry.code} message={entry.message} path={place(entry.path)} onGoTo={goTo(entry.path)} tone="muted"
          consequence={entry.consequence} />)}
      </ul>
    </section>
  ) : null;

  if (issues === 0) {
    return (
      <div className="flex flex-col gap-3" aria-label="Diagnostics">
        <Callout tone="ok" data-so="diagnostics-clean"><p>No issues — this story is ready to save.</p></Callout>
        {notesSection}
        {tester}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3" aria-label="Diagnostics">
      {errors.length ? (
        <section className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold st-muted">Schema errors ({errors.length})</h3>
          <ul className="flex flex-col gap-1">
            {errors.map((error: ValidationError, index) => (
              <DiagnosticRow key={index} label="schema" message={error.message} path={place(error.path)} onGoTo={goTo(error.path)} tone="error" consequence={schemaConsequence(error.message)} />
            ))}
          </ul>
        </section>
      ) : null}
      {blocking.length ? (
        <section className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold st-muted">Blocking ({blocking.length})</h3>
          <ul className="flex flex-col gap-1">
            {blocking.map((entry, index) => <DiagnosticRow key={index} label={entry.code} message={entry.message} path={place(entry.path)} onGoTo={goTo(entry.path)} tone="error"
              consequence={entry.consequence} />)}
          </ul>
        </section>
      ) : null}
      {warnings.length ? (
        <section className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold st-muted">Warnings ({warnings.length})</h3>
          <ul className="flex flex-col gap-1">
            {warnings.map((entry, index) => <DiagnosticRow key={index} label={entry.code} message={entry.message} path={place(entry.path)} onGoTo={goTo(entry.path)} tone="warn"
              consequence={entry.consequence} />)}
          </ul>
        </section>
      ) : null}
      {notesSection}
      {tester}
    </div>
  );
};

export default DiagnosticsPanel;
