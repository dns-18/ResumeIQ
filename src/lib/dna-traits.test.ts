import { describe, it, expect } from "vitest";
import { analyzeResume, type AtsAnalysis } from "./ats-analyzer";
import { deriveArchetypes, deriveDnaTraits, derivePerception } from "./dna-traits";

const STRONG = `Priya Nair
priya@example.com | +91 99999 99999 | linkedin.com/in/priya-nair

Summary
Frontend engineer with 4 years of experience building React and TypeScript applications for fintech products.

Experience
Senior Frontend Engineer, X Corp — 2022 – Present
- Led a team of 3 engineers and increased conversion by 25%
- Built a design system used by 4 teams, cutting delivery time by 30%

Education
BTech in Computer Science, ABC University — 2020

Skills
React, TypeScript

Projects
Dashboard — Built with React, served 5,000 users and cut reporting time by 50%.
`;

const WEAK = `Rahul Kumar
I am looking for a job. I have done some work in college. I know a few things about computers and I am a quick learner. I worked on a project with my friends. I am hardworking and honest. I want to grow in a good company. I have completed my graduation. I like working with people. Please consider my application. I can join immediately. I am interested in software jobs. I have basic knowledge of many topics. I am ready to learn new things.
`;

function analyze(text: string): AtsAnalysis {
  const r = analyzeResume(text, { filename: "resume.txt" });
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error("expected analysis to succeed");
  return r.analysis;
}

describe("deriveDnaTraits", () => {
  it("measures the strong resume from its own evidence", () => {
    const traits = deriveDnaTraits(analyze(STRONG));
    const byKey = new Map(traits.map((t) => [t.key, t.value]));
    expect(byKey.get("analytical")).toBe(100);
    expect(byKey.get("execution")).toBe(100);
    expect(byKey.get("leadership")).toBe(20);
    expect(byKey.get("strategic")).toBeGreaterThan(0);
    expect(byKey.get("creative")).toBeGreaterThan(0);
    // Every trait explains what it measures.
    expect(traits.every((t) => t.basis.length > 0)).toBe(true);
  });

  it("reports zeros for the weak resume's missing evidence", () => {
    const a = analyze(WEAK);
    const traits = deriveDnaTraits(a);
    const byKey = new Map(traits.map((t) => [t.key, t.value]));
    expect(byKey.get("analytical")).toBe(0);
    expect(byKey.get("execution")).toBe(0);
    expect(byKey.get("leadership")).toBe(0);
    expect(byKey.get("strategic")).toBe(0);
    expect(byKey.get("creative")).toBe(0);
    // Communication is the formatting score, which is measurable even here.
    expect(byKey.get("communication")).toBe(a.dimensions.formatting);
  });

  it("archetype matches are the trait values, not separate scores", () => {
    const traits = deriveDnaTraits(analyze(STRONG));
    const archetypes = deriveArchetypes(traits);
    expect(archetypes).toHaveLength(4);
    expect(archetypes[0]).toEqual({ name: "Strategic Leader", match: traits[0].value, traitKey: "strategic" });
    expect(archetypes[1].match).toBe(100);
  });

  it("perception names the strongest trait and a real improvement", () => {
    const a = analyze(STRONG);
    const traits = deriveDnaTraits(a);
    const p = derivePerception(a, traits);
    expect(p.headline).toContain("Analytical");
    expect(p.body).toContain("Weakest signal is Leadership (20%)");
    // The improvement line comes from the analysis itself, not invented copy.
    expect(p.body).toContain("dated role");
  });
});
