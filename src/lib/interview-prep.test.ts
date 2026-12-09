import { describe, it, expect } from "vitest";
import { buildPrepPlan, evaluateAnswer, PREP_QUESTIONS } from "./interview-prep";

describe("evaluateAnswer", () => {
  it("scores a strong answer high and names what it covered", () => {
    const q = PREP_QUESTIONS.frontend[0];
    const a = evaluateAnswer(
      q,
      "When state or props change, React re-renders the component and reconciles the virtual DOM against the real DOM. I avoid wasted re-renders by memoizing expensive components, keeping state close to where it is used, and using stable keys. In one app this cut re-renders by 40% on a list of 500 rows.",
    );
    expect(a.score).toBeGreaterThan(70);
    expect(a.covered.length).toBeGreaterThan(0);
  });

  it("scores a one-liner low and says what is missing", () => {
    const q = PREP_QUESTIONS.frontend[0];
    const a = evaluateAnswer(q, "React re-renders sometimes.");
    expect(a.score).toBeLessThan(40);
    expect(a.missed.length).toBeGreaterThan(0);
    expect(a.feedback.join(" ")).toContain("short");
  });

  it("never fabricates a score for an empty answer", () => {
    const q = PREP_QUESTIONS.general[0];
    const a = evaluateAnswer(q, "");
    expect(a.score).toBe(0);
  });
});

describe("buildPrepPlan", () => {
  it("builds a 5-day plan from the role's own questions", () => {
    const plan = buildPrepPlan("backend");
    expect(plan).toHaveLength(5);
    expect(plan[0].day).toBe(1);
    const allIds = plan.flatMap((d) => d.questionIds);
    expect(allIds.every((id) => PREP_QUESTIONS.backend.some((q) => q.id === id))).toBe(true);
  });
});
