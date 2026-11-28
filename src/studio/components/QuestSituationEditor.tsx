import React from "react";
import type { Quest } from "@engine/index";
import {
  SITUATION_DISCOVERIES_MAX, SITUATION_STAKEHOLDERS_MAX, SITUATION_STAKES_MAX, SITUATION_WANTS_MAX, type QuestStakeholder,
} from "@engine/pressureSchema";
import { TextArea } from "@components/ui/Field";
import { Button } from "@components/ui/Button";
import { IconButton } from "@components/ui/IconButton";
import { useDraftStore, type StoryDraft } from "../draft";
import { updateQuest } from "../gameMutations";
import { FieldGuide, LabeledSelect, LabeledText, removeAt, replaceAt } from "./StudioFields";

type SituationPatch = Partial<Pick<Quest, "stakes" | "stakeholders" | "discoveries">>;

const whoOptions = (draft: StoryDraft) => [
  ...draft.roster.map((member) => ({ value: member.id, label: member.name ?? member.id })),
  ...(draft.factions ?? []).map((faction) => ({ value: faction.id, label: `${faction.name} (faction)` })),
];

const discoveryOptions = (draft: StoryDraft): Array<{ value: string; label: string }> => (["people", "places"] as const).flatMap((page) =>
  (draft.codex?.[page] ?? []).flatMap((entry) => entry.facts.map((fact) => ({ value: `${page}:${entry.id}.${fact.id}`, label: `${entry.name ?? entry.id}: ${fact.text}` }))));

const StakeholderRow = ({ quest, holder, index, patch }: { quest: Quest; holder: QuestStakeholder; index: number; patch: (value: SituationPatch) => void }) => {
  const draft = useDraftStore((state) => state.draft);
  const list = quest.stakeholders ?? [];
  const name = `${quest.id} stakeholder ${index + 1}`;
  const options = whoOptions(draft);
  const known = options.some((option) => option.value === holder.who);
  return (
    <div data-so="quest-stakeholder" className="flex flex-wrap items-end gap-2">
      <LabeledSelect label={`${name} who`} value={holder.who}
        options={known ? options : [{ value: holder.who, label: holder.who || "(pick someone)" }, ...options]}
        onChange={(who) => patch({ stakeholders: replaceAt(list, index, { ...holder, who }) })} />
      <LabeledText label={`${name} wants`} value={holder.wants} maxLength={SITUATION_WANTS_MAX} placeholder="the debt paid before the river freezes"
        onChange={(wants) => patch({ stakeholders: replaceAt(list, index, { ...holder, wants }) })} />
      <IconButton icon="fa-xmark" label={`Remove ${name}`} onClick={() => patch({ stakeholders: removeAt(list, index) })} />
    </div>
  );
};

const DiscoveryRow = ({ quest, value, index, patch }: { quest: Quest; value: string; index: number; patch: (value: SituationPatch) => void }) => {
  const draft = useDraftStore((state) => state.draft);
  const list = quest.discoveries ?? [];
  const options = discoveryOptions(draft);
  const name = `${quest.id} discovery ${index + 1}`;
  return (
    <div data-so="quest-discovery" className="flex flex-wrap items-end gap-2">
      <LabeledSelect label={name} value={value}
        options={options.some((option) => option.value === value) ? options : [{ value, label: value || "(pick a fact)" }, ...options]}
        onChange={(next) => patch({ discoveries: replaceAt(list, index, next) })} />
      <IconButton icon="fa-xmark" label={`Remove ${name}`} onClick={() => patch({ discoveries: removeAt(list, index) })} />
    </div>
  );
};

const QuestSituationEditor: React.FC<{ quest: Quest }> = ({ quest }) => {
  const mutate = useDraftStore((state) => state.mutate);
  const draft = useDraftStore((state) => state.draft);
  const patch = (value: SituationPatch) => mutate((current) => updateQuest(current, quest.id, Object.fromEntries(Object.entries(value)
    .map(([key, entry]) => [key, Array.isArray(entry) && !entry.length ? undefined : entry]))));
  const stakeholders = quest.stakeholders ?? [];
  const discoveries = quest.discoveries ?? [];
  const facts = discoveryOptions(draft);
  const firstWho = whoOptions(draft)[0]?.value ?? "";
  return (
    <div data-so="quest-situation" data-so-anchor={`quest-${quest.id}-situation`} className="flex flex-col gap-2">
      <div className="text-xs st-muted">Situation<FieldGuide topic="situations" /></div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs st-muted">{`${quest.id} stakes`} ({(quest.stakes ?? "").length}/{SITUATION_STAKES_MAX})</span>
        <TextArea aria-label={`${quest.id} stakes`} rows={2} maxLength={SITUATION_STAKES_MAX} value={quest.stakes ?? ""}
          placeholder="what is lost if nobody acts; told only to the stakeholders"
          onChange={(event) => patch({ stakes: event.target.value.trim() ? event.target.value : undefined })} />
      </label>
      {stakeholders.map((holder, index) => <StakeholderRow key={index} quest={quest} holder={holder} index={index} patch={patch} />)}
      <Button className="self-start" disabled={stakeholders.length >= SITUATION_STAKEHOLDERS_MAX || !firstWho}
        onClick={() => patch({ stakeholders: [...stakeholders, { who: firstWho, wants: "" }] })}>+ Stakeholder</Button>
      {discoveries.map((value, index) => <DiscoveryRow key={index} quest={quest} value={value} index={index} patch={patch} />)}
      <Button className="self-start" disabled={discoveries.length >= SITUATION_DISCOVERIES_MAX || !facts.length}
        title={facts.length ? undefined : "Add codex facts on People or Places first"}
        onClick={() => patch({ discoveries: [...discoveries, facts.find((fact) => !discoveries.includes(fact.value))?.value ?? facts[0].value] })}>+ Discovery</Button>
    </div>
  );
};

export default QuestSituationEditor;
