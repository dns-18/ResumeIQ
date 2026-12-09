// Resume DNA traits — a different view of the same real measurements.
//
// Every trait is computed from the resume's own text (see AtsAnalysis.signals
// and the seven category scores). There is no personality model here and no
// external benchmark: a trait is 0 when its underlying evidence is absent,
// and each trait carries a one-line `basis` saying exactly what was measured.
//
// FORMULAS (all 0–100):
//   Analytical    = share of experience bullets that prove a result with a
//                   number (quantified / total experience bullets).
//   Execution     = share of experience bullets starting with an action verb.
//   Leadership    = distinct leadership terms found × 20, capped at 100.
//   Communication = formatting & readability category score (length, bullets,
//                   headings, sentence length).
//   Strategic     = work experience category score (dated roles, quantified
//                   results, recency).
//   Creative      = projects category score (description depth, technologies
//                   named, measurable outcomes).

import type { AtsAnalysis, CategoryKey } from "./ats-analyzer";

export interface DnaTrait {
  key: string;
  label: string;
  value: number;
  /** One line saying exactly what this number measures. */
  basis: string;
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function deriveDnaTraits(analysis: AtsAnalysis): DnaTrait[] {
  const s = analysis.signals;
  const total = s.experienceBullets;
  return [
    {
      key: "strategic",
      label: "Strategic",
      value: analysis.dimensions.experience,
      basis: "Work experience score — dated roles, quantified results, recency.",
    },
    {
      key: "analytical",
      label: "Analytical",
      value: total === 0 ? 0 : clamp((s.quantifiedBullets / total) * 100),
      basis: `${s.quantifiedBullets} of ${total} experience bullets prove a result with a number.`,
    },
    {
      key: "creative",
      label: "Creative",
      value: analysis.dimensions.projects,
      basis: "Projects score — description depth, technologies named, outcomes.",
    },
    {
      key: "execution",
      label: "Execution",
      value: total === 0 ? 0 : clamp((s.actionVerbBullets / total) * 100),
      basis: `${s.actionVerbBullets} of ${total} experience bullets start with an action verb.`,
    },
    {
      key: "communication",
      label: "Communication",
      value: analysis.dimensions.formatting,
      basis: "Formatting & readability score — length, bullets, headings, sentence length.",
    },
    {
      key: "leadership",
      label: "Leadership",
      value: clamp(s.leadershipTerms.length * 20),
      basis:
        s.leadershipTerms.length === 0
          ? "No leadership terms found in the resume."
          : `Leadership terms found: ${s.leadershipTerms.join(", ")}.`,
    },
  ];
}

export interface DnaArchetype {
  name: string;
  match: number;
  traitKey: string;
}

/** Archetypes are just the four named traits, relabeled — the match IS the trait value. */
export function deriveArchetypes(traits: DnaTrait[]): DnaArchetype[] {
  const byKey = new Map(traits.map((t) => [t.key, t.value]));
  return [
    { name: "Strategic Leader", match: byKey.get("strategic") ?? 0, traitKey: "strategic" },
    { name: "Analytical Builder", match: byKey.get("analytical") ?? 0, traitKey: "analytical" },
    { name: "Creative Innovator", match: byKey.get("creative") ?? 0, traitKey: "creative" },
    { name: "Execution Specialist", match: byKey.get("execution") ?? 0, traitKey: "execution" },
  ];
}

const STRONGEST_LINES: Record<string, string> = {
  strategic:
    "Your resume reads as experience-led: dated roles with real scope carry the story.",
  analytical:
    "Your resume reads as evidence-led: quantified results and concrete numbers carry the story.",
  creative:
    "Your resume reads as builder-led: projects with named technologies and outcomes stand out.",
  execution:
    "Your resume reads as action-led: experience bullets start with strong verbs and clear ownership.",
  communication:
    "Your resume reads as clear and well-structured: length, bullets, and headings scan easily.",
  leadership:
    "Your resume reads as leadership-led: it shows people and initiatives you directed.",
};

/** Category each trait draws its improvement advice from. */
const TRAIT_CATEGORY: Record<string, CategoryKey> = {
  strategic: "experience",
  analytical: "experience",
  creative: "projects",
  execution: "experience",
  communication: "formatting",
  leadership: "experience",
};

export interface Perception {
  headline: string;
  body: string;
}

/**
 * One honest paragraph: the strongest trait in plain words, plus the single
 * most relevant improvement taken from the analysis's own recommendations.
 * Nothing here is invented — the improvement line quotes the real analysis.
 */
export function derivePerception(analysis: AtsAnalysis, traits: DnaTrait[]): Perception {
  const sorted = [...traits].sort((a, b) => b.value - a.value);
  const strongest = sorted[0];
  const weakest = sorted[sorted.length - 1];
  const headline = `Strongest signal: ${strongest.label} (${strongest.value}%)`;
  const strongLine = STRONGEST_LINES[strongest.key] ?? "";
  const weakCategory = TRAIT_CATEGORY[weakest.key] ?? "experience";
  const advice =
    analysis.recommendations.find((r) => r.category === weakCategory)?.text ??
    analysis.breakdown.find((b) => b.key === weakCategory)?.deductions[0] ??
    "";
  const body = advice
    ? `${strongLine} Weakest signal is ${weakest.label} (${weakest.value}%) — ${advice}`
    : strongLine;
  return { headline, body };
}
