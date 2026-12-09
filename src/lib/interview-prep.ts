// Guided interview preparation — role-based question banks and a
// deterministic answer evaluator. No LLM: questions are curated per role,
// and answers are scored on measurable qualities (length, coverage of the
// question's expected points, structure, and action verbs). The feedback
// quotes what the answer actually contains, never a fabricated assessment.

export type PrepRoleId = "frontend" | "backend" | "fullstack" | "data_analyst" | "general";

export interface PrepQuestion {
  id: string;
  kind: "technical" | "behavioral";
  question: string;
  /** What a strong answer should cover — used to score the user's answer. */
  expectedPoints: string[];
  guide: string;
}

export interface PrepPlanDay {
  day: number;
  title: string;
  focus: string;
  questionIds: string[];
}

export interface AnswerEvaluation {
  score: number; // 0–100
  covered: string[];
  missed: string[];
  feedback: string[];
}

export const PREP_ROLES: { id: PrepRoleId; label: string; blurb: string }[] = [
  { id: "frontend", label: "Frontend Developer", blurb: "React, JavaScript, CSS, and UI trade-offs." },
  { id: "backend", label: "Backend Developer", blurb: "APIs, databases, scaling, and system design." },
  { id: "fullstack", label: "Full-Stack Developer", blurb: "End-to-end product thinking, frontend to database." },
  { id: "data_analyst", label: "Data Analyst", blurb: "SQL, metrics, storytelling with data." },
  { id: "general", label: "General / Any Role", blurb: "Behavioral questions that fit every interview." },
];

const Q = (
  id: string,
  kind: "technical" | "behavioral",
  question: string,
  expectedPoints: string[],
  guide: string,
): PrepQuestion => ({ id, kind, question, expectedPoints, guide });

export const PREP_QUESTIONS: Record<PrepRoleId, PrepQuestion[]> = {
  frontend: [
    Q("fe-1", "technical", "Explain how React rendering works and what causes a re-render.",
      ["state", "props", "virtual dom", "re-render"],
      "Cover the render cycle, what triggers it, and how you avoid wasted renders (memo, keys, state placement)."),
    Q("fe-2", "technical", "How do you handle state in a large React app, and when would you reach for a store like Redux?",
      ["state", "redux", "context", "props"],
      "Contrast local, lifted, context, and store state, and name the scale at which each breaks down."),
    Q("fe-3", "technical", "A page loads slowly. Walk me through how you find and fix the bottleneck.",
      ["performance", "bundle", "lazy", "network"],
      "Name real tools (Lighthouse, DevTools, bundle analysis) and concrete fixes (code-splitting, images, memoization)."),
    Q("fe-4", "behavioral", "Tell me about a UI bug that was hard to reproduce. How did you track it down?",
      ["reproduce", "debug", "root cause", "fix"],
      "Use STAR: the situation, what you tried, the root cause, and what you changed so it stays fixed."),
    Q("fe-5", "behavioral", "Describe a time you disagreed with a designer or PM about a feature.",
      ["disagree", "trade-off", "communicat", "compromise"],
      "Show you can argue for the user and the code, then commit to the decision once made."),
  ],
  backend: [
    Q("be-1", "technical", "Design a rate limiter for an API. What are the trade-offs?",
      ["rate limit", "token bucket", "redis", "trade-off"],
      "Cover the algorithm, where state lives, and what happens at the limit (429, headers, fairness)."),
    Q("be-2", "technical", "How do you design a database schema for a feature with users, orders, and payments?",
      ["schema", "index", "foreign key", "normaliz"],
      "Name the tables, keys, indexes, and how you keep money consistent (transactions, constraints)."),
    Q("be-3", "technical", "An endpoint is slow under load. How do you diagnose it?",
      ["query", "index", "cache", "profil"],
      "Start from measurement (logs, traces, slow-query log) before changing code; name the fix for each cause."),
    Q("be-4", "behavioral", "Tell me about a production incident you handled.",
      ["incident", "root cause", "mitigat", "prevent"],
      "Show calm under pressure: detection, mitigation first, then the real fix and the follow-up."),
    Q("be-5", "behavioral", "How do you decide between building something new and refactoring old code?",
      ["refactor", "trade-off", "risk", "debt"],
      "Weigh user impact, risk, and cost — and name a time you chose each side."),
  ],
  fullstack: [
    Q("fs-1", "technical", "Walk me through how you would build a feature from the database to the UI.",
      ["database", "api", "frontend", "test"],
      "Show the full slice: schema, API contract, UI state, and how you verify each layer."),
    Q("fs-2", "technical", "How do you keep an API and its frontend in sync as both change?",
      ["contract", "version", "type", "breaking"],
      "Talk about contracts, versioning, generated types, and how you ship a breaking change safely."),
    Q("fs-3", "technical", "Where do you put authentication and authorization in a full-stack app, and why?",
      ["auth", "token", "middleware", "role"],
      "Cover where identity is checked (server, never only the client) and how roles are enforced."),
    Q("fs-4", "behavioral", "Tell me about a time you owned a feature end to end.",
      ["owned", "shipped", "trade-off", "result"],
      "Show ownership: decisions you made, stakeholders you aligned, and the measured outcome."),
    Q("fs-5", "behavioral", "How do you handle a deadline you know you will miss?",
      ["deadline", "communicat", "scope", "priorit"],
      "Early, honest communication plus a concrete plan (cut scope, ask for help, re-sequence) beats silence."),
  ],
  data_analyst: [
    Q("da-1", "technical", "Write the SQL you would use to find the top 5 products by revenue last quarter, and explain each part.",
      ["sql", "group by", "sum", "order by"],
      "Name the joins, the aggregation, and how you handle the date window and ties."),
    Q("da-2", "technical", "A dashboard metric suddenly drops 20%. How do you investigate?",
      ["segment", "funnel", "data quality", "root cause"],
      "Segment first (channel, region, device), check data quality, then look for a product or tracking change."),
    Q("da-3", "technical", "How do you explain a complex analysis to a non-technical stakeholder?",
      ["stakeholder", "story", "visual", "recommendation"],
      "Lead with the decision, not the method; one chart, one number, one recommendation."),
    Q("da-4", "behavioral", "Tell me about a time your analysis changed a decision.",
      ["analysis", "decision", "impact", "communicat"],
      "Show the before/after: what the team believed, what the data showed, and what changed."),
    Q("da-5", "behavioral", "How do you handle a request for data that is ambiguous or impossible?",
      ["clarif", "proxy", "trade-off", "assumption"],
      "Clarify the decision behind the request, propose the closest honest proxy, and state the assumptions."),
  ],
  general: [
    Q("g-1", "behavioral", "Tell me about yourself.",
      ["background", "strength", "role", "why"],
      "Two minutes: where you come from, what you are good at, and why this role — in that order."),
    Q("g-2", "behavioral", "What is your greatest weakness, and what are you doing about it?",
      ["weakness", "improv", "example", "progress"],
      "Name a real weakness, show the concrete steps you take, and give evidence it is improving."),
    Q("g-3", "behavioral", "Why do you want this role?",
      ["role", "company", "growth", "fit"],
      "Connect the role's actual work to your skills and direction — generic praise does not count."),
    Q("g-4", "behavioral", "Describe a conflict with a teammate and how you resolved it.",
      ["conflict", "listen", "compromise", "outcome"],
      "Show you listened first, owned your part, and reached a working outcome."),
    Q("g-5", "behavioral", "Where do you see yourself in 2 years?",
      ["growth", "skill", "goal", "contribut"],
      "Name skills you want and contributions you want to make — not titles or salary."),
  ],
};

