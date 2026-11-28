import type { GateLeaf, GateNode, PrimitiveValue, QuestFrom } from "@engine/index";

export const SITUATION_HOOKS = ["echo", "faction move", "rumor", "agenda end", "codex disclosure", "promise"] as const;
export type SituationHook = (typeof SITUATION_HOOKS)[number];

export interface SituationSlot {
  id: string;
  role: string;
}

export interface SituationQuality {
  key: string;
  type: "bool" | "enum" | "int";
  values?: string[];
  source?: "code";
  monotonic?: boolean;
  shared?: boolean;
  rubric: string;
}

export interface SituationConsequence {
  id: string;
  label: string;
  when?: GateNode;
}

export interface SituationResolution {
  id: string;
  label: string;
  cost: string;
  hook: SituationHook;
  evidence: string;
  when: GateNode;
  values: Record<string, PrimitiveValue>;
  from?: QuestFrom[];
  consequences: SituationConsequence[];
}

export interface SituationStep {
  text: string;
  done_when: GateNode;
}

export interface SituationRecipe {
  title: string;
  prefix: string;
  questTitle: string;
  when: string;
  slots: readonly SituationSlot[];
  pressure: string;
  qualities: readonly SituationQuality[];
  offered: GateLeaf;
  accepted: GateLeaf;
  steps: readonly SituationStep[];
  resolutions: readonly SituationResolution[];
  precedence?: readonly string[];
  promise?: boolean;
}

const is = (q: string, v: PrimitiveValue = true): GateLeaf => ({ q, op: "==", v });
const flag = (key: string, rubric: string): SituationQuality => ({ key, type: "bool", rubric });
const choice = (key: string, values: string[], rubric: string): SituationQuality => ({ key, type: "enum", values, rubric });
const GIVER: SituationSlot = { id: "giver", role: "who brings the situation to the player" };
const OFFER: readonly SituationSlot[] = [GIVER];

