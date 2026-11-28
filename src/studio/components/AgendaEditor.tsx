import React, { useState } from "react";
import {
  AGENDA_ASKS_PLAYER, AGENDA_ENDS_MAX, AGENDA_EVERY_DEFAULT, AGENDA_LIMIT_MAX, AGENDA_METHODS_MAX,
  type Agenda, type AgendaEnd, type AgendaMethod, type AgendaPace, type AgendaStep,
} from "@engine/lifeSchema";
import { SegmentedControl } from "@components/ui/SegmentedControl";
import { Button } from "@components/ui/Button";
import { IconButton } from "@components/ui/IconButton";
import { StatusText } from "@components/ui/StatusText";
import { useDraftStore } from "../draft";
import { setAgendas } from "../gameMutations";
import GateBuilder from "./GateBuilder";
import { FieldGuide, LabeledNumber, LabeledSelect, LabeledText, SwitchGate, compact, removeAt, replaceAt } from "./StudioFields";

const SLUG = /^[a-z0-9][a-z0-9-]{0,31}$/;

const freshId = (used: readonly string[], base: string): string => {
  let suffix = used.length + 1;
  while (used.includes(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
};

const PRIORITY_OPTIONS = [{ value: "", label: "Default (3)" }, { value: "5", label: "5, most pressing" }, { value: "4", label: "4" }, { value: "3", label: "3" },
  { value: "2", label: "2" }, { value: "1", label: "1, least pressing" }];

const PACE_OPTIONS = [{ value: "per_n_boundaries", label: "Every few turns" }, { value: "per_chapter", label: "Once a chapter" }];

type Mode = "steps" | "ways";

const MODE_OPTIONS = [{ value: "steps", label: "One plan" }, { value: "ways", label: "Ways (methods)" }] as const;

const StepRow = ({ name, step, owner, onChange, onRemove }: { name: string; step: AgendaStep; owner: string; onChange: (step: AgendaStep) => void; onRemove: () => void }) => {
  const draft = useDraftStore((state) => state.draft);
  const asks = [{ value: "", label: "Nobody" }, { value: AGENDA_ASKS_PLAYER, label: "The player" },
    ...draft.roster.filter((member) => member.id !== owner).map((member) => ({ value: member.id, label: member.name ?? member.id }))];
  return (
    <div data-so="agenda-step" className="flex flex-col gap-1">
      <div className="flex flex-wrap items-end gap-2">
        <LabeledText label={`${name} text`} value={step.text} placeholder="buys a second boat" onChange={(text) => onChange({ ...step, text })} />
        <LabeledSelect label={`${name} asks`} value={step.asks ?? ""} options={asks} onChange={(value) => onChange(compact({ ...step, asks: value || undefined }))} />
        <IconButton icon="fa-xmark" label={`Remove ${name}`} onClick={onRemove} />
      </div>
      <SwitchGate label={`${name} waits for`} text="Waits until" gate={step.when} qualities={draft.qualities} onChange={(when) => onChange(compact({ ...step, when }))} />
    </div>
  );
};

const StepList = ({ name, steps, owner, onChange }: { name: string; steps: AgendaStep[]; owner: string; onChange: (steps: AgendaStep[]) => void }) => (
  <div className="flex flex-col gap-2">
    {steps.map((step, index) => (
      <StepRow key={index} name={`${name} step ${index + 1}`} step={step} owner={owner}
        onChange={(next) => onChange(replaceAt(steps, index, next))} onRemove={() => onChange(removeAt(steps, index))} />
    ))}
    <Button size="sm" className="self-start" onClick={() => onChange([...steps, { text: "" }])}>+ {name} step</Button>
  </div>
);

const MethodRow = ({ name, method, owner, onChange, onRemove }: { name: string; method: AgendaMethod; owner: string; onChange: (next: AgendaMethod) => void; onRemove: () => void }) => {
  const qualities = useDraftStore((state) => state.draft.qualities);
  const label = `${name} way ${method.id}`;
  const patch = (value: Partial<AgendaMethod>) => onChange(compact({ ...method, ...value }));
  return (
    <div data-so="agenda-method" data-method={method.id} className="st-subpanel flex flex-col gap-2 p-2">
      <div className="flex flex-wrap items-end gap-2">
        <span className="st-pill px-2 py-0.5 text-[11px]">{method.id}</span>
        <LabeledText label={`${label} limit`} value={method.limit ?? ""} maxLength={AGENDA_LIMIT_MAX} placeholder="never harms a child (only this character hears it)"
          onChange={(limit) => patch({ limit: limit.trim() ? limit : undefined })} />
        <IconButton icon="fa-xmark" label={`Remove ${label}`} onClick={onRemove} />
      </div>
      <SwitchGate label={`${label} tried while`} text="Try this way only while" gate={method.when} qualities={qualities} onChange={(when) => patch({ when })} />
      <SwitchGate label={`${label} given up when`} text="Give this way up for good when" gate={method.abandon_when} qualities={qualities}
        onChange={(abandon_when) => patch({ abandon_when })} />
      <StepList name={label} steps={method.steps} owner={owner} onChange={(steps) => patch({ steps })} />
    </div>
  );
};

const EndRow = ({ name, end, onChange, onRemove }: { name: string; end: AgendaEnd; onChange: (next: AgendaEnd) => void; onRemove: () => void }) => {
  const qualities = useDraftStore((state) => state.draft.qualities);
  const label = `${name} end ${end.id}`;
  return (
    <div data-so="agenda-end" data-end={end.id} className="st-subpanel flex flex-col gap-1 p-2">
      <div className="flex flex-wrap items-end gap-2">
        <span className="st-pill px-2 py-0.5 text-[11px]">{end.id}</span>
        <LabeledText label={`${label} label`} value={end.label ?? ""} maxLength={60} placeholder="paid in full"
          onChange={(text) => onChange(compact({ ...end, label: text.trim() ? text : undefined }))} />
        <IconButton icon="fa-xmark" label={`Remove ${label}`} onClick={onRemove} />
      </div>
      <GateBuilder gate={end.when} qualities={qualities} onChange={(when) => onChange({ ...end, when })} />
    </div>
  );
};

const withMode = (agenda: Agenda, mode: Mode): Agenda => {
  const copy: Partial<Agenda> = { ...agenda };
  delete copy.steps;
  delete copy.methods;
  const steps = (mode === "ways" ? agenda.steps : agenda.methods?.[0]?.steps) ?? [];
  return (mode === "ways" ? { ...copy, methods: [{ id: "first", steps: steps.length ? steps : [{ text: "" }] }] } : { ...copy, steps }) as Agenda;
};

const WaysSection = ({ name, agenda, owner, patch }: { name: string; agenda: Agenda; owner: string; patch: (value: Partial<Agenda>) => void }) => {
  const methods = agenda.methods ?? [];
  return (
    <>
      {methods.map((method, index) => (
        <MethodRow key={method.id} name={name} method={method} owner={owner}
          onChange={(next) => patch({ methods: replaceAt(methods, index, next) })} onRemove={() => patch({ methods: removeAt(methods, index) })} />
      ))}
      <Button size="sm" className="self-start" disabled={methods.length >= AGENDA_METHODS_MAX}
        onClick={() => patch({ methods: [...methods, { id: freshId(methods.map((method) => method.id), "way"), steps: [{ text: "" }] }] })}>+ {name} way</Button>
    </>
  );
};

const EndsSection = ({ name, agenda, patch }: { name: string; agenda: Agenda; patch: (value: Partial<Agenda>) => void }) => {
  const ends = agenda.ends ?? [];
  return (
    <>
      <span className="text-xs st-muted">Ends (the first that holds, in this order, stops the plan for good)</span>
      {ends.map((end, index) => (
        <EndRow key={end.id} name={name} end={end} onChange={(next) => patch({ ends: replaceAt(ends, index, next) })} onRemove={() => patch({ ends: removeAt(ends, index) })} />
      ))}
      <Button size="sm" className="self-start" disabled={ends.length >= AGENDA_ENDS_MAX}
        onClick={() => patch({ ends: [...ends, { id: freshId(ends.map((end) => end.id), "end"), when: { all: [] } }] })}>+ {name} end</Button>
    </>
  );
};

const AgendaRow = ({ owner, agenda, onChange, onRemove }: { owner: string; agenda: Agenda; onChange: (next: Agenda) => void; onRemove: () => void }) => {
  const name = `${owner} agenda ${agenda.id}`;
  const patch = (value: Partial<Agenda>) => onChange(compact({ ...agenda, ...value }));
  const mode: Mode = agenda.methods ? "ways" : "steps";
  return (
    <div data-so="agenda-row" data-agenda={agenda.id} data-so-anchor={`agenda-${owner}-${agenda.id}`} className="st-subpanel flex flex-col gap-2 p-2">
      <div className="flex flex-wrap items-end gap-2">
        <span className="st-pill px-2 py-0.5 text-[11px]">{agenda.id}</span>
        <LabeledText label={`${name} goal`} value={agenda.goal} placeholder="clear the family debt" onChange={(goal) => patch({ goal })} />
        <LabeledSelect label={`${name} priority`} value={agenda.priority ? String(agenda.priority) : ""} options={PRIORITY_OPTIONS}
          onChange={(value) => patch({ priority: value ? Number(value) : undefined })} />
        <IconButton icon="fa-xmark" label={`Remove ${name}`} onClick={onRemove} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <LabeledSelect label={`${name} pace`} value={agenda.pace} options={PACE_OPTIONS}
          onChange={(pace) => patch({ pace: pace as AgendaPace, every: pace === "per_n_boundaries" ? agenda.every : undefined })} />
        {agenda.pace === "per_n_boundaries" && (
          <LabeledNumber label={`${name} every`} value={agenda.every ?? AGENDA_EVERY_DEFAULT} min={1} max={99} onChange={(every) => patch({ every })} />
        )}
        <SegmentedControl<Mode> size="sm" label={`${name} plan shape`} value={mode} options={MODE_OPTIONS} onChange={(next) => onChange(withMode(agenda, next))} />
      </div>
      {mode === "ways"
        ? <WaysSection name={name} agenda={agenda} owner={owner} patch={patch} />
        : <StepList name={name} steps={agenda.steps ?? []} owner={owner} onChange={(steps) => onChange({ ...agenda, steps })} />}
      <EndsSection name={name} agenda={agenda} patch={patch} />
    </div>
  );
};

const AgendaEditor: React.FC<{ memberId: string }> = ({ memberId }) => {
  const member = useDraftStore((state) => state.draft.roster.find((entry) => entry.id === memberId));
  const mutate = useDraftStore((state) => state.mutate);
  const [id, setId] = useState("");
  if (!member) return null;
  const agendas = member.agenda ?? [];
  const set = (next: Agenda[]) => mutate((current) => setAgendas(current, memberId, next));
  const fresh = id.trim();
  const problem = !fresh ? null : !SLUG.test(fresh) ? "Use lowercase letters, digits and dashes." : agendas.some((entry) => entry.id === fresh) ? "That id is taken." : null;
  return (
    <div data-so="agenda-editor" data-member={memberId} className="st-subpanel flex flex-col gap-2 p-3">
      <div className="text-sm font-medium">Off-stage plans<FieldGuide topic="character-life" /><FieldGuide topic="adaptive-agendas" /></div>
      {agendas.map((agenda, index) => (
        <AgendaRow key={agenda.id} owner={memberId} agenda={agenda} onChange={(next) => set(replaceAt(agendas, index, next))} onRemove={() => set(removeAt(agendas, index))} />
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <LabeledText label={`${memberId} new agenda id`} value={id} size="sm" placeholder="debt" onChange={setId} />
        <Button disabled={!fresh || Boolean(problem)} onClick={() => {
          set([...agendas, { id: fresh, goal: "", steps: [{ text: "" }], pace: "per_n_boundaries" }]);
          setId("");
        }}>+ Plan for {member.name ?? member.id}</Button>
      </div>
      {problem && <StatusText tone="warn" as="span" className="text-xs">{problem}</StatusText>}
    </div>
  );
};

export default AgendaEditor;
