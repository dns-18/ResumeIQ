import { describe, it, expect } from "vitest";
import { scoreBand } from "./score-bands";

describe("scoreBand", () => {
  it("bands a score against fixed thresholds — no cohort involved", () => {
    expect(scoreBand(95)).toEqual({
      label: "Excellent",
      description: "90–100 · Competitive for most ATS screens.",
      nextThreshold: null,
      gapToNext: 0,
    });
    expect(scoreBand(87).label).toBe("Strong");
    expect(scoreBand(87).nextThreshold).toBe(90);
    expect(scoreBand(87).gapToNext).toBe(3);
    expect(scoreBand(61).label).toBe("Developing");
    expect(scoreBand(61).gapToNext).toBe(9);
    expect(scoreBand(5).label).toBe("Needs work");
    expect(scoreBand(5).gapToNext).toBe(45);
    expect(scoreBand(0).gapToNext).toBe(50);
  });

  it("is exact at the boundaries", () => {
    expect(scoreBand(90).label).toBe("Excellent");
    expect(scoreBand(89).label).toBe("Strong");
    expect(scoreBand(70).label).toBe("Strong");
    expect(scoreBand(69).label).toBe("Developing");
    expect(scoreBand(50).label).toBe("Developing");
    expect(scoreBand(49).label).toBe("Needs work");
  });
});
