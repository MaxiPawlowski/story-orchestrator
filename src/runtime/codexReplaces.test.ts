import { StoryEngine, codexFactKey, type NormalizedStory, type PrimitiveValue, type ValidationError } from "@engine/index";
import { parseStory, parseStoryOrThrow } from "@engine/validate";
import { diffStories, pruneEngineState } from "@engine/storyDiff";
import { composeGame } from "./widgets";
import { labRaw } from "../../test/support/codexLab";
import type { GameView } from "./gameTypes";

type Turn = Array<{ q: string; v: PrimitiveValue }>;
type RawEntry = { id: string; facts: Array<Record<string, unknown>> } & Record<string, unknown>;

const CAST = { tom: "Tom", ada: "Ada" };
const JOB = "Runs the night crossing.";
const BOAT = "Keeps a second boat hidden.";
const DEBT = "Owes money to someone upriver.";

const withPeople = (change: (people: RawEntry[]) => RawEntry[]): Record<string, unknown> => {
  const raw = labRaw();
  const codex = raw.codex as { people: RawEntry[]; places: unknown[] };
  return { ...raw, codex: { ...codex, people: change(JSON.parse(JSON.stringify(codex.people)) as RawEntry[]) } };
};

const fact = (people: RawEntry[], entry: string, id: string) => people.find((item) => item.id === entry)!.facts.find((item) => item.id === id)!;

const replacing = (pairs: Array<[string, string]>, entry = "ferryman") => withPeople((people) => {
  pairs.forEach(([id, older]) => { fact(people, entry, id).replaces = older; });
  return people;
});

const errorsOf = (raw: Record<string, unknown>): string[] => {
  const parsed = parseStory(raw);
  return Array.isArray(parsed) ? (parsed as ValidationError[]).map((error) => `${error.path}: ${error.message}`) : [];
};

const engineFor = (story: NormalizedStory) => {
  const engine = new StoryEngine({ now: () => 0 });
  engine.loadStory(story);
  return engine;
};

const play = (engine: StoryEngine, turns: Turn[], from = 0) => turns.forEach((deltas, index) => {
  const message = (from + index + 1) * 2;
  engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: deltas.map((delta) => ({ ...delta, source: "extractor" as const })) });
  engine.commitBoundary({ lastMessageId: message, chatLength: message + 1 });
});

const view = (story: NormalizedStory, engine: StoryEngine): GameView =>
  composeGame({ story, state: engine.serialize(), boundaryLog: engine.stateLog, checks: [], threads: { open: [], resolved: [] }, chat: [], castNames: CAST, enabled: ["tom", "ada"] }).player;

const ferryman = (game: GameView) => game.codex?.people.find((entry) => entry.name === "Tom")?.facts.map((row) => row.text) ?? [];

const on = (key: string): Turn => [{ q: key, v: true }];
const toRiver: Turn[] = [on("met_tom"), []];

describe("v2.8 52 N20: a disclosed fact hides the older fact it replaces, on the page only", () => {
  const story = parseStoryOrThrow(replacing([["boat", "job"]]));

  test("before the newer fact is known the older one shows; after, only the newer one; the older latch stays", () => {
    const engine = engineFor(story);
    play(engine, toRiver);
    expect(ferryman(view(story, engine))).toEqual([JOB]);
    play(engine, [on("searched_dock")], 2);
    expect(ferryman(view(story, engine))).toEqual([BOAT]);
    expect(engine.serialize().blackboard.values[codexFactKey("people", "ferryman", "job")]).toEqual(expect.any(Number));
  });

  test("an unknown successor hides nothing early", () => {
    const engine = engineFor(story);
    play(engine, [...toRiver, on("heard_debt")]);
    expect(ferryman(view(story, engine))).toEqual([JOB, DEBT]);
  });

  test("rollback of the boundary that disclosed the newer fact shows the older one again, equal to a replay", () => {
    const engine = engineFor(story);
    play(engine, toRiver);
    const before = view(story, engine);
    play(engine, [on("searched_dock")], 2);
    expect(engine.rollbackTo(2).ok).toBe(true);
    expect(view(story, engine).codex).toEqual(before.codex);
  });

  test("a chain hides every fact it reaches once its head is known", () => {
    const chain = parseStoryOrThrow(replacing([["boat", "debt"], ["debt", "job"]]));
    const engine = engineFor(chain);
    play(engine, [...toRiver, on("heard_debt")]);
    expect(ferryman(view(chain, engine))).toEqual([DEBT]);
    play(engine, [on("searched_dock")], 3);
    expect(ferryman(view(chain, engine))).toEqual([BOAT]);
  });

  test("without replaces the page is unchanged (no automatic supersede)", () => {
    const plain = parseStoryOrThrow(labRaw());
    const engine = engineFor(plain);
    play(engine, [...toRiver, on("searched_dock")]);
    expect(ferryman(view(plain, engine))).toEqual([JOB, BOAT]);
  });
});

describe("v2.8 52 N20: replaces is checked", () => {
  test("self, unknown target, another entry's fact and cycles are refused", () => {
    expect(errorsOf(replacing([["job", "job"]]))).toEqual(["codex.people.0.facts.0.replaces: a fact cannot replace itself"]);
    expect(errorsOf(replacing([["job", "ghost"]]))).toEqual(["codex.people.0.facts.0.replaces: 'ghost' is not a fact of this entry"]);
    expect(errorsOf(replacing([["job", "ledger"]]))).toEqual(["codex.people.0.facts.0.replaces: 'ledger' is a fact of another entry ('innkeeper'): a fact replaces one of its own entry"]);
    expect(errorsOf(replacing([["job", "boat"], ["boat", "fear"], ["fear", "job"]]))).toHaveLength(3);
    expect(errorsOf(replacing([["job", "boat"], ["boat", "job"]]))[0]).toContain("replaces forms a cycle");
    expect(errorsOf(replacing([["job", "Bad_Id"]]))[0]).toContain("codex.people.0.facts.0.replaces: an id is a lowercase slug");
  });

  test("a valid replaces survives normalisation; an id another entry shares is its own entry's fact", () => {
    expect(parseStoryOrThrow(replacing([["boat", "job"]])).codex?.people?.[0].facts.find((item) => item.id === "boat")?.replaces).toBe("job");
    expect(errorsOf(replacing([["background", "debt"]], "self"))).toEqual([]);
  });

  test("changing replaces is a compatible page-only story edit that keeps what the chat learned", () => {
    const story = parseStoryOrThrow(labRaw());
    const engine = engineFor(story);
    play(engine, [...toRiver, on("searched_dock")]);
    const state = engine.serialize();
    const next = parseStoryOrThrow(replacing([["boat", "job"]]));
    const diff = diffStories(story, next, state);
    expect(diff.classification).toBe("compatible");
    expect(diff.entries.map((entry) => entry.code)).toEqual(["codex-fact-replaces-edited"]);
    expect(pruneEngineState(state, next, diff).blackboard.values).toEqual(state.blackboard.values);
  });
});
