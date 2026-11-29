export interface SlashVerb {
  verb: string;
  usage: string;
  what: string;
}

export const STORY_VERBS: readonly SlashVerb[] = [
  { verb: "recap", usage: "/story recap", what: "where the story is right now" },
  { verb: "threads", usage: "/story threads", what: "what is still open" },
  { verb: "intro", usage: "/story intro", what: "open the story briefing again" },
  { verb: "who", usage: "/story who", what: "who you play in this story" },
  { verb: "quests", usage: "/story quests", what: "your quests, what you carry and your milestones" },
  { verb: "chapters", usage: "/story chapters", what: "the chapters that have ended" },
  { verb: "chapter", usage: "/story chapter <n>", what: "the summary of one ended chapter" },
  { verb: "chronicle", usage: "/story chronicle export", what: "copy the story so far as Markdown" },
  { verb: "flag", usage: "/story flag [note]", what: "mark this moment for the author to look at" },
  { verb: "skip", usage: "/story skip", what: "skip ahead: the narrator tells the time passing and stops where you are needed" },
  { verb: "guide", usage: "/story guide [page]", what: "open the guide, at a page such as player/memory" },
  { verb: "tour", usage: "/story tour [player|author|setup]", what: "take the tour: playing, writing stories, or setting up each part" },
  { verb: "ask", usage: "/story ask <question>", what: "ask about the plugin or the story; it knows only what you have played" },
  { verb: "help", usage: "/story help", what: "this list" },
];

export const STORY_HELP_STRING = `Story Orchestrator, safe for players: ${STORY_VERBS.map((entry) => `${entry.usage.replace("/story ", "")} (${entry.what})`).join(", ")}`;

export const storyHelpText = (): string => ["Story commands:", ...STORY_VERBS.map((entry) => `• ${entry.usage}: ${entry.what}`)].join("\n");

export const SO_MEM_VERBS: readonly SlashVerb[] = [
  { verb: "list", usage: "/so-mem list", what: "what the story remembers, numbered" },
  { verb: "pin", usage: "/so-mem pin <number> on|off", what: "keep a memory in every prompt, or stop keeping it" },
  { verb: "exclude", usage: "/so-mem exclude <number>", what: "remove a memory the story got wrong" },
  { verb: "backlog", usage: "/so-mem backlog", what: "author tool: read older messages into memory" },
];

export const SO_MEM_HELP_STRING = `Story Orchestrator memory: ${SO_MEM_VERBS.map((entry) => `${entry.usage.replace("/so-mem ", "")} (${entry.what})`).join(", ")}`;

export const soMemHelpText = (): string => ["Memory commands:", ...SO_MEM_VERBS.map((entry) => `• ${entry.usage}: ${entry.what}`)].join("\n");

export const CP_HELP_STRING = "Story Orchestrator author tools (spoils the story; players want /story): "
  + "list, state, activate <id>, set <quality> <value>, converge, chapters, seal, unseal <record>, case [note]; "
  + "debug: extract [response], expand [response]";
