import React from "react";
import type { QualityDisplay, StoryCheck } from "@engine/index";
import HelpTooltip from "@components/studio/HelpTooltip";
import { useDraftStore } from "../draft";
import { setCheckpointChecks, setQualityDisplay, setTransitionCheck } from "../gameMutations";
import { JsonField } from "./GameFields";
import CheckDiceFields from "./CheckDiceFields";

const CHECK_HINT = '[{"id", "quality", "roll": {"sides", "target", "dice"?}, "advantage"?, "modifiers"?: [{"q", "v", "add", "label"?, "hint"?}], "narrate": "public|hidden", '
  + '"outcome"?: {"quality", "bands": "margin", "partial_margin", "costs"?, "twist_cue"?}, "twist"?, "push_cost"?, "when"?, "hint_when"?}]';
const CHECKS_HELP = "A check rolls seeded dice when its checkpoint is reached (or, with when, at the first turn when holds, once per visit), "
  + "or when the rest of its transition's gate holds, and writes its bool quality. On a public check, a modifier's hint (the player's words: \"a rope\") "
  + "lists what could help in What could I do? while the check waits, never the dice; hint_when limits when the list shows.";
const DISPLAY_HELP = "Mark a quality public to show it on the Stat sheet and in story panels. Relationship qualities and checkpoint-gated entries cannot be public.";
const DISPLAY_HINT = '{"public": true, "label", "as": "meter|count|word|item|boxes", "group"?, "min"?, "max"?, "bands"?}';

export const ChecksEditor: React.FC = () => {
  const checkpoints = useDraftStore((state) => state.draft.checkpoints);
  const transitions = useDraftStore((state) => state.draft.transitions);
  const mutate = useDraftStore((state) => state.mutate);
  return (
    <div data-so="checks-editor" className="st-subpanel flex flex-col gap-2 p-3">
      <div className="text-sm font-medium">Checks<HelpTooltip title={CHECKS_HELP} /></div>
      {checkpoints.map((checkpoint) => (
        <div key={checkpoint.id} data-so-anchor={`checks-${checkpoint.id}`} className="flex flex-col gap-2">
          <JsonField label={`Checks at ${checkpoint.name || checkpoint.id}`} hint={CHECK_HINT} value={checkpoint.checks}
            onChange={(checks) => mutate((current) => setCheckpointChecks(current, checkpoint.id, Array.isArray(checks) ? (checks as StoryCheck[]) : []))} />
          {(checkpoint.checks ?? []).map((check, at) => (
            <CheckDiceFields key={`${check.id}-${at}`} name={`Check ${check.id} at ${checkpoint.id}`} check={check}
              onChange={(next) => mutate((current) => setCheckpointChecks(current, checkpoint.id, (checkpoint.checks ?? []).map((entry, slot) => (slot === at ? next : entry))))} />
          ))}
        </div>
      ))}
      {transitions.map((transition, index) => (
        <div key={`${transition.from}-${transition.to}-${index}`} data-so-anchor={`check-transition-${index}`} className="flex flex-col gap-2">
          <JsonField label={`Check on ${transition.from} → ${transition.to}`} value={transition.check}
            onChange={(check) => mutate((current) => setTransitionCheck(current, index, check as StoryCheck | undefined))} />
          {transition.check && <CheckDiceFields name={`Check ${transition.check.id} on ${transition.from} → ${transition.to}`} check={transition.check}
            onChange={(next) => mutate((current) => setTransitionCheck(current, index, next))} />}
        </div>
      ))}
    </div>
  );
};

export const QualityDisplayEditor: React.FC = () => {
  const qualities = useDraftStore((state) => state.draft.qualities);
  const mutate = useDraftStore((state) => state.mutate);
  return (
    <div data-so="quality-display-editor" className="st-subpanel flex flex-col gap-2 p-3">
      <div className="text-sm font-medium">Public qualities</div>
      <p className="so-setting-desc">{DISPLAY_HELP}</p>
      {qualities.map((quality) => (
        <JsonField key={quality.key} label={`Display ${quality.key}`} hint={DISPLAY_HINT} value={quality.display}
          onChange={(display) => mutate((current) => setQualityDisplay(current, quality.key, display as QualityDisplay | undefined))} />
      ))}
    </div>
  );
};
