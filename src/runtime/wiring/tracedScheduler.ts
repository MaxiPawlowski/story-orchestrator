import { ExtractionScheduler, type SchedulerJob } from "@extraction/index";
import { traceLog } from "../traceLog";
import { timed } from "../tracedWork";

export class TracedScheduler extends ExtractionScheduler {
  schedule(job: SchedulerJob) {
    const run = job.run;
    if (!run) return super.schedule(job);
    const queuedAt = Date.now();
    const chatId = traceLog.openChat();
    const parent = traceLog.parentNow();
    const stamp = traceLog.turnFor(chatId);
    const traced = () => {
      const startedAt = Date.now();
      return timed(traceLog.begin({
        ...stamp, chatId, kind: "boundary-work", name: `job:${job.reason}`, route: job.priority >= 3 ? "heavy lane" : "read lane", startedAt,
        queueMs: startedAt - queuedAt, ...(parent ? { parent } : {}),
      }), run);
    };
    return super.schedule({ ...job, run: traced });
  }
}
