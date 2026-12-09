// Transparent, deterministic, on-device ATS analysis.
//
// SCORING RUBRIC — every number below comes from the resume's own text; no
// score is invented, and no external service is involved. Each dimension is
// 0–100 and the overall score is a weighted average of the six dimensions:
//   keywords 25% · impact 20% · formatting 20% · clarity 15% ·
//   relevance 10% · leadership 10%
//
//   keywords   — share of the job description's required terms found in the
//                resume. Without a job description, the share of a general
//                core-keyword bank instead. Missing terms are listed.
//   impact     — share of bullet points that prove a result with numbers
//                (%, $, counts) and that start with an action verb.
//   formatting — resume length (400–850 words ≈ 1–2 pages is ideal), bullet
//                use, standard section headings, complete contact details,
//                and employment dates.
//   clarity    — a present, concise (25–150 word) summary/profile plus
//                readable sentence lengths.
//   relevance  — core sections (Experience, Education, Skills) present, a
//                recent year (2024–2026) present, and the target role named.
//   leadership — leadership language (led, managed, mentored, owned, drove…)
//                and team/stakeholder scope.
//
//   atsEstimates — per-engine bars are ESTIMATES, not the vendors' real
//                scores: each engine re-weights the same six dimensions
//                (weights documented below). Workday, Greenhouse, Lever,
//                Taleo and iCIMS do not publish exact scoring formulas, so
//                nobody can reproduce their true scores — these bars show how
//                the same resume would lean under each engine's known
//                emphasis (e.g. Taleo is keyword-rigid, Lever rewards impact
//                and leadership).
//   interviewEstimate — a rough linear mapping of the overall score
//                (overall × 0.85, clamped to 5–92). It is not a prediction
//                from real hiring data.
//
// Empty or near-empty text (< 30 words) cannot be analyzed: analyzeResume
// returns { ok: false, reason } instead of a made-up score.

export type InsightType = "win" | "warn";

export interface AtsInsight {
  type: InsightType;
  text: string;
}

export interface AtsDimensions {
  keywords: number;
  formatting: number;
  impact: number;
  clarity: number;
  leadership: number;
  relevance: number;
}

export interface AtsEngineEstimate {
  engine: string;
  score: number;
}

export interface AtsAnalysis {
  filename: string;
  overall: number;
  dimensions: AtsDimensions;
  insights: AtsInsight[];
  missingKeywords: string[];
  atsEstimates: AtsEngineEstimate[];
  interviewEstimate: number;
  wordCount: number;
  pageEstimate: number;
  sectionsFound: string[];
  /** True when the score used a pasted job description; false = general bank. */
  matchedAgainstJobDescription: boolean;
}

export type AnalysisOutcome =
  | { ok: true; analysis: AtsAnalysis }
  | { ok: false; reason: string };

export interface AnalyzeOptions {
  filename: string;
  jobDescription?: string;
}

/** Words that carry no keyword signal — dropped when mining a job description. */
const STOPWORDS = new Set([
  "with", "that", "this", "from", "have", "will", "your", "their", "they",
  "them", "then", "than", "about", "into", "over", "under", "between",
  "through", "during", "before", "after", "above", "below", "should",
  "would", "could", "there", "here", "what", "when", "where", "which",
  "while", "being", "been", "also", "must", "need", "needs", "looking",
  "join", "team", "work", "working", "role", "candidate", "candidates",
  "experience", "years", "year", "good", "strong", "great", "ability",
  "able", "etc", "per", "via", "our", "you", "are", "the", "and", "for",
]);

/** Curated bank of skills/terms recruiters and ATS parsers commonly scan for. */
const SKILL_BANK = [
  "react", "typescript", "javascript", "python", "sql", "node.js", "aws",
  "docker", "kubernetes", "git", "html", "css", "tailwind css", "redux",
  "next.js", "vite", "api", "rest", "graphql", "postgresql", "mongodb",
  "testing", "ci/cd", "agile", "scrum", "jira", "figma", "java", "go",
  "rust", "machine learning", "data analysis", "data visualization",
  "tableau", "pandas", "statistics", "excel", "cloud", "azure", "gcp",
  "communication", "teamwork", "problem solving", "leadership",
  "project management", "product management", "stakeholder management",
  "stakeholder", "roadmap", "mentoring", "cross-functional", "a/b testing",
  "seo", "accessibility", "performance optimization", "data structures",
  "algorithms", "system design", "microservices", "devops", "linux",
  "tensorflow", "pytorch", "nlp", "etl", "spark", "power bi", "crm",
  "salesforce", "marketing", "content writing", "ui design", "ux design",
];

