import { OPENER_LIST_MAX, openerFrame, openerOf, recentOpeners } from "./openers";

describe("v3.0 74 J: recent spoken openers", () => {
  it("takes the first spoken sentence of the first quote, wherever it sits", () => {
    expect(openerOf('"I am ready." *He nocks an arrow.* "I will go first."')).toBe("I am ready.");
    expect(openerOf('Orrin nods once. "I will lead the way." He lifts the lantern.')).toBe("I will lead the way.");
    expect(openerOf("“Still breathing,” she says.")).toBe("Still breathing…");
    expect(openerOf('"Down there? Fine."')).toBe("Down there?");
    expect(openerOf('"One two three four five six seven eight nine ten."')).toBe("One two three four five six seven eight…");
  });

  it("finds no opener in a reply without speech", () => {
    expect(openerOf("*He keeps watch at the rear.*")).toBeNull();
    expect(openerOf('"..." he breathes.')).toBeNull();
    expect(openerOf("")).toBeNull();
  });

  it("frames an opener by its first two words", () => {
    expect(openerFrame("I will lead the way.")).toBe("i will");
    expect(openerFrame("I Will cover you.")).toBe("i will");
    expect(openerFrame("Understood.")).toBe("understood");
    expect(openerFrame("Don’t move.")).toBe("don't move");
  });

  it("lists the newest openers of the last six replies, one per frame, at most four", () => {
    const replies = [
      '"Old line from long ago."',
      '"I am ready." He waits.',
      '"I will cover you."',
      "*He says nothing.*",
      '"Understood."',
      '"I will lead."',
      '"I am ready." He nods.',
    ];
    expect(recentOpeners(replies)).toEqual(["I am ready.", "I will lead.", "Understood."]);
    const many = ["Alpha one.", "Bravo two.", "Charlie three.", "Delta four.", "Echo five.", "Foxtrot six."].map((line) => `"${line}"`);
    expect(recentOpeners(many)).toHaveLength(OPENER_LIST_MAX);
    expect(recentOpeners(many)[0]).toBe("Foxtrot six.");
  });

  it("says nothing with fewer than two spoken replies in the window", () => {
    expect(recentOpeners(['"I am ready."'])).toEqual([]);
    expect(recentOpeners(['"I am ready."', "*He waits.*", "*He waits again.*"])).toEqual([]);
    expect(recentOpeners([])).toEqual([]);
  });
});
