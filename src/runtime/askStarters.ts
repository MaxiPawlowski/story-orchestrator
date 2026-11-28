import type { NarrativeSectionId } from "./narrative";
import type { PlayedProjection } from "./playerProjection";

export type AskStarterId = "where" | "happened" | "open";

export interface AskStarter {
  id: AskStarterId;
  label: string;
  question: string;
}

export const ASK_STARTER_COPY: Record<AskStarterId, { label: string; question: string }> = {
  where: { label: "Where am I?", question: "Where am I right now, and what am I here for?" },
  happened: { label: "What happened?", question: "What has happened so far?" },
  open: { label: "What is still open?", question: "What is still open for me?" },
};

const HAPPENED: readonly NarrativeSectionId[] = ["recently", "consequences", "chapters"];
const OPEN: readonly NarrativeSectionId[] = ["threads", "quests"];

const hasSection = (projection: PlayedProjection, ids: readonly NarrativeSectionId[]): boolean =>
  projection.sections.some((section) => ids.includes(section.id) && section.lines.length > 0);

export const askStarters = (projection: PlayedProjection | null): AskStarter[] => {
  if (!projection) return [];
  const offered: Record<AskStarterId, boolean> = {
    where: projection.current !== null || projection.visited.length > 0,
    happened: projection.transcript.length > 0 || hasSection(projection, HAPPENED),
    open: hasSection(projection, OPEN),
  };
  return (Object.keys(ASK_STARTER_COPY) as AskStarterId[]).filter((id) => offered[id]).map((id) => ({ id, ...ASK_STARTER_COPY[id] }));
};
