import { directorEnabled, narrowByMention, type TalkCandidate, type TalkDecisionSource } from "@talk/index";
import { runDirectorDecision, runJudgeDecision, type Decision, type DirectorAsk, type DirectorHost } from "./talkDirector";

export interface FirstVoiceAsk extends DirectorAsk {
  lastText: string;
  skip: boolean;
  breakerOpen: boolean;
  fallback: (pool: TalkCandidate[], source: TalkDecisionSource) => Decision;
}

const lone = (candidate: TalkCandidate, source: TalkDecisionSource): Decision => ({ kind: "member", rosterId: candidate.rosterId, name: candidate.name, source });

export function judgeOrDirector(host: DirectorHost, judgeAsk: DirectorAsk, directorAsk: DirectorAsk | null): Promise<Decision | null> {
  if (!directorAsk) return runJudgeDecision(host, judgeAsk);
  const cancel = new AbortController();
  return new Promise((resolve) => {
    let left = 2;
    const settle = (decision: Decision | null, judge: boolean) => {
      left -= 1;
      if (decision) {
        if (judge) cancel.abort(new Error("the judge decided first"));
        resolve(decision);
      } else if (left === 0) resolve(null);
    };
    void runJudgeDecision(host, judgeAsk).then((decision) => settle(decision, true), () => settle(null, true));
    void runDirectorDecision(host, directorAsk, cancel.signal).then((decision) => settle(decision, false), () => settle(null, false));
  });
}

export async function decideFirst(host: DirectorHost, ask: FirstVoiceAsk): Promise<Decision> {
  const { control, candidates, skip } = ask;
  const mentioned = narrowByMention(candidates, ask.lastText);
  const pool = mentioned.length > 1 ? mentioned : candidates;
  const directs = directorEnabled(control);
  if (skip && candidates.length === 1 && control.allow_silence !== true) return lone(candidates[0], "rules");
  const parallel = skip && directs && !ask.breakerOpen && mentioned.length !== 1 && pool.length > 1;
  const judged = await judgeOrDirector(host, ask, parallel ? { ...ask, candidates: pool } : null);
  if (judged) return judged;
  if (mentioned.length === 1) return lone(mentioned[0], "mention");
  if (!directs || (skip && pool.length === 1)) return ask.fallback(pool, "rules");
  if (ask.breakerOpen || parallel) return ask.fallback(pool, "fallback");
  return (await runDirectorDecision(host, { ...ask, candidates: pool })) ?? ask.fallback(pool, "fallback");
}

export async function decideChain(host: DirectorHost, ask: DirectorAsk, skip: boolean): Promise<Decision | null> {
  const directs = directorEnabled(ask.control);
  const [only] = ask.candidates;
  if (skip && directs && ask.candidates.length === 1 && !ask.handBack && ask.control.allow_silence !== true) return lone(only, "rules");
  if (skip && directs) return judgeOrDirector(host, ask, ask);
  return (await runJudgeDecision(host, ask)) ?? (directs ? runDirectorDecision(host, ask) : null);
}
