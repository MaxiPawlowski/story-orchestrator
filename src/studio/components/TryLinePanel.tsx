import React, { useId, useMemo, useState } from "react";
import { isValidationErrorList, parseStory } from "@engine/index";
import { Section } from "@components/ui/Section";
import { TextInput } from "@components/ui/Field";
import { StatusText } from "@components/ui/StatusText";
import { useDraftStore } from "../draft";
import { tryLine } from "../tryLine";

export const TRY_LINE_COPY = {
  title: "Try a line",
  description: "Type one line the player might write. See which character topics it raises and which commitment evidence it passes, "
    + "as the story would read it. Nothing is sent.",
  field: "A player line",
  placeholder: "I'll take the job.",
  invalid: "Fix the schema errors first: the tester reads the story as it would play.",
  ooc: "Out of character: the story reads nothing from this line.",
  topics: "Character topics",
  noTopics: "No character topic is raised.",
  evidence: "Commitment evidence",
  noEvidence: "No quality has commitment evidence.",
  passes: "passes",
  held: (reason: string | null) => `held${reason ? `: ${reason}` : ""}`,
  firstCue: (cue: string) => `first offer: "${cue}"`,
};

const TryLinePanel: React.FC = () => {
  const draft = useDraftStore((state) => state.draft);
  const [line, setLine] = useState("");
  const fieldId = useId();
  const story = useMemo(() => {
    const parsed = parseStory(draft);
    return isValidationErrorList(parsed) ? null : parsed;
  }, [draft]);
  const result = useMemo(() => (story ? tryLine(story, line) : null), [story, line]);
  const typed = line.trim().length > 0;
  return (
    <Section id="so-studio-try-line" data-so="try-line" title={TRY_LINE_COPY.title} description={TRY_LINE_COPY.description} level={3}>
      <div className="flex flex-col gap-2 text-sm">
        <label htmlFor={fieldId} className="text-xs st-muted">{TRY_LINE_COPY.field}</label>
        <TextInput id={fieldId} data-so="try-line-input" value={line} placeholder={TRY_LINE_COPY.placeholder} onChange={(event) => setLine(event.target.value)} />
        {!story && <StatusText tone="warn" data-so="try-line-invalid">{TRY_LINE_COPY.invalid}</StatusText>}
        {story && typed && result && <div data-so="try-line-result" role="status" aria-live="polite" className="flex flex-col gap-2">
          {result.outOfCharacter ? <StatusText tone="info" data-so="try-line-ooc">{TRY_LINE_COPY.ooc}</StatusText> : <>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold st-muted">{TRY_LINE_COPY.topics}</span>
              {result.topics.length ? <ul className="flex flex-col gap-1">
                {result.topics.map((topic) => <li key={`${topic.member}:${topic.topic}`} data-so="try-line-topic" data-member={topic.member} data-topic={topic.topic}>
                  <StatusText as="span" tone="ok">{topic.memberName} · {topic.topic} ({topic.keys.join(", ")}){topic.firstCue ? `, ${TRY_LINE_COPY.firstCue(topic.firstCue)}` : ""}</StatusText>
                </li>)}
              </ul> : <span data-so="try-line-no-topics" className="text-xs st-muted">{TRY_LINE_COPY.noTopics}</span>}
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold st-muted">{TRY_LINE_COPY.evidence}</span>
              {result.evidence.length ? <ul className="flex flex-col gap-1">
                {result.evidence.map((row) => <li key={`${row.key}=${row.value}`} data-so="try-line-evidence" data-key={row.key} data-value={row.value} data-passes={row.passes}>
                  <StatusText as="span" tone={row.passes ? "ok" : "warn"}>{row.key} = {row.value}: {row.passes ? TRY_LINE_COPY.passes : TRY_LINE_COPY.held(row.reason)}</StatusText>
                </li>)}
              </ul> : <span data-so="try-line-no-evidence" className="text-xs st-muted">{TRY_LINE_COPY.noEvidence}</span>}
            </div>
          </>}
        </div>}
      </div>
    </Section>
  );
};

export default TryLinePanel;
