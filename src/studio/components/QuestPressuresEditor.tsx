import React, { useState } from "react";
import type { Quest, QuestRewardEffects, RewardWrite } from "@engine/index";
import {
  PRESSURE_ID_PATTERN, PRESSURE_LABEL_MAX, PRESSURE_MAX_LIMIT, PRESSURE_PERIOD_MAX, PRESSURE_RULES_MAX, PRESSURE_THRESHOLDS_MAX, PRESSURES_PER_QUEST_MAX,
  isTimeRule, type PressureRule, type PressureThreshold, type QuestPressure,
} from "@engine/pressureSchema";
import { SegmentedControl } from "@components/ui/SegmentedControl";
import { Button } from "@components/ui/Button";
import { IconButton } from "@components/ui/IconButton";
import { StatusText } from "@components/ui/StatusText";
import { useDraftStore } from "../draft";
import { updateQuest } from "../gameMutations";
import GateBuilder from "./GateBuilder";
import { JsonField } from "./GameFields";
import { FieldGuide, LabeledNumber, LabeledText, SwitchGate, compact, removeAt, replaceAt } from "./StudioFields";

type RuleKind = "when" | "parts" | "days";

const ruleKind = (rule: PressureRule): RuleKind => (!isTimeRule(rule) ? "when" : "parts" in rule.every ? "parts" : "days");

const rulePeriod = (rule: PressureRule): number => (isTimeRule(rule) ? ("parts" in rule.every ? rule.every.parts : rule.every.days) : 1);

const ruleOf = (kind: RuleKind, period: number): PressureRule => (kind === "when" ? { when: { all: [] } } : kind === "parts" ? { every: { parts: period } } : { every: { days: period } });

const RULE_KINDS = [{ value: "when", label: "When a gate turns true" }, { value: "parts", label: "Every day parts" }, { value: "days", label: "Every days" }] as const;

interface RuleProps {
  name: string;
  rule: PressureRule;
  onChange: (rule: PressureRule) => void;
  onRemove: () => void;
}

const RuleRow = ({ name, rule, onChange, onRemove }: RuleProps) => {
  const qualities = useDraftStore((state) => state.draft.qualities);
  const kind = ruleKind(rule);
  return (
    <div data-so="pressure-rule" data-kind={kind} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-end gap-2">
        <SegmentedControl<RuleKind> size="sm" label={`${name} kind`} value={kind} options={RULE_KINDS} onChange={(next) => onChange(ruleOf(next, rulePeriod(rule)))} />
        {kind !== "when" && <LabeledNumber label={`${name} period`} value={rulePeriod(rule)} min={1} max={PRESSURE_PERIOD_MAX} onChange={(period) => onChange(ruleOf(kind, period))} />}
        <IconButton icon="fa-xmark" label={`Remove ${name}`} onClick={onRemove} />
      </div>
      {!isTimeRule(rule) && <GateBuilder gate={rule.when} qualities={qualities} onChange={(when) => onChange({ when })} />}
    </div>
  );
};

const ThresholdRow = ({ name, threshold, max, onChange, onRemove }: { name: string; threshold: PressureThreshold; max: number; onChange: (next: PressureThreshold) => void; onRemove: () => void }) => (
  <div data-so="pressure-threshold" className="st-subpanel flex flex-col gap-1 p-2">
    <div className="flex flex-wrap items-end gap-2">
      <LabeledNumber label={`${name} value`} value={threshold.value} min={1} max={max} onChange={(value) => onChange({ ...threshold, value })} />
      <LabeledText label={`${name} label`} value={threshold.label ?? ""} maxLength={PRESSURE_LABEL_MAX} placeholder="the bailiffs arrive (author copy)"
        onChange={(label) => onChange(compact({ ...threshold, label: label.trim() ? label : undefined }))} />
      <IconButton icon="fa-xmark" label={`Remove ${name}`} onClick={onRemove} />
    </div>
    <JsonField label={`${name} sets`} hint='{"key": value | {"add": n}} (code qualities only)' value={threshold.set}
      onChange={(set) => onChange(compact({ ...threshold, set: set as Record<string, RewardWrite> | undefined }))} />
    <JsonField label={`${name} effects`} hint="{world_info?, cast_changes?, npc_replies?: [{trigger: onEnter, ...}]}" value={threshold.effects}
      onChange={(effects) => onChange(compact({ ...threshold, effects: effects as QuestRewardEffects | undefined }))} />
  </div>
);