/** General core terms used when no job description is pasted. */
const CORE_BANK = [
  "react", "typescript", "javascript", "python", "sql", "node.js", "aws",
  "docker", "git", "api", "testing", "agile", "communication", "teamwork",
  "problem solving", "leadership", "data analysis", "project management",
  "html", "css",
];

const ACTION_VERBS = [
  "led", "built", "designed", "improved", "increased", "reduced", "delivered",
  "launched", "managed", "drove", "created", "automated", "optimized", "grew",
  "saved", "shipped", "owned", "mentored", "developed", "implemented",
  "achieved", "boosted", "cut", "raised", "transformed", "spearheaded",
  "coordinated", "streamlined", "established", "accelerated", "presented",
  "ran", "negotiated", "resolved",
];

const LEADERSHIP_TERMS = [
  "led", "managed", "mentored", "owned", "drove", "directed", "supervised",
  "coached", "headed", "spearheaded", "stakeholder", "roadmap", "strategy",
  "cross-functional", "team of", "hired", "onboarded", "prioritized",
  "decision", "vision", "initiative", "delegated", "chaired",
];

const SECTION_HEADINGS: Record<string, string[]> = {
  Summary: ["summary", "profile", "professional summary", "about", "objective"],
  Experience: ["experience", "work experience", "employment", "work history"],
  Education: ["education", "academic", "qualifications"],
  Skills: ["skills", "technical skills", "core skills", "technologies"],
  Projects: ["projects", "personal projects", "key projects"],
  Certifications: ["certifications", "certificates", "licenses"],
};

const ROLE_TITLES = [
  "engineer", "developer", "manager", "analyst", "designer", "product",
  "data scientist", "consultant", "architect", "lead", "intern",
  "specialist", "coordinator", "scientist", "researcher",
];

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(\+?\d[\d\s().-]{7,}\d)/;
const LINKEDIN_RE = /linkedin\.com/i;
const YEAR_RE = /\b(19|20)\d{2}\b/g;
const NUMBER_RE = /\d+(\.\d+)?\s*(%|\$|k|m|\+|x\b)?/i;
const BULLET_RE = /^\s*[•\-*–—·]\s+/;

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, Math.round(n)));

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Word-boundary match so "sql" does not match inside another word. */
function containsTerm(text: string, term: string): boolean {
  return new RegExp(`\\b${escapeRegExp(term)}\\b`, "i").test(text);
}

function wordsOf(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

function linesOf(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/** Extract the required terms from a pasted job description. */
function extractJobKeywords(jd: string): string[] {
  const lower = jd.toLowerCase();
  const fromBank = SKILL_BANK.filter((t) => containsTerm(lower, t));

  const freq = new Map<string, number>();
  lower
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
    .forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1));
  const frequent = [...freq.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([w]) => w)
    .filter((w) => !fromBank.some((b) => b.includes(w)));

  return [...new Set([...fromBank, ...frequent])].slice(0, 20);
}

function detectSections(lines: string[]): string[] {
  const found: string[] = [];
  for (const [section, aliases] of Object.entries(SECTION_HEADINGS)) {
    const hit = lines.some((line) => {
      const clean = line.toLowerCase().replace(/[:\s]+$/, "");
      return aliases.some((a) => clean === a || clean.startsWith(`${a} `));
    });
    if (hit) found.push(section);
  }
  return found;
}

