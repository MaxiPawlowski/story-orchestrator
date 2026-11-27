import { measureProse } from "./measures";
import { DASH_BUDGET, GAZE_BUDGET, repairDashes, repairGaze } from "./proseRepair";

const questions = (text: string) => (text.match(/\?/g) ?? []).length;

describe("dash repair (59 D2)", () => {
  it("keeps one dash use per reply by default", () => {
    expect(DASH_BUDGET).toBe(1);
    const text = "*The road bends east—toward the river. A cart waits by the ford—empty, its wheel cracked.*";
    const out = repairDashes(text);
    expect(out).toEqual({ text: "*The road bends east—toward the river. A cart waits by the ford, empty, its wheel cracked.*", found: 2, repaired: 1 });
  });

  it("turns a pair into commas and counts it as one use", () => {
    const out = repairDashes("The lamp—old, dented—hangs low. The door—oak—creaks.", 1);
    expect(out.text).toBe("The lamp—old, dented—hangs low. The door, oak, creaks.");
    expect(out.repaired).toBe(2);
  });

  it("starts a new sentence where the dash opens a clause", () => {
    expect(repairDashes("She waits at the gate—she knows the bell is late.", 0).text).toBe("She waits at the gate. She knows the bell is late.");
    expect(repairDashes("He means it—the offer is real.", 0).text).toBe("He means it. The offer is real.");
    expect(repairDashes("You came from the hill—is that the way back?", 0).text).toBe("You came from the hill. Is that the way back?");
    expect(repairDashes("It smells of smoke—something that might be pitch.", 0).text).toBe("It smells of smoke, something that might be pitch.");
  });

  it("never touches speech, a dash that cuts a line short, number ranges or a dash after a comma budget edge", () => {
    const speech = "\"I—I can't—\" *He stops at the door.* \"Go—now.\"";
    expect(repairDashes(speech, 0)).toEqual({ text: speech, found: 0, repaired: 0 });
    expect(repairDashes("*He turns away—*", 0).text).toBe("*He turns away—*");
    expect(repairDashes("The war ran 1990–1995 here.", 0).text).toBe("The war ran 1990–1995 here.");
    expect(repairDashes("She nods,— then goes.", 0).text).toBe("She nods, then goes.");
  });

  it("treats a double hyphen like a dash", () => {
    expect(repairDashes("He waits -- then laughs.", 0).text).toBe("He waits, then laughs.");
  });

  it("leaves no dash count above the budget and never removes a question", () => {
    const text = "*The hall is cold—colder than the yard. Lanterns sway—slowly—in the draft. A bell rings—once.* Where now?";
    const out = repairDashes(text);
    expect(measureProse(out.text).counts.dash).toBeLessThanOrEqual(2);
    expect(questions(out.text)).toBe(questions(text));
  });

  it("is idempotent, so a second run on a repaired reply writes nothing", () => {
    const once = repairDashes("A—B. C—D. E—F.");
    expect(repairDashes(once.text)).toEqual({ text: once.text, found: once.found - once.repaired, repaired: 0 });
  });
});

describe("gaze repair (59 D2)", () => {
  it("cuts every look tacked onto a sentence by default", () => {
    expect(GAZE_BUDGET).toBe(0);
    const out = repairGaze("*She sets the cup down, her gaze fixed on the door.*");
    expect(out).toEqual({ text: "*She sets the cup down.*", found: 1, repaired: 1 });
  });

  it("covers the participle forms and keeps what follows the next comma", () => {
    expect(repairGaze("He leans on the rail, his eyes darting to the shore, one hand on the rope.").text).toBe("He leans on the rail, one hand on the rope.");
    expect(repairGaze("She rolls onto her back, staring up at the stars.").text).toBe("She rolls onto her back.");
    expect(repairGaze("He glances up briefly, meeting her gaze before he looks away.").text).toBe("He glances up briefly.");
    expect(repairGaze("The guard waits by the gate, eyes narrowed, searching the road.").text).toBe("The guard waits by the gate, searching the road.");
    expect(repairGaze("She nods slowly, her eyes darting to the door, then to the window.").text).toBe("She nods slowly.");
  });

  it("keeps a look that is the sentence itself, and anything not on the gaze list", () => {
    const main = "*Her gaze shifts to the window. He stares at the map.*";
    expect(repairGaze(main)).toEqual({ text: main, found: 2, repaired: 0 });
    const other = "She laughs, her eyes widening at the joke.";
    expect(repairGaze(other).text).toBe(other);
  });

  it("never touches speech, a question, a phrase ending on a dash or a short clause", () => {
    const speech = "\"Stand still, your eyes fixed on me,\" she says.";
    expect(repairGaze(speech).text).toBe(speech);
    const question = "Will you go now, your gaze fixed on the gate?";
    expect(repairGaze(question).text).toBe(question);
    const dash = "She turns away from them, her gaze fixed ahead—then stops.";
    expect(repairGaze(dash).text).toBe(dash);
    const short = "He nods, his gaze fixed on her.";
    expect(repairGaze(short).text).toBe(short);
  });

  it("spends a budget on looks it cannot cut before cutting tagged ones", () => {
    const text = "Her gaze drops. She steps back from the table, her gaze fixed on the floor.";
    expect(repairGaze(text, 2).text).toBe(text);
    expect(repairGaze(text, 1).text).toBe("Her gaze drops. She steps back from the table.");
  });

  it("lowers the gaze measure by what it cut and is idempotent", () => {
    const text = "*He waits by the fire, his gaze lingering on the coals. She stands at the door, her eyes locked on the dark.*";
    const out = repairGaze(text);
    expect(measureProse(text).counts.gaze - measureProse(out.text).counts.gaze).toBe(out.repaired);
    expect(repairGaze(out.text).repaired).toBe(0);
  });
});