const ACTION_VERBS = [
  "built", "led", "shipped", "designed", "implemented", "improved", "reduced",
  "increased", "owned", "drove", "created", "fixed", "launched", "measured",
];

/** Score an answer 0–100 on what it actually contains. */
export function evaluateAnswer(question: PrepQuestion, answer: string): AnswerEvaluation {
  const text = answer.trim();
  const lower = text.toLowerCase();
  const words = text.split(/\s+/).filter(Boolean);
  const covered: string[] = [];
  const missed: string[] = [];
  for (const point of question.expectedPoints) {
    const needle = point.toLowerCase();
    // Match the point itself or its stem (e.g. "communicat" matches "communication").
    const hit = lower.includes(needle) || needle.split(/\s+/).some((w) => w.length > 3 && lower.includes(w.slice(0, Math.max(4, w.length - 2))));
    (hit ? covered : missed).push(point);
  }
  let score = 0;
  if (words.length >= 30) score += 25;
  else if (words.length >= 15) score += 15;
  else if (words.length >= 5) score += 5;
  score += Math.round((covered.length / Math.max(1, question.expectedPoints.length)) * 45);
  if (ACTION_VERBS.some((v) => lower.includes(v))) score += 15;
  if (/\d/.test(text)) score += 15;
  score = Math.min(100, score);

  const feedback: string[] = [];
  if (words.length < 15) feedback.push("Too short — a strong answer needs 2–4 sentences with a concrete example.");
  if (missed.length > 0) feedback.push(`Not covered yet: ${missed.join(", ")}. ${question.guide}`);
  if (!ACTION_VERBS.some((v) => lower.includes(v))) feedback.push("Use action verbs (built, led, shipped) and name what YOU did.");
  if (!/\d/.test(text)) feedback.push("Add a number if you have one — users, time, %, or scope make an answer credible.");
  if (feedback.length === 0) feedback.push("Strong answer — it covers the key points with a concrete example.");
  return { score, covered, missed, feedback };
}

/** A 5-day prep plan for a role: one focus per day, 2 questions each. */
export function buildPrepPlan(role: PrepRoleId): PrepPlanDay[] {
  const questions = PREP_QUESTIONS[role];
  const days: PrepPlanDay[] = [
    { day: 1, title: "Foundations", focus: "Core concepts and how you explain them simply.", questionIds: [questions[0].id] },
    { day: 2, title: "Deep dive", focus: "Trade-offs, edge cases, and real decisions.", questionIds: [questions[1].id] },
    { day: 3, title: "Debugging & judgment", focus: "How you find problems and choose fixes.", questionIds: [questions[2].id] },
    { day: 4, title: "Behavioral stories", focus: "STAR stories from your own experience.", questionIds: [questions[3].id] },
    { day: 5, title: "Mock round", focus: "Answer under time pressure, then review.", questionIds: [questions[4].id, questions[0].id] },
  ];
  return days;
}

/** Progress is kept per account in localStorage (no new table needed). */
export function progressKey(userId: string, role: PrepRoleId): string {
  return `resumeiq:prep-progress:${userId}:${role}`;
}

export function loadProgress(userId: string, role: PrepRoleId): Record<string, number> {
  try {
    const raw = localStorage.getItem(progressKey(userId, role));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveProgress(userId: string, role: PrepRoleId, progress: Record<string, number>): void {
  try {
    localStorage.setItem(progressKey(userId, role), JSON.stringify(progress));
  } catch {
    // Storage full or unavailable — progress just won't persist.
  }
}
