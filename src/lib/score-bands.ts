// Score bands — the honest replacement for a fabricated percentile rank.
//
// There is no cohort of other candidates in this app, so no page may claim
// "Top 18%" or "better than 82 of 100". A band describes the user's own
// score against fixed, documented thresholds of ResumeIQ's own 0–100 scale.

export interface ScoreBand {
  /** Band name for the given score. */
  label: string;
  /** One line describing the band. */
  description: string;
  /** Next band's threshold, or null when already in the top band. */
  nextThreshold: number | null;
  /** Points to the next band, or 0 when already in the top band. */
  gapToNext: number;
}

export function scoreBand(overall: number): ScoreBand {
  if (overall >= 90) {
    return {
      label: "Excellent",
      description: "90–100 · Competitive for most ATS screens.",
      nextThreshold: null,
      gapToNext: 0,
    };
  }
  if (overall >= 70) {
    return {
      label: "Strong",
      description: "70–89 · Solid — a few gaps keep it from Excellent.",
      nextThreshold: 90,
      gapToNext: 90 - overall,
    };
  }
  if (overall >= 50) {
    return {
      label: "Developing",
      description: "50–69 · Real content, but key sections need work.",
      nextThreshold: 70,
      gapToNext: 70 - overall,
    };
  }
  return {
    label: "Needs work",
    description: "0–49 · Core sections or details are missing.",
    nextThreshold: 50,
    gapToNext: 50 - overall,
  };
}
