import React from "react";
import { CHECK_COSTS_MAX, CHECK_COST_TEXT_MAX, CHECK_DICE_MAX, type StoryCheck } from "@engine/index";
import { Button } from "@components/ui/Button";
import { IconButton } from "@components/ui/IconButton";
import { FieldGuide, LabeledSelect, LabeledText, compact, removeAt, replaceAt } from "./StudioFields";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const ADVANTAGE_OPTIONS = [
  { value: "0", label: "None" },
  ...Array.from({ length: CHECK_DICE_MAX }, (_, at) => at + 1).map((count) => ({ value: String(count), label: `+${count}: ${plural(count, "extra die")}, keep the highest` })),
  ...Array.from({ length: CHECK_DICE_MAX }, (_, at) => at + 1).map((count) => ({ value: String(-count), label: `-${count}: ${plural(count, "extra die")}, keep the lowest` })),
];

type Outcome = NonNullable<StoryCheck["outcome"]>;

const CostFields = ({ name, check, outcome, onChange }: { name: string; check: StoryCheck; outcome: Outcome; onChange: (check: StoryCheck) => void }) => {
  const costs = outcome.costs ?? [];
  const setOutcome = (value: Partial<Outcome>) => onChange({ ...check, outcome: compact({ ...outcome, ...value }) });
  const twoDice = (check.roll.dice ?? 1) >= 2;
  return (
    <>
      {costs.map((cost, index) => (
        <div key={index} data-so="check-cost" className="flex items-end gap-2">
          <LabeledText label={`${name} cost ${index + 1}`} value={cost} maxLength={CHECK_COST_TEXT_MAX} placeholder="the rope frays and is lost"
            onChange={(text) => setOutcome({ costs: replaceAt(costs, index, text) })} />
          <IconButton icon="fa-xmark" label={`Remove ${name} cost ${index + 1}`} onClick={() => setOutcome({ costs: removeAt(costs, index) })} />
        </div>
      ))}
      <Button size="sm" className="self-start" disabled={costs.length >= CHECK_COSTS_MAX} onClick={() => setOutcome({ costs: [...costs, ""] })}>+ {name} cost</Button>
      <LabeledText label={`${name} twist cue`} value={outcome.twist_cue ?? ""} maxLength={CHECK_COST_TEXT_MAX} disabled={!twoDice && !outcome.twist_cue}
        placeholder={twoDice ? "an old debt surfaces" : "needs at least two dice"} onChange={(text) => setOutcome({ twist_cue: text.trim() ? text : undefined })} />
    </>
  );
};

const CheckDiceFields: React.FC<{ name: string; check: StoryCheck; onChange: (check: StoryCheck) => void }> = ({ name, check, onChange }) => (
  <div data-so="check-dice-fields" data-check={check.id} className="st-subpanel flex flex-col gap-2 p-2">
    <div className="text-xs st-muted">{name}: dice, costs and push<FieldGuide topic="check-dice" /></div>
    <LabeledSelect label={`${name} advantage`} value={String(check.advantage ?? 0)} options={ADVANTAGE_OPTIONS}
      onChange={(value) => onChange(compact({ ...check, advantage: Number(value) || undefined }))} />
    {check.outcome
      ? <CostFields name={name} check={check} outcome={check.outcome} onChange={onChange} />
      : <span className="text-xs st-muted">Costs and a twist cue ride on the check's outcome bands: add outcome in the JSON above first.</span>}
    <LabeledText label={`${name} push cost`} value={check.push_cost ?? ""} maxLength={CHECK_COST_TEXT_MAX} disabled={check.narrate !== "public" && !check.push_cost}
      placeholder={check.narrate === "public" ? "the guard remembers your face" : "only a public check can be pushed"}
      onChange={(text) => onChange(compact({ ...check, push_cost: text.trim() ? text : undefined }))} />
  </div>
);

export default CheckDiceFields;
