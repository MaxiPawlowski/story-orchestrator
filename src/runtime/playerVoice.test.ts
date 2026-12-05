import { inPlayerVoice } from "./narrative";

describe("playtest 75 E8: player surfaces name the persona where the extractor wrote \"the player\"", () => {
  it("puts the persona's name in place of the player, possessives included", () => {
    expect(inPlayerVoice("The player joined the caravan. Mira trusts the player's map.", "Ana")).toBe("Ana joined the caravan. Mira trusts Ana's map.");
    expect(inPlayerVoice("the Player character is wounded; the player’s horse ran.", "Ana")).toBe("Ana is wounded; Ana’s horse ran.");
  });

  it("leaves other words and the text without a persona name alone", () => {
    expect(inPlayerVoice("The players cheered for the playwright.", "Ana")).toBe("The players cheered for the playwright.");
    expect(inPlayerVoice("The player joined the caravan.", null)).toBe("The player joined the caravan.");
    expect(inPlayerVoice("The player joined the caravan.", "  ")).toBe("The player joined the caravan.");
    expect(inPlayerVoice("The player left.", "$& Co")).toBe("$& Co left.");
  });
});
