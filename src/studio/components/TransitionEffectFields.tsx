import React from "react";
import type { Checkpoint, TimeEffect, TransitionEffects } from "@engine/index";
import { Select, TextInput } from "@components/ui/Field";

const count = (raw: string): number => {
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const advanceOf = (days: number, parts: number): TimeEffect => ({ advance: { ...(days ? { days } : {}), ...(parts ? { parts } : {}) } });

export const TransitionTimeEffect: React.FC<{ value: TimeEffect | undefined; times: readonly string[]; onChange: (next: TimeEffect | undefined) => void }> = ({ value, times, onChange }) => {
  const mode = value === undefined ? "" : "advance" in value ? "advance" : "to";
  const pick = (next: string) => {
    if (next === "advance") onChange({ advance: { parts: 1 } });
    else if (next === "to") onChange({ to: { part: times[0] ?? "" } });
    else onChange(undefined);
  };
  return (
    <div className="st-subpanel flex flex-col gap-2 p-2" data-so="transition-time">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs st-muted">Story time when this transition fires</span>
        <Select aria-label="Transition time effect" size="md" value={mode} disabled={!times.length && mode === ""} onChange={(event) => pick(event.target.value)}>
          <option value="">{times.length ? "Leaves the clock alone" : "Needs a story clock"}</option>
          <option value="advance">Advance by</option>
          <option value="to">Move forward to a time of day</option>
        </Select>
      </label>
      {value && "advance" in value ? (
        <div className="flex flex-wrap items-end gap-2 pl-6">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs st-muted">Days</span>
            <TextInput aria-label="Transition time days" size="xs" type="number" min={0} value={value.advance.days ?? 0}
              onChange={(event) => onChange(advanceOf(count(event.target.value), value.advance.parts ?? 0))} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs st-muted">Parts of a day</span>
            <TextInput aria-label="Transition time parts" size="xs" type="number" min={0} value={value.advance.parts ?? 0}
              onChange={(event) => onChange(advanceOf(value.advance.days ?? 0, count(event.target.value)))} />
          </label>
        </div>
      ) : null}
      {value && "to" in value ? (
        <div className="flex flex-wrap items-end gap-2 pl-6">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs st-muted">Time of day</span>
            <Select aria-label="Transition time part" size="sm" value={value.to.part} onChange={(event) => onChange({ to: { ...value.to, part: event.target.value } })}>
              {times.map((time) => <option key={time} value={time}>{time}</option>)}
            </Select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" aria-label="Transition time next day" checked={value.to.next_day === true}
              onChange={(event) => onChange({ to: event.target.checked ? { part: value.to.part, next_day: true } : { part: value.to.part } })} />
            Next day, even when it is that time now
          </label>
        </div>
      ) : null}
    </div>
  );
};

type Progress = NonNullable<TransitionEffects["progress"]>;

export const TransitionProgressEffect: React.FC<{ value: Progress | undefined; anchors: readonly Checkpoint[]; onChange: (next: Progress | undefined) => void }> = ({ value, anchors, onChange }) => (
  <div className="st-subpanel flex flex-col gap-2 p-2">
    <label className="flex items-center gap-2 text-sm font-medium">
      <input type="checkbox" checked={value !== undefined} onChange={(event) => onChange(event.target.checked ? { anchor: anchors[0]?.id ?? "", amount: 1 } : undefined)} />
      Progress effect
    </label>
    {value ? (
      <div className="grid grid-cols-2 gap-3 pl-6">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-xs st-muted">Anchor</span>
          <select className="text_pole st-input" value={value.anchor} onChange={(event) => onChange({ anchor: event.target.value, amount: value.amount })}>
            <option value="" disabled>anchor…</option>
            {anchors.map((anchor) => <option key={anchor.id} value={anchor.id}>{anchor.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-xs st-muted">Amount</span>
          <input type="number" className="text_pole st-input" value={value.amount}
            onChange={(event) => { const parsed = parseFloat(event.target.value); onChange({ anchor: value.anchor, amount: Number.isFinite(parsed) ? parsed : 0 }); }} />
        </label>
      </div>
    ) : null}
  </div>
);
