import type { Feature } from "./registry";
import { featureAt } from "./where";

const at = (control: string, label: string) => featureAt("memory", control, `Prompt memory › ${label}`);

export const MEMORY_WAVE_FEATURES: readonly Feature[] = [
  {
    id: "compaction-tokens", name: "Real token counts for chunked dropping", area: "memory", audience: "author",
    oneLine: "Chunked dropping of old messages measures them with the model's own tokenizer.",
    what: "When old messages leave the prompt in chunks near the context limit, each message is measured with the tokenizer SillyTavern uses for the model, "
      + "not a length estimate, so SillyTavern does not trim further messages between two cuts. Counts are cached per message. Only matters while chunked dropping is on.",
    where: at("compactionTokens", "Count real tokens when dropping old messages"),
    settings: ["memory.compactionTokens"], doc: "player/memory.md", status: "shipped", needs: ["story", "group-chat"],
  },
  {
    id: "summary-guard", name: "Recent summary keeps its names", area: "memory", audience: "author",
    oneLine: "A rolling summary that loses a name or collapses is refused and the previous one kept.",
    what: "The recent-messages summary is rewritten every few replies. A rewrite is refused when it drops a person, place or thing the previous summary named and "
      + "no other memory still holds it, or when it shrinks below 60% of the previous summary; the previous summary stays. The summary also records the names it holds, "
      + "so memory selection can find it. No model call.",
    where: at("summaryGuard", "Keep the recent summary from losing names"),
    settings: ["memory.summaryGuard"], doc: "player/memory.md", status: "shipped", needs: ["story", "memory-profile"],
  },
  {
    id: "cited-canon", name: "Story so far from cited memories", area: "memory", audience: "author",
    oneLine: "The story so far is a short list of statements, each naming the memories it rests on.",
    what: "The canon (the story so far) is rewritten as at most 8 statements plus 2 per finished chapter (16 at most), each a key event, where things stand, or a "
      + "lasting fact, and each citing the remembered rows it rests on. A statement citing nothing, or a row it was not given, is dropped. A rewrite starts from the "
      + "previous statements, so a corrected fact stays corrected. A statement is left out of every reader when a row it cites is corrected, conflicted, withheld "
      + "as a kept secret or removed by a swipe, edit or delete; a rollback restores the statements as they were at that point, with no model call. The player's "
      + "Memory tab shows only the key events. Same one model call as before.",
    where: at("citedCanon", "Build the story so far from cited memories"),
    settings: ["memory.citedCanon"], doc: "player/memory.md", status: "shipped", needs: ["story", "memory-profile"],
  },
  {
    id: "removal-evidence", name: "Knowledge retired only on the scene's words", area: "memory", audience: "author",
    oneLine: "A read may end what a character knows or hides only by quoting the scene that shows the change.",
    what: "The knowledge read can retire an existing row (what a character knows, believes, suspects or keeps hidden). With this on, each retire must carry "
      + "words copied from the scene that show the change; a retire without them, or with words the scene does not contain, is ignored and the row kept. "
      + "Removing state now needs stronger evidence than adding it, so one weak read cannot end a kept secret. Adding knowledge is unchanged. No extra model call.",
    where: at("removalEvidence", "Retire what a character knows only on words from the scene"),
    settings: ["memory.removalEvidence"], doc: "player/memory.md", status: "shipped", needs: ["story", "memory-profile"],
  },
  {
    id: "shorter-retry", name: "A cut summary is asked again, shorter", area: "memory", audience: "author",
    oneLine: "A summary cut off at its length limit or longer than allowed is asked for once more with a smaller word target.",
    what: "The recent-messages summary, the story so far and a chapter record each get one more try when the reply was cut off at its token limit or came back "
      + "longer than allowed. The second request names a word target of about two thirds of the cut draft, or of the room the first request had when the "
      + "draft is unreadable. One retry per refused summary, shared with the dropped-names retry: never two. Not measured yet.",
    where: at("shorterRetry", "Ask a cut or overlong summary again, shorter"),
    settings: ["memory.shorterRetry"], doc: "player/memory.md", status: "shipped", needs: ["story", "memory-profile"],
  },
  {
    id: "supersede-verdicts", name: "Settle old and new versions while idle", area: "memory", audience: "author",
    oneLine: "Unclear pairs of an older and a newer memory are settled by one short question while nothing is generating.",
    what: "Consolidation leaves some pairs undecided: maybe the newer memory replaces the older, maybe both are true. These pairs wait, and while no reply is being "
      + "written the memory model gets one batched question for up to 8 of them. The answers apply at the next reply: the older memory is retired, or the pair is "
      + "kept as two memories. A swipe or edit of either side takes the answer back; a locked or established memory goes to the conflict list instead.",
    where: at("supersedeVerdicts", "Settle unclear old-versus-new memories while idle"),
    settings: ["memory.supersedeVerdicts"], doc: "player/memory.md", status: "shipped", needs: ["story", "memory-profile"],
  },
  {
    id: "place-fold", name: "Places and things under the story's names", area: "memory", audience: "author",
    oneLine: "A place, group or thing the story names is recorded under the story's spelling.",
    what: "The state the story read records about places, groups and things is filed under the name the story uses (its place pages and their aliases, place lore, "
      + "scene places, factions), so two spellings of one place are one entry. Only exact matches after case and a leading \"the\" are folded; a name that fits two "
      + "story names, or none, stays as written. No model call.",
    where: at("placeFold", "Match places and things to the story's names"),
    settings: ["memory.placeFold"], doc: "player/memory.md", status: "shipped", needs: ["story", "memory-profile"],
  },
];