export const SITUATION_RECIPES = {
  "competing-claimants": {
    title: "Competing claimants",
    prefix: "claim",
    questTitle: "Two claims to the orchard",
    when: "two people or groups want the same thing (land, a seat, an inheritance) and the player is asked to settle it",
    slots: [...OFFER, { id: "first", role: "the first claimant" }, { id: "second", role: "the second claimant" }],
    pressure: "The quarrel spills over while it stays open: fences come down, friends take sides.",
    qualities: [
      flag("heard", "Whether the player has heard that two parties claim the orchard."),
      flag("agreed", "Whether the player has agreed to settle who keeps the orchard."),
      choice("ruling", ["first", "second", "shared"], "How the player settled it: first (gave it to the first claimant), second (to the second), shared (split it between them)."),
      flag("declined", "Whether the player has refused to get involved in the orchard dispute."),
      flag("threatened", "Whether the player settled it by threatening one side."),
    ],
    offered: is("heard"),
    accepted: is("agreed"),
    steps: [{ text: "Hear both claims", done_when: is("agreed") }, { text: "Settle who keeps the orchard", done_when: { q: "ruling", op: "in", v: ["first", "second", "shared"] } }],
    resolutions: [
      { id: "first", label: "Gave the orchard to the first claimant", cost: "the second claimant turns against the player", hook: "faction move",
        evidence: "\"The orchard is yours, Ama. Keep it.\"", when: is("ruling", "first"), values: { agreed: true, ruling: "first" },
        consequences: [{ id: "grudge", label: "The other side holds a grudge" }, { id: "fear", label: "People say you settled it with threats", when: is("threatened") }] },
      { id: "second", label: "Gave the orchard to the second claimant", cost: "the first claimant turns against the player", hook: "faction move",
        evidence: "\"The deed says it is yours. The orchard goes to you.\"", when: is("ruling", "second"), values: { agreed: true, ruling: "second" },
        consequences: [{ id: "grudge", label: "The other side holds a grudge" }] },
      { id: "shared", label: "Split the orchard between them", cost: "neither side is satisfied, and both remember", hook: "echo",
        evidence: "\"Each of you takes half, and the well stays common.\"", when: is("ruling", "shared"), values: { agreed: true, ruling: "shared" },
        consequences: [{ id: "uneasy", label: "An uneasy peace over the orchard" }] },
      { id: "declined", label: "Stayed out of the dispute", cost: "the quarrel goes on without the player and someone else decides", hook: "agenda end",
        evidence: "\"Settle it yourselves. It is not my orchard.\"", when: is("declined"), from: ["offered"], values: { declined: true },
        consequences: [{ id: "unsettled", label: "The dispute was left to others" }] },
    ],
  },
  "contested-truth": {
    title: "Investigation with a contested truth",
    prefix: "truth",
    questTitle: "Who opened the sluice gate",
    when: "something happened and people disagree on why; what the player finds out, and what they do with it, matters more than the culprit",
    slots: [...OFFER, { id: "suspect", role: "the person everyone already blames" }, { id: "hidden", role: "the person the truth would hurt" }],
    pressure: "Each day the convenient story hardens, and the blamed person pays for it.",
    qualities: [
      flag("asked", "Whether someone has asked the player to find out who opened the sluice gate."),
      flag("looking", "Whether the player has started looking into who opened the gate."),
      choice("finding", ["proved", "blamed", "buried"],
        "What the player did with what they found: proved (showed what really happened), blamed (named the suspect people already blamed), buried (kept what they found to themselves)."),
      flag("proof", "Whether the player showed proof, not just an accusation."),
    ],
    offered: is("asked"),
    accepted: is("looking"),
    steps: [{ text: "Find out who opened the sluice gate", done_when: { q: "finding", op: "in", v: ["proved", "blamed", "buried"] } }],
    resolutions: [
      { id: "proved", label: "Showed what really happened", cost: "the truth hurts someone with power, who will remember", hook: "codex disclosure",
        evidence: "\"The key was on the bailiff's ring. Here is the ledger that proves it.\"", when: is("finding", "proved"), values: { looking: true, finding: "proved", proof: true },
        consequences: [{ id: "known", label: "Everyone knows who did it now" }, { id: "proof", label: "The proof was shown in public", when: is("proof") }] },
      { id: "blamed", label: "Named the usual suspect", cost: "an innocent person pays, and the real culprit is free", hook: "echo",
        evidence: "\"It was the ferryman, like everyone says.\"", when: is("finding", "blamed"), values: { looking: true, finding: "blamed" },
        consequences: [{ id: "wronged", label: "Someone innocent was blamed" }] },
      { id: "buried", label: "Kept the truth to yourself", cost: "the player carries a secret someone may still find", hook: "rumor",
        evidence: "\"I found nothing worth telling.\" (after reading the ledger)", when: is("finding", "buried"), values: { looking: true, finding: "buried" },
        consequences: [{ id: "secret", label: "You know more than you said" }] },
    ],
  },
  "costly-rescue": {
    title: "Rescue with a cost",
    prefix: "rescue",
    questTitle: "The boy in the quarry",
    when: "someone is held or trapped, and every way of getting them out costs the player something",
    slots: [...OFFER, { id: "captive", role: "the one who needs rescuing" }, { id: "holder", role: "whoever holds them, if anyone" }],
    pressure: "The longer it waits, the worse the captive's state and the higher the price.",
    qualities: [
      flag("learned", "Whether the player has learned that a boy is trapped in the quarry."),
      flag("set_out", "Whether the player has set out to get the boy out of the quarry."),
      choice("outcome", ["freed", "traded", "lost"],
        "How it ended: freed (the player got him out themselves), traded (they paid or bargained for him), lost (they came too late or gave up)."),
      flag("bloodshed", "Whether anyone was hurt during the rescue."),
    ],
    offered: is("learned"),
    accepted: is("set_out"),
    steps: [{ text: "Reach the quarry", done_when: is("set_out") }, { text: "Bring the boy out", done_when: { q: "outcome", op: "in", v: ["freed", "traded"] } }],
    resolutions: [
      { id: "freed", label: "Brought the boy out yourself", cost: "it took force or risk, and someone may have been hurt", hook: "echo",
        evidence: "\"Grab my hand. We are climbing out now.\"", when: is("outcome", "freed"), values: { set_out: true, outcome: "freed", bloodshed: true },
        consequences: [{ id: "home", label: "The boy is home" }, { id: "hurt", label: "Someone was hurt getting him out", when: is("bloodshed") }] },
      { id: "traded", label: "Paid the price for the boy", cost: "the player gave up something valuable or owes a favour", hook: "promise",
        evidence: "\"Take the silver. Let him go.\"", when: is("outcome", "traded"), values: { set_out: true, outcome: "traded" },
        consequences: [{ id: "owed", label: "You owe for the boy's freedom" }] },
      { id: "lost", label: "Came too late", cost: "the boy is lost, and his family remembers who tried", hook: "rumor",
        evidence: "\"There is no one down there any more.\"", when: is("outcome", "lost"), values: { set_out: true, outcome: "lost" },
        consequences: [{ id: "grief", label: "The family mourns" }] },
    ],
  },
  negotiation: {
    title: "Negotiation",
    prefix: "talks",
    questTitle: "Terms at the river crossing",
    when: "two sides need a deal neither will offer first, and the player sits between them",
    slots: [...OFFER, { id: "side_a", role: "one side of the table" }, { id: "side_b", role: "the other side" }],
    pressure: "Without a deal the sides drift toward open conflict; each delay makes the terms harder.",
    qualities: [
      flag("invited", "Whether the player has been asked to broker terms at the river crossing."),
      flag("seated", "Whether the player has sat down with both sides to talk terms."),
      choice("deal", ["agreed", "conceded", "collapsed"],
        "Where the talks ended: agreed (both sides gave something), conceded (one side gave up most of what it wanted), collapsed (the talks broke off)."),
      flag("vouched", "Whether the player put their own name behind the terms."),
    ],
    offered: is("invited"),
    accepted: is("seated"),
    steps: [{ text: "Bring both sides to the table", done_when: is("seated") }, { text: "Reach terms", done_when: { q: "deal", op: "in", v: ["agreed", "conceded"] } }],
    resolutions: [
      { id: "agreed", label: "Both sides agreed to terms", cost: "the player's word now holds the deal together", hook: "promise",
        evidence: "\"Half the tolls each, and the ferry runs for both.\" Both nod.", when: is("deal", "agreed"), values: { seated: true, deal: "agreed", vouched: true },
        consequences: [{ id: "peace", label: "The crossing is open to both" }, { id: "word", label: "Your name stands behind the deal", when: is("vouched") }] },
      { id: "conceded", label: "One side gave way", cost: "the side that gave way resents it and the player", hook: "faction move",
        evidence: "\"Fine. Take the tolls. We will use the ford.\"", when: is("deal", "conceded"), values: { seated: true, deal: "conceded" },
        consequences: [{ id: "resent", label: "One side resents the terms" }] },
      { id: "collapsed", label: "The talks broke down", cost: "both sides blame the broker and prepare for trouble", hook: "agenda end",
        evidence: "\"We are done talking.\" The table is overturned.", when: is("deal", "collapsed"), values: { seated: true, deal: "collapsed" },
        consequences: [{ id: "trouble", label: "Trouble is coming at the crossing" }] },
    ],
  },
  "promise-under-pressure": {
    title: "A promise under pressure",
    prefix: "vow",
    questTitle: "The letter for the harbour",
    when: "the player gave their word, and something now makes keeping it costly",
    slots: [{ id: "giver", role: "the one the player promised" }, { id: "pressure", role: "who or what makes the promise hard to keep" }],
    pressure: "The pressure grows until the player must choose; waiting is itself a choice.",
    promise: true,
    qualities: [
      flag("asked", "Whether someone has asked the player to carry a letter to the harbour."),
      flag("promised", "Whether the player has promised to deliver the letter."),
      choice("choice", ["kept", "broken", "changed"],
        "What the player did with the promise: kept (delivered the letter), broken (gave it up or handed it over), changed (agreed new terms with the one they promised)."),
      flag("told", "Whether the player told the one they promised what happened."),
    ],
    offered: is("asked"),
    accepted: is("promised"),
    steps: [{ text: "Carry the letter to the harbour", done_when: is("choice", "kept") }],
    resolutions: [
      { id: "done", label: "Kept your word", cost: "keeping it cost the player what the pressure wanted", hook: "echo",
        evidence: "\"Here is the letter, seal unbroken, as I promised.\"", when: is("choice", "kept"), values: { promised: true, choice: "kept" },
        consequences: [{ id: "trust", label: "Your word is trusted" }] },
      { id: "failed", label: "Broke your word", cost: "the one the player promised learns it, sooner or later", hook: "rumor",
        evidence: "\"Take the letter. I am not dying for it.\"", when: is("choice", "broken"), values: { promised: true, choice: "broken" },
        consequences: [{ id: "doubt", label: "Your word counts for less now" }, { id: "honest", label: "You told them yourself", when: is("told") }] },
      { id: "changed", label: "Agreed new terms", cost: "the one the player promised accepts, but expects something back", hook: "promise",
        evidence: "\"I cannot reach the harbour. Can I bring it to the bridge instead?\" \"Do that.\"", when: is("choice", "changed"),
        values: { promised: true, choice: "changed" }, consequences: [{ id: "new", label: "The promise was changed" }] },
    ],
  },
  "expiring-opportunity": {
    title: "An expiring opportunity",
    prefix: "chance",
    questTitle: "The caravan leaves at dawn",
    when: "a chance is open only for a while; taking it, refusing it and letting it pass are all real endings",
    slots: [...OFFER, { id: "rival", role: "someone else who wants the same chance" }],
    pressure: "The window closes with time; once it passes the quest lapses on its own, neutrally.",
    qualities: [
      flag("offered", "Whether someone has offered the player a place on the caravan."),
      flag("joined", "Whether the player has taken up the place on the caravan."),
      flag("refused", "Whether the player has turned down the place on the caravan."),
      choice("trip", ["arrived", "turned_back"], "How the journey went once taken: arrived (reached the far city), turned_back (gave up on the road)."),
      { key: "message_count", type: "int", source: "code", monotonic: true, shared: true, rubric: "Rendered message count." },
    ],
    offered: is("offered"),
    accepted: is("joined"),
    steps: [{ text: "Reach the far city with the caravan", done_when: is("trip", "arrived") }],
    resolutions: [
      { id: "arrived", label: "Reached the far city", cost: "the player left everything else behind for the trip", hook: "codex disclosure",
        evidence: "\"There are the city walls.\"", when: is("trip", "arrived"), values: { joined: true, trip: "arrived" },
        consequences: [{ id: "far", label: "You are far from home" }] },
      { id: "turned_back", label: "Turned back on the road", cost: "the place was wasted and the caravan master remembers", hook: "rumor",
        evidence: "\"I am going back. This is far enough.\"", when: is("trip", "turned_back"), values: { joined: true, trip: "turned_back" },
        consequences: [{ id: "wasted", label: "The place on the caravan was wasted" }] },
      { id: "refused", label: "Turned the offer down", cost: "someone else takes the place", hook: "agenda end",
        evidence: "\"Thank you, but I stay.\"", when: is("refused"), from: ["offered"], values: { refused: true },
        consequences: [{ id: "stayed", label: "Someone else took your place" }] },
      { id: "lapsed", label: "The caravan left without you", cost: "nothing is punished; the chance is simply gone", hook: "echo",
        evidence: "(no line: forty messages pass with the offer still open)", when: { q: "message_count", op: ">=", v: 40 }, from: ["offered"], values: { message_count: 40 },
        consequences: [{ id: "gone", label: "The caravan has gone" }] },
    ],
    precedence: ["arrived", "turned_back", "refused", "lapsed"],
  },
} as const satisfies Record<string, SituationRecipe>;