/** Words of the Summary section (or the first 150 words if unheaded). */
function summaryWords(lines: string[], sectionsFound: string[]): number {
  const summaryIdx = lines.findIndex((l) =>
    /^(summary|profile|professional summary|about|objective)\b/i.test(l),
  );
  if (summaryIdx === -1) return 0;
  const nextHeadingIdx = lines.findIndex(
    (l, i) => i > summaryIdx && /^[A-Z][A-Za-z &]{2,30}:?$/.test(l) && sectionsFound.some((s) => l.toLowerCase().includes(s.toLowerCase())),
  );
  const slice = lines.slice(summaryIdx + 1, nextHeadingIdx === -1 ? summaryIdx + 6 : nextHeadingIdx);
  return wordsOf(slice.join(" ")).length;
}

function scoreKeywords(text: string, jobDescription?: string): {
  score: number;
  missing: string[];
  usedJobDescription: boolean;
} {
  let keywords: string[];
  let usedJobDescription = false;
  if (jobDescription && jobDescription.trim().length >= 20) {
    keywords = extractJobKeywords(jobDescription);
    if (keywords.length >= 3) {
      usedJobDescription = true;
    } else {
      keywords = CORE_BANK;
    }
  } else {
    keywords = CORE_BANK;
  }
  const matched = keywords.filter((k) => containsTerm(text, k));
  const missing = keywords.filter((k) => !containsTerm(text, k));
  const score = keywords.length === 0 ? 50 : (matched.length / keywords.length) * 100;
  return { score: clamp(score), missing: missing.slice(0, 8), usedJobDescription };
}

function scoreFormatting(opts: {
  wordCount: number;
  bulletCount: number;
  sectionsFound: string[];
  hasEmail: boolean;
  hasPhone: boolean;
  hasLinkedIn: boolean;
  yearCount: number;
}): number {
  const { wordCount, bulletCount, sectionsFound, hasEmail, hasPhone, hasLinkedIn, yearCount } = opts;
  const length =
    wordCount >= 400 && wordCount <= 850 ? 100
    : (wordCount >= 250 && wordCount < 400) || (wordCount > 850 && wordCount <= 1100) ? 75
    : (wordCount >= 150 && wordCount < 250) || (wordCount > 1100 && wordCount <= 1400) ? 50
    : 20;
  const bullets = bulletCount >= 5 ? 100 : bulletCount >= 3 ? 80 : bulletCount >= 1 ? 55 : 30;
  const headings =
    sectionsFound.length >= 4 ? 100
    : sectionsFound.length === 3 ? 80
    : sectionsFound.length === 2 ? 55
    : 30;
  const contactCount = [hasEmail, hasPhone, hasLinkedIn].filter(Boolean).length;
  const contact = contactCount === 3 ? 100 : contactCount === 2 ? 70 : contactCount === 1 ? 40 : 15;
  const dates = yearCount >= 2 ? 100 : yearCount === 1 ? 70 : 40;
  return clamp((length + bullets + headings + contact + dates) / 5);
}

function scoreImpact(bullets: string[]): { score: number; quantified: number; quantifiedExample: string } {
  if (bullets.length === 0) return { score: 20, quantified: 0, quantifiedExample: "" };
  const quantified = bullets.filter((b) => NUMBER_RE.test(b));
  // Strip the bullet marker first — the verb is the first word of the text.
  const withVerbs = bullets.filter((b) => {
    const text = b.replace(BULLET_RE, "");
    return ACTION_VERBS.some((v) => new RegExp(`^${escapeRegExp(v)}\\b`, "i").test(text));
  });
  const quantifiedRatio = quantified.length / bullets.length;
  const verbRatio = withVerbs.length / bullets.length;
  const example = quantified[0] ?? "";
  return {
    score: clamp(quantifiedRatio * 60 + verbRatio * 40),
    quantified: quantified.length,
    quantifiedExample: example.length > 90 ? `${example.slice(0, 87)}…` : example,
  };
}

function scoreClarity(opts: { summaryPresent: boolean; summaryWords: number; text: string; bulletCount: number }): number {
  const sentences = opts.text.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 0);
  const avgSentenceWords =
    sentences.length === 0 ? 0 : wordsOf(opts.text).length / sentences.length;
  const summary = !opts.summaryPresent ? 0 : opts.summaryWords >= 25 && opts.summaryWords <= 150 ? 70 : 40;
  const sentencesScore = avgSentenceWords > 0 && avgSentenceWords <= 28 ? 15 : 5;
  const bulletsScore = opts.bulletCount > 0 ? 15 : 0;
  return clamp(summary + sentencesScore + bulletsScore);
}

