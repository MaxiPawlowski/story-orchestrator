import React from "react";
import type { GateNode, Quality } from "@engine/index";
import { GUIDE_TOPICS, type GuideTopicId } from "@copilot/guideTopics";
import { authorGuideDoc, guideUrl } from "@features/guideLinks";
import HelpTooltip from "@components/studio/HelpTooltip";
import { Switch } from "@components/ui/Switch";
import { Select, TextInput, type FieldSize } from "@components/ui/Field";
import GateBuilder from "./GateBuilder";

export const FieldGuide: React.FC<{ topic: GuideTopicId }> = ({ topic }) => (
  <span data-so="field-guide" data-topic={topic}>
    <HelpTooltip title={`${GUIDE_TOPICS[topic].title}: ${GUIDE_TOPICS[topic].text}`} href={guideUrl(authorGuideDoc(topic)) ?? undefined} reference="Open in the guide" />
  </span>
);

interface TextProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  size?: FieldSize;
  disabled?: boolean;
}

export const LabeledText: React.FC<TextProps> = ({ label, value, onChange, placeholder, maxLength, size = "full", disabled }) => (
  <label className="flex flex-1 flex-col gap-1 text-sm">
    <span className="text-xs st-muted">{label}</span>
    <TextInput aria-label={label} size={size} value={value} placeholder={placeholder} maxLength={maxLength} disabled={disabled}
      onChange={(event) => onChange(event.target.value)} />
  </label>
);

interface NumberProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

export const LabeledNumber: React.FC<NumberProps> = ({ label, value, min, max, onChange }) => (
  <label className="flex flex-col gap-1 text-sm">
    <span className="text-xs st-muted">{label}</span>
    <TextInput type="number" size="xs" aria-label={label} min={min} max={max} value={value}
      onChange={(event) => {
        const next = Number(event.target.value);
        if (Number.isInteger(next) && next >= min && next <= max) onChange(next);
      }} />
  </label>
);

interface SelectProps {
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
}

export const LabeledSelect: React.FC<SelectProps> = ({ label, value, options, onChange }) => (
  <label className="flex flex-col gap-1 text-sm">
    <span className="text-xs st-muted">{label}</span>
    <Select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </Select>
  </label>
);

interface SwitchGateProps {
  label: string;
  text: string;
  gate: GateNode | undefined;
  qualities: Quality[];
  onChange: (gate: GateNode | undefined) => void;
}

export const SwitchGate: React.FC<SwitchGateProps> = ({ label, text, gate, qualities, onChange }) => (
  <div className="flex flex-col gap-1">
    <div className="flex items-center gap-2 text-sm">
      <Switch label={label} checked={gate !== undefined} onChange={(on) => onChange(on ? { all: [] } : undefined)} />
      <span>{text}</span>
    </div>
    {gate && <GateBuilder gate={gate} qualities={qualities} onChange={onChange} />}
  </div>
);

export const compact = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined && !(Array.isArray(entry) && !entry.length))) as T;

export const replaceAt = <T,>(list: readonly T[], index: number, item: T): T[] => list.map((entry, at) => (at === index ? item : entry));

export const removeAt = <T,>(list: readonly T[], index: number): T[] => list.filter((_, at) => at !== index);
