import { toSpan, type SpanKind, type TraceSpan } from "./turnTrace";
import { exportTrace, imageReplyTtft } from "./turnTraceView";

const span = (spanId: string, kind: SpanKind, startedAt: number, endedAt: number, extra: Partial<TraceSpan> = {}): TraceSpan =>
  toSpan({ spanId, kind, name: kind, chatId: "c1", turnId: null, startedAt, endedAt, outcome: "ok", ...extra });

describe("v3.0 18 rec 5: image -> next-reply TTFT as a standing trace metric", () => {
  it("pairs each picture with the first reply that starts after it began, and compares with the other replies", () => {
    const spans = [
      span("r0", "reply", 0, 5_000, { firstTokenMs: 6_000 }),
      span("i1", "image", 10_000, 40_000),
      span("r1", "reply", 41_000, 80_000, { firstTokenMs: 31_000 }),
      span("r2", "reply", 90_000, 95_000, { firstTokenMs: 8_000 }),
      span("i2", "image", 100_000, 130_000, { outcome: "error" }),
      span("r3", "reply", 120_000, 170_000, { firstTokenMs: 25_000 }),
      span("i3", "image", 200_000, 201_000, { outcome: "skipped" }),
      span("i4", "image", 300_000, 330_000, { chatId: "c2" }),
    ];
    const metric = imageReplyTtft(spans);
    expect(metric.rows).toEqual([
      { imageSpanId: "i1", replySpanId: "r1", imageOutcome: "ok", afterImageMs: 1_000, ttftMs: 31_000 },
      { imageSpanId: "i2", replySpanId: "r3", imageOutcome: "error", afterImageMs: -10_000, ttftMs: 25_000 },
    ]);
    expect(metric.medianAfterImageMs).toBe(28_000);
    expect(metric.medianOtherMs).toBe(7_000);
  });

  it("a reply long after the picture is not charged to it, and no picture means no rows", () => {
    expect(imageReplyTtft([span("i1", "image", 0, 1_000), span("r1", "reply", 500_000, 501_000, { firstTokenMs: 900 })]).rows).toEqual([]);
    expect(imageReplyTtft([span("r1", "reply", 0, 1_000, { firstTokenMs: 900 })])).toEqual({ rows: [], medianAfterImageMs: null, medianOtherMs: 900 });
  });

  it("rides the trace export", () => {
    const dump = { turns: [], spans: [span("i1", "image", 0, 1_000), span("r1", "reply", 2_000, 3_000, { firstTokenMs: 400 })] };
    expect(exportTrace(dump, "c1").imageReplies.rows).toHaveLength(1);
  });
});
