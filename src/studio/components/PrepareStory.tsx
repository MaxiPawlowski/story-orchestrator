import { useCallback, useEffect, useRef, useState } from "react";
import type { PrepLedgerRow } from "@services/stHost/prepFiles";
import type { DemandStory, PrepItem } from "../../image/prep/demand";
import type { PrepProgress } from "../../image/prep/runner";
import { draftOwnership } from "../agentHost";
import { useDraftStore } from "../draft";
import { Button } from "@components/ui/Button";
import { StatusText } from "@components/ui/StatusText";

export interface PrepareView { items: PrepItem[]; done: string[]; ledger: Record<string, PrepLedgerRow> }

export interface PrepareServices {
  plan(story: DemandStory, signal: AbortSignal): Promise<PrepareView>;
  run(story: DemandStory, signal: AbortSignal, onProgress: (progress: PrepProgress) => void): Promise<PrepProgress>;
}

const host: PrepareServices = {
  plan: async (story, signal) => {
    const { planPrep } = await import("../../image/prep/runnerHost");
    const plan = await planPrep(story, signal);
    const { readPrepLedger } = await import("@services/stHost/prepFiles");
    return { items: plan.items, done: [...plan.done], ledger: await readPrepLedger(story.id ?? "story", signal) };
  },
  run: async (story, signal, onProgress) => {
    const { planPrep, startPrep } = await import("../../image/prep/runnerHost");
    return startPrep(story, await planPrep(story, signal), draftOwnership, signal, onProgress);
  },
};

const SECONDS: Record<PrepItem["flow"], number> = { place: 14, variant: 22, focus: 14 };
const FLOW_LABEL: Record<PrepItem["flow"], string> = { place: "Places", variant: "Place variants", focus: "Focus shots" };

export const estimateMinutes = (items: readonly PrepItem[]): number => Math.ceil(items.reduce((sum, item) => sum + SECONDS[item.flow], 30) * 1.15 / 60);

const statusOf = (item: PrepItem, view: PrepareView): string => {
  if (view.done.includes(item.id)) return view.ledger[item.id]?.status === "graded" ? "graded" : "done";
  const row = view.ledger[item.id];
  return row && row.key === item.key && (row.status === "rejected" || row.status === "failed") ? row.status : "missing";
};

const STATUS_WORD: Record<string, string> = { done: "Ready", graded: "Ready (colour-graded)", missing: "To prepare", rejected: "Refused by the critic", failed: "Failed" };

export default function PrepareStory({ services = host }: { services?: PrepareServices }) {
  const draft: DemandStory = useDraftStore((state) => state.draft);
  const [view, setView] = useState<PrepareView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<PrepProgress | null>(null);
  const [running, setRunning] = useState(false);
  const stopper = useRef<AbortController | null>(null);

  const refresh = useCallback(async (signal: AbortSignal, keepError = false) => {
    try { setView(await services.plan(draft, signal)); if (!keepError) setError(null); }
    catch (cause) { if (!signal.aborted) setError(cause instanceof Error ? cause.message : String(cause)); }
  }, [draft, services]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const start = async () => {
    const controller = new AbortController();
    stopper.current = controller;
    setRunning(true);
    setError(null);
    try { setProgress(await services.run(draft, controller.signal, setProgress)); }
    catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setRunning(false); stopper.current = null; await refresh(new AbortController().signal, true); }
  };

  const missing = view ? view.items.filter((item) => !view.done.includes(item.id)) : [];
  const groups = (["place", "variant", "focus"] as const).map((flow) => ({ flow, items: view?.items.filter((item) => item.flow === flow) ?? [] }))
    .filter((group) => group.items.length);

  return (
    <div id="so-prepare-story" className="flex flex-col gap-3">
      <p className="text-sm">
        Draws, before play, every picture this story asks for: its places with the night and weather variants it can reach, and the focus shots of codex facts.
        The text model is unloaded while it runs, and nothing is drawn during play. Stop any time; Start again picks up where it left off.
      </p>
      {error && <StatusText tone="error" role="alert">{error}</StatusText>}
      {view && !view.items.length && <StatusText tone="info">Nothing to prepare: give a background a prompt, or a codex fact an image.</StatusText>}
      {view && view.items.length > 0 && (
        <>
          <StatusText tone={missing.length ? "warn" : "ok"} role="status" id="so-prepare-summary">
            {missing.length ? `${view.items.length - missing.length} of ${view.items.length} pictures ready; about ${estimateMinutes(missing)} min for the rest.`
              : `All ${view.items.length} pictures are ready.`}
          </StatusText>
          <div className="flex flex-wrap gap-2">
            {!running && <Button id="so-prepare-start" variant="primary" disabled={!missing.length} onClick={() => { void start(); }}>
              {view.items.length === missing.length ? "Start" : "Resume"}
            </Button>}
            {running && <Button id="so-prepare-stop" onClick={() => stopper.current?.abort()}>Stop</Button>}
          </div>
          {progress && <p id="so-prepare-progress" className="text-sm" aria-live="polite">
            {running && progress.current ? `Drawing ${progress.current}. ` : ""}{running && progress.checking ? `${progress.checking} waiting for the check. ` : ""}
            {`${progress.rendered} drawn, ${progress.skipped} already ready, ${progress.rejected} refused, ${progress.failed} failed.`}</p>}
          {groups.map((group) => (
            <section key={group.flow} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold">{FLOW_LABEL[group.flow]}</h3>
              <ul className="flex flex-col gap-1">
                {group.items.map((item) => {
                  const status = statusOf(item, view);
                  const reason = status === "rejected" || status === "failed" || status === "graded" ? view.ledger[item.id]?.reason : undefined;
                  return <li key={item.id} data-so="prep-row" data-status={status} className="flex flex-wrap gap-2 text-sm">
                    <span>{item.label}</span>
                    <StatusText as="span" tone={status === "done" || status === "graded" ? "ok" : status === "missing" ? "info" : "warn"}>{STATUS_WORD[status]}</StatusText>
                    {reason && <span className="opacity-80">{reason}</span>}
                  </li>;
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