const RuleList = ({ name, rules, onChange }: { name: string; rules: PressureRule[]; onChange: (rules: PressureRule[]) => void }) => (
  <div className="flex flex-col gap-1">
    {rules.map((rule, index) => (
      <RuleRow key={index} name={`${name} ${index + 1}`} rule={rule} onChange={(next) => onChange(replaceAt(rules, index, next))} onRemove={() => onChange(removeAt(rules, index))} />
    ))}
    <Button size="sm" className="self-start" disabled={rules.length >= PRESSURE_RULES_MAX} onClick={() => onChange([...rules, ruleOf("when", 1)])}>+ {name}</Button>
  </div>
);

const PressureRow = ({ quest, pressure, onChange, onRemove }: { quest: Quest; pressure: QuestPressure; onChange: (next: QuestPressure) => void; onRemove: () => void }) => {
  const qualities = useDraftStore((state) => state.draft.qualities);
  const name = `${quest.id} pressure ${pressure.id}`;
  const patch = (value: Partial<QuestPressure>) => onChange(compact({ ...pressure, ...value }));
  return (
    <div data-so="quest-pressure" data-pressure={pressure.id} data-so-anchor={`quest-${quest.id}-pressure-${pressure.id}`} className="st-subpanel flex flex-col gap-2 p-2">
      <div className="flex flex-wrap items-end gap-2">
        <span className="st-pill px-2 py-0.5 text-[11px]">{pressure.id}</span>
        <LabeledText label={`${name} label`} value={pressure.label ?? ""} maxLength={PRESSURE_LABEL_MAX} placeholder="Creditors' patience"
          onChange={(label) => patch({ label: label.trim() ? label : undefined })} />
        <LabeledNumber label={`${name} max`} value={pressure.max} min={1} max={PRESSURE_MAX_LIMIT}
          onChange={(max) => patch({ max, at: pressure.at.map((threshold) => ({ ...threshold, value: Math.min(threshold.value, max) })) })} />
        <IconButton icon="fa-xmark" label={`Remove ${name}`} onClick={onRemove} />
      </div>
      <span className="text-xs st-muted">Advances (an event or story time, never talk alone)</span>
      <RuleList name={`${name} advance rule`} rules={pressure.advance} onChange={(advance) => patch({ advance })} />
      <span className="text-xs st-muted">Recedes</span>
      <RuleList name={`${name} recede rule`} rules={pressure.recede ?? []} onChange={(recede) => patch({ recede: recede.length ? recede : undefined })} />
      <span className="text-xs st-muted">Thresholds (each latches once, the turn it is reached)</span>
      {pressure.at.map((threshold, index) => (
        <ThresholdRow key={index} name={`${name} threshold ${index + 1}`} threshold={threshold} max={pressure.max}
          onChange={(next) => patch({ at: replaceAt(pressure.at, index, next) })} onRemove={() => patch({ at: removeAt(pressure.at, index) })} />
      ))}
      <Button size="sm" className="self-start" disabled={pressure.at.length >= PRESSURE_THRESHOLDS_MAX}
        onClick={() => patch({ at: [...pressure.at, { value: pressure.max }] })}>+ {name} threshold</Button>
      <SwitchGate label={`${name} shown to the player when`} text="Show as a clock widget only when" gate={pressure.visible_when} qualities={qualities}
        onChange={(visible_when) => patch({ visible_when })} />
    </div>
  );
};

const QuestPressuresEditor: React.FC<{ quest: Quest }> = ({ quest }) => {
  const mutate = useDraftStore((state) => state.mutate);
  const [id, setId] = useState("");
  const pressures = quest.pressures ?? [];
  const set = (next: QuestPressure[]) => mutate((current) => updateQuest(current, quest.id, { pressures: next.length ? next : undefined }));
  const fresh = id.trim();
  const problem = !fresh ? null : !PRESSURE_ID_PATTERN.test(fresh) ? "Use lowercase letters, digits and dashes." : pressures.some((entry) => entry.id === fresh) ? "That id is taken." : null;
  return (
    <div data-so="quest-pressures" className="flex flex-col gap-2">
      <div className="text-xs st-muted">Pressures<FieldGuide topic="quest-pressures" /></div>
      {pressures.map((pressure, index) => (
        <PressureRow key={pressure.id} quest={quest} pressure={pressure} onChange={(next) => set(replaceAt(pressures, index, next))} onRemove={() => set(removeAt(pressures, index))} />
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <LabeledText label={`${quest.id} new pressure id`} value={id} size="sm" placeholder="creditors" onChange={setId} />
        <Button disabled={!fresh || Boolean(problem) || pressures.length >= PRESSURES_PER_QUEST_MAX}
          onClick={() => { set([...pressures, { id: fresh, max: 4, advance: [ruleOf("when", 1)], at: [{ value: 4 }] }]); setId(""); }}>+ Pressure</Button>
      </div>
      {problem && <StatusText tone="warn" as="span" className="text-xs">{problem}</StatusText>}
    </div>
  );
};

export default QuestPressuresEditor;
