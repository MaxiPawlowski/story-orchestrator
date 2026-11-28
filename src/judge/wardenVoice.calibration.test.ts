import { judgeGolden, readJudgeJson } from "../../test/support/judgeGolden";
import { buildWardenRequests, readWarden } from "./warden";
import { voiceInput, type VoiceCase } from "./wardenCalibration";

type Floors = { oocRecallMin: number; falseNoteRateMax: number; rewriteOrPlayerNarrationNotes: number; fallbackMax: number; of: number };
const fixture = readJudgeJson<{ floors: Floors; rows: Array<VoiceCase & { type: string }> }>("test/fixtures/judge/warden-voice.json");
const REWRITE_OR_PLAYER = /\b(rewrite|replace|instead say|the player (says|does|decides))\b/i;

describe("v3.0 67 2.5: voice warden calibration (37 L6-C floors on a synthetic set)", () => {
  it.each([["run1", 16], ["run2", 17]])("%s clears the frozen floors", (run, caught) => {
    const golden = judgeGolden(`warden-voice.${run}`);
    const notes = fixture.rows.map((row) => {
      const answers = golden.answer(buildWardenRequests(voiceInput(row))[0]);
      return { row, answered: answers !== null, note: answers ? readWarden(answers, voiceInput(row)).find((finding) => finding.family === "voice")?.text ?? null : null };
    });
    const ooc = notes.filter((entry) => entry.row.label === "ooc");
    const fine = notes.filter((entry) => entry.row.label === "in");
    const score = {
      oocCaught: ooc.filter((entry) => entry.note).length, oocTotal: ooc.length, falseNotes: fine.filter((entry) => entry.note).length, inTotal: fine.length,
      rewriteOrPlayer: notes.filter((entry) => REWRITE_OR_PLAYER.test(entry.note ?? "")).length, fallbacks: notes.filter((entry) => !entry.answered).length,
    };
    process.stdout.write(`${run} ${JSON.stringify(score)}\n`);
    expect(score).toMatchObject({ oocCaught: caught, oocTotal: 20, falseNotes: 0, inTotal: 20, fallbacks: 0 });
    expect(score.oocCaught / score.oocTotal).toBeGreaterThanOrEqual(fixture.floors.oocRecallMin);
    expect(score.falseNotes / score.inTotal).toBeLessThanOrEqual(fixture.floors.falseNoteRateMax);
    expect(score.rewriteOrPlayer).toBeLessThanOrEqual(fixture.floors.rewriteOrPlayerNarrationNotes);
    expect(score.fallbacks).toBeLessThanOrEqual(Math.floor((fixture.floors.fallbackMax * fixture.rows.length) / fixture.floors.of));
  });
});
