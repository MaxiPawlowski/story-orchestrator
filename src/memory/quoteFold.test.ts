import { applyPromiseLines, type PromiseApplyContext, type PromiseWindowMessage } from "./promises/impl";
import { parsePromiseLine } from "./promises/contract";
import { createPromises } from "./promises/state";
import type { ParsedPromiseLine } from "./promises/types";
import { resolveWitnessLines, type WitnessResolveContext } from "./witness/contract";

const CAST = [{ id: "mara", names: ["Mara", "mara"] }];

const msg = (messageId: number, speaker: string, text: string): PromiseWindowMessage => ({ messageId, speaker, text, isUser: speaker === "Rin" });

const ctx = (messages: PromiseWindowMessage[]): PromiseApplyContext => ({
  chatId: "chat-1", storyId: "s", window: { from: messages[0].messageId, to: messages[messages.length - 1].messageId, messages }, cast: CAST, boundary: 3,
});

const line = (raw: string): ParsedPromiseLine => {
  const parsed = parsePromiseLine(raw);
  if (!("line" in parsed)) throw new Error(parsed.reason);
  return parsed.line;
};

const ASK = msg(3, "Mara", "Will you find my brother?");

describe("v3.0 61 E4: promise quotes resolve across curly and straight quotes, spans stay original offsets", () => {
  it.each([
    ["Mara… I promise I’ll bring your brother home by the new moon.", "I promise I'll bring your brother home", "by the new moon", "I promise I’ll bring your brother home"],
    ["Mara... I promise I'll bring your brother home by the new moon.", "I promise I’ll bring your brother home", "by the new moon", "I promise I'll bring your brother home"],
    ["Mara, I promise I’ll be home by the new moon—I swear.", "I promise I'll be home by the new moon-I swear", "the new moon", "I promise I’ll be home by the new moon—I swear"],
    ["Mara, I promise I'll be back by the smith’s fire.", "I promise I'll be back by the smith's fire", "by the smith's fire", "I promise I'll be back by the smith’s fire"],
  ])("%s", (text, quote, deadline, stored) => {
    const result = applyPromiseLines(createPromises(), [line(`[promised] Mara | m=4 | "${quote}" | by "${deadline}"`)], ctx([ASK, msg(4, "Rin", text)]), ["Rin"]);
    expect(result.refused).toEqual([]);
    const row = result.state.rows[0];
    expect(row.quote).toBe(stored);
    expect(text.slice(row.source.span[0], row.source.span[1])).toBe(stored);
    expect(row.deadline).toBeDefined();
    expect(row.deadline && text.slice(row.deadline.source.span[0], row.deadline.source.span[1])).toBe(row.deadline?.text);
  });

  it("an exact match still wins over a folded one earlier in the message", () => {
    const text = "I promise I’ll come. No: I promise I'll come.";
    const result = applyPromiseLines(createPromises(), [line(`[promised] Mara | m=4 | "I promise I'll come"`)], ctx([ASK, msg(4, "Rin", text)]), ["Rin"]);
    expect(result.state.rows[0].source.span[0]).toBe(text.lastIndexOf("I promise"));
  });

  it("control: words that differ beyond quote marks are still refused", () => {
    const result = applyPromiseLines(createPromises(), [line(`[promised] Mara | m=4 | "I promise I will bring your brother home"`)],
      ctx([ASK, msg(4, "Rin", "I promise I’ll bring your brother home.")]), ["Rin"]);
    expect(result.refused).toEqual([expect.objectContaining({ reason: "quote is not word for word in that message" })]);
  });
});

describe("v3.0 61 E4: witness span anchors fold quotes", () => {
  const text = "Ben nods. He leans close to Mara’s ear… and whispers: the key’s under the anvil.";
  const wctx: WitnessResolveContext = {
    from: 5, to: 5, messages: [{ messageId: 5, text }], present: ["mara", "ben"],
    resolveMember: (token) => ({ mara: "mara", ben: "ben" } as Record<string, string>)[token.trim().toLowerCase()] ?? null,
  };

  it("a straight-quoted anchor finds the curly text and spans by original offsets", () => {
    const { claims, rejected } = resolveWitnessLines(["WITNESS m=5 mixed", 'SPAN m=5 from="He leans close to Mara\'s ear... and" heard=mara,ben'], wctx);
    expect(rejected).toEqual([]);
    const at = text.indexOf("He leans");
    expect(claims[0].spans).toEqual([
      { span: [at, text.length], heard: { kind: "members", members: ["mara", "ben"] } },
    ]);
  });

  it("a folded anchor that matches twice is still ambiguous", () => {
    const twice = { ...wctx, messages: [{ messageId: 5, text: "It’s here. It's here." }] };
    expect(resolveWitnessLines(["WITNESS m=5 mixed", 'SPAN m=5 from="It’s here" heard=mara'], twice).rejected).toEqual([]);
    expect(resolveWitnessLines(["WITNESS m=5 mixed", 'SPAN m=5 from="It‘s here" heard=mara'], twice).rejected[0].reason).toBe("span anchor matches more than once");
  });
});