function scoreLeadership(text: string): { score: number; distinct: number; total: number } {
  const lower = text.toLowerCase();
  const found = LEADERSHIP_TERMS.filter((t) => containsTerm(lower, t));
  let total = 0;
  found.forEach((t) => {
    total += lower.split(t).length - 1;
  });
  return { score: clamp(found.length * 15 + total * 3), distinct: found.length, total };
}

function scoreRelevance(opts: {
  sectionsFound: string[];
  text: string;
  jobDescription?: string;
  lines: string[];
}): number {
  const { sectionsFound, text, jobDescription, lines } = opts;
  const hasExp = sectionsFound.includes("Experience") ? 25 : 0;
  const hasEdu = sectionsFound.includes("Education") ? 15 : 0;
  const hasSkills = sectionsFound.includes("Skills") ? 20 : 0;
  const recent = /\b(2024|2025|2026)\b/.test(text) ? 20 : 0;
  let role = 0;
  if (jobDescription && jobDescription.trim().length >= 20) {
    const firstLine = jobDescription.trim().split(/\r?\n/)[0] ?? "";
    const titleWords = firstLine.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !STOPWORDS.has(w));
    if (titleWords.some((w) => containsTerm(text, w))) role = 20;
  } else {
    const head = lines.slice(0, 3).join(" ").toLowerCase();
    if (ROLE_TITLES.some((t) => containsTerm(head, t))) role = 20;
  }
  return clamp(hasExp + hasEdu + hasSkills + recent + role);
}

/** Documented per-engine re-weighting of the same six dimensions. */
const ENGINE_WEIGHTS: Record<string, Partial<Record<keyof AtsDimensions, number>>> = {
  Workday: { keywords: 0.4, formatting: 0.25, relevance: 0.2, clarity: 0.15 },
  Greenhouse: { keywords: 0.3, impact: 0.25, formatting: 0.2, clarity: 0.15, leadership: 0.1 },
  Lever: { impact: 0.35, leadership: 0.25, keywords: 0.2, clarity: 0.2 },
  Taleo: { keywords: 0.45, formatting: 0.3, relevance: 0.15, clarity: 0.1 },
  iCIMS: { keywords: 0.35, relevance: 0.25, impact: 0.2, formatting: 0.2 },
};

export function analyzeResume(text: string, options: AnalyzeOptions): AnalysisOutcome {
  const filename = options.filename;
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  const wordCount = clean ? wordsOf(clean).length : 0;
  if (wordCount < 30) {
    return {
      ok: false,
      reason:
        wordCount === 0
          ? "We could not find any readable text in that file, so there is nothing to score."
          : `Only ${wordCount} words were found — too little to score. Please upload a complete resume.`,
    };
  }

  const lines = linesOf(text);
  const sectionsFound = detectSections(lines);
  const bullets = lines.filter((l) => BULLET_RE.test(l));
  const hasEmail = EMAIL_RE.test(text);
  const hasPhone = PHONE_RE.test(text);
  const hasLinkedIn = LINKEDIN_RE.test(text);
  const yearCount = text.match(YEAR_RE)?.length ?? 0;
  const sumWords = summaryWords(lines, sectionsFound);

  const kw = scoreKeywords(text, options.jobDescription);
  const formatting = scoreFormatting({ wordCount, bulletCount: bullets.length, sectionsFound, hasEmail, hasPhone, hasLinkedIn, yearCount });
  const impact = scoreImpact(bullets);
  const clarity = scoreClarity({ summaryPresent: sectionsFound.includes("Summary"), summaryWords: sumWords, text, bulletCount: bullets.length });
  const leadership = scoreLeadership(text);
  const relevance = scoreRelevance({ sectionsFound, text, jobDescription: options.jobDescription, lines });

  const dimensions: AtsDimensions = {
    keywords: kw.score,
    formatting,
    impact: impact.score,
    clarity,
    leadership: leadership.score,
    relevance,
  };
  const overall = clamp(
    dimensions.keywords * 0.25 +
      dimensions.impact * 0.2 +
      dimensions.formatting * 0.2 +
      dimensions.clarity * 0.15 +
      dimensions.relevance * 0.1 +
      dimensions.leadership * 0.1,
  );

  const atsEstimates: AtsEngineEstimate[] = Object.entries(ENGINE_WEIGHTS).map(([engine, weights]) => {
    const score = (Object.entries(weights) as [keyof AtsDimensions, number][]).reduce(
      (acc, [dim, w]) => acc + dimensions[dim] * w,
      0,
    );
    return { engine, score: clamp(score) };
  });

  const interviewEstimate = clamp(overall * 0.85, 5, 92);
  const pageEstimate = Math.max(0.5, Math.round((wordCount / 450) * 10) / 10);

  const insights: AtsInsight[] = [];
  const contactMissing = [
    !hasEmail ? "email" : null,
    !hasPhone ? "phone number" : null,
    !hasLinkedIn ? "LinkedIn" : null,
  ].filter(Boolean) as string[];
  if (contactMissing.length === 0) {
    insights.push({ type: "win", text: "Contact details complete — email, phone and LinkedIn all found." });
  } else {
    insights.push({ type: "warn", text: `Add ${contactMissing.join(" and ")} so recruiters can reach you.` });
  }
  if (impact.quantified >= 3) {
    insights.push({ type: "win", text: `${impact.quantified} bullets prove impact with numbers — e.g. “${impact.quantifiedExample}”` });
  } else if (impact.quantified === 0) {
    insights.push({ type: "warn", text: "No bullet shows a measurable result — add numbers like %, $ or team size." });
  } else {
    insights.push({ type: "warn", text: `Only ${impact.quantified} bullet${impact.quantified === 1 ? "" : "s"} prove impact with numbers — quantify more results.` });
  }
  if (kw.usedJobDescription) {
    if (kw.missing.length > 0 && kw.score < 80) {
      insights.push({ type: "warn", text: `Missing from the job description: ${kw.missing.slice(0, 5).join(", ")}.` });
    } else {
      insights.push({ type: "win", text: "Strong keyword match with the job description." });
    }
  } else if (kw.missing.length > 0) {
    insights.push({ type: "warn", text: `Consider adding common role keywords: ${kw.missing.slice(0, 5).join(", ")}.` });
  }
  const coreMissing = ["Experience", "Education", "Skills"].filter((s) => !sectionsFound.includes(s));
  if (coreMissing.length > 0) {
    insights.push({ type: "warn", text: `No ${coreMissing.join(" / ")} section found — parsers look for standard headings.` });
  } else {
    insights.push({ type: "win", text: "All core sections found (Experience, Education, Skills)." });
  }
  if (wordCount < 250) {
    insights.push({ type: "warn", text: `Only ${wordCount} words — most competitive resumes run 400–800 words.` });
  } else if (wordCount > 1100) {
    insights.push({ type: "warn", text: `${wordCount} words (about ${pageEstimate} pages) — trim to 1–2 pages for ATS readability.` });
  } else {
    insights.push({ type: "win", text: `Good length — ${wordCount} words, about ${pageEstimate} page${pageEstimate === 1 ? "" : "s"}.` });
  }
  if (!sectionsFound.includes("Summary")) {
    insights.push({ type: "warn", text: "No summary/profile section — add 2–3 lines on who you are and what you target." });
  } else if (sumWords > 150) {
    insights.push({ type: "warn", text: `Summary is ${sumWords} words — keep it under ~120 for the 6-second scan.` });
  }
  if (leadership.distinct >= 4) {
    insights.push({ type: "win", text: `Clear leadership signals — ${leadership.total} mentions across ${leadership.distinct} leadership terms.` });
  }
  if (yearCount === 0) {
    insights.push({ type: "warn", text: "No dates found — add employment dates so parsers can build your timeline." });
  }

  return {
    ok: true,
    analysis: {
      filename,
      overall,
      dimensions,
      insights: insights.slice(0, 6),
      missingKeywords: kw.missing,
      atsEstimates,
      interviewEstimate,
      wordCount,
      pageEstimate,
      sectionsFound,
      matchedAgainstJobDescription: kw.usedJobDescription,
    },
  };
}
