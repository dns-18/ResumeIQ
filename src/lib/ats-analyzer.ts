// Transparent, deterministic, on-device ATS analysis.
//
// SCORING RUBRIC — every number below comes from the resume's own text; no
// score is invented, and no external service is involved.
//
// SEVEN CATEGORIES, weights set by ResumeIQ (these are ResumeIQ's own
// configurable evaluation weights, NOT official weights of any ATS vendor):
//   keywords   25% — keyword & skills relevance (job description or role)
//   experience 20% — work experience relevance (responsibilities, dates)
//   education  10% — education & qualifications
//   projects   15% — projects & achievements (descriptions, tech, outcomes)
//   formatting 15% — formatting & readability (length, bullets, headings)
//   sections   10% — section completeness (standard sections actually found)
//   contact     5% — contact information & basic structure
//   TOTAL     100% — the weights are asserted to sum to 100 (see
//   CATEGORY_WEIGHTS_SUM and the test suite).
//
// FORMULA (exactly as specified):
//   Final ATS Compatibility Score = Sum over categories of
//     (Category Score [0–100] × Category Weight)
//   Each category score is normalized to 0–100 first. In points terms each
//   category contributes at most its weight (e.g. keywords at 90/100 awards
//   22.5 of 25 points) and the final score is the sum of the awarded points,
//   rounded to the nearest whole number.
//
//   atsEstimates — per-engine bars are ESTIMATES, not the vendors' real
//                scores: each engine re-weights the same seven dimensions
//                (weights documented below). Workday, Greenhouse, Lever,
//                Taleo and iCIMS do not publish exact scoring formulas, so
//                nobody can reproduce their true scores — these bars show
//                how the same resume would lean under each engine's known
//                emphasis (e.g. Taleo is keyword-rigid, Lever rewards
//                experience and projects).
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

export type CategoryKey =
  | "keywords"
  | "experience"
  | "education"
  | "projects"
  | "formatting"
  | "sections"
  | "contact";

export const CATEGORY_WEIGHTS: Record<CategoryKey, number> = {
  keywords: 25,
  experience: 20,
  education: 10,
  projects: 15,
  formatting: 15,
  sections: 10,
  contact: 5,
};

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  keywords: "Keyword & skills relevance",
  experience: "Work experience relevance",
  education: "Education & qualifications",
  projects: "Projects & achievements",
  formatting: "Formatting & readability",
  sections: "Section completeness",
  contact: "Contact info & structure",
};

/** The seven weights must total exactly 100 — enforced in tests and checked on every analysis. */
export const CATEGORY_WEIGHTS_SUM = (Object.values(CATEGORY_WEIGHTS) as number[]).reduce(
  (a, b) => a + b,
  0,
);

export type AtsDimensions = Record<CategoryKey, number>;

export interface CategoryBreakdown {
  key: CategoryKey;
  label: string;
  /** Weight in percent (e.g. 25). */
  weight: number;
  /** Maximum points this category can contribute to the final score (= weight). */
  maxPoints: number;
  /** Points awarded, rounded to 1 decimal (score / 100 × weight). */
  points: number;
  /** Normalized category score, 0–100. */
  score: number;
  /** What this category evaluates. */
  criteria: string;
  /** Why points were lost, naming the actual gap found in the resume. */
  deductions: string[];
  /** Specific, content-referenced improvement suggestions. */
  suggestions: string[];
}

export interface AtsRecommendation {
  category: CategoryKey;
  text: string;
  /** The actual content the recommendation is based on. */
  evidence: string;
}

export interface AtsEngineEstimate {
  engine: string;
  score: number;
}

export interface AtsAnalysis {
  filename: string;
  overall: number;
  dimensions: AtsDimensions;
  /** Per-category breakdown: max points, points awarded, criteria, deductions, suggestions. */
  breakdown: CategoryBreakdown[];
  insights: AtsInsight[];
  /** Actionable recommendations, each tied to actual content in the resume. */
  recommendations: AtsRecommendation[];
  matchedKeywords: string[];
  missingKeywords: string[];
  missingRequiredKeywords: string[];
  missingPreferredKeywords: string[];
  matchedSkills: string[];
  missingSkills: string[];
  atsEstimates: AtsEngineEstimate[];
  interviewEstimate: number;
  wordCount: number;
  pageEstimate: number;
  sectionsFound: string[];
  /** Raw, counted signals from the resume's own text. Every derived view
   *  (Recruiter Sim attention, Resume DNA traits, Benchmark metrics) is
   *  computed from these — never from invented constants. */
  signals: ResumeSignals;
  /** The role the resume was scored against, if one was selected. */
  targetRole: string | null;
  /** True when a job description was pasted and mined for terms. */
  matchedAgainstJobDescription: boolean;
  /** True only when a job description was provided — otherwise this is a general assessment. */
  isJobSpecific: boolean;
}

/** Raw counts measured from the resume text. All are 0 when the underlying
 *  evidence is absent — a missing signal is never filled in with a guess. */
export interface ResumeSignals {
  /** Bullet lines inside the Experience section. */
  experienceBullets: number;
  /** Of those, how many prove a result with a number. */
  quantifiedBullets: number;
  /** Of those, how many start with an action verb. */
  actionVerbBullets: number;
  /** Distinct leadership terms found anywhere in the text. */
  leadershipTerms: string[];
  /** Dated-role span: latest year minus earliest year found in the
   *  Experience section. 0 when fewer than two distinct years are dated. */
  experienceSpanYears: number;
  /** Words in the Summary section, 0 when there is no Summary. */
  summaryWords: number;
}

export type AnalysisOutcome =
  | { ok: true; analysis: AtsAnalysis }
  | { ok: false; reason: string };

export interface AnalyzeOptions {
  filename: string;
  jobDescription?: string;
  targetRole?: string;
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
  "rust", "c++", "machine learning", "data analysis", "data visualization",
  "tableau", "pandas", "statistics", "excel", "cloud", "azure", "gcp",
  "communication", "teamwork", "problem solving", "leadership",
  "project management", "product management", "stakeholder management",
  "stakeholder", "roadmap", "mentoring", "cross-functional", "a/b testing",
  "seo", "accessibility", "performance optimization", "data structures",
  "algorithms", "system design", "microservices", "devops", "linux",
  "tensorflow", "pytorch", "nlp", "etl", "spark", "power bi", "crm",
  "salesforce", "marketing", "content writing", "ui design", "ux design",
  "selenium", "cypress", "automation", "terraform", "monitoring",
  "user research", "wireframing", "prototyping", "design systems",
  "usability testing", "regression testing", "test cases", "bug tracking",
  "api testing", "performance testing", "prioritization",
];

/** General core terms used when no job description or role is given. */
const CORE_BANK = [
  "react", "typescript", "javascript", "python", "sql", "node.js", "aws",
  "docker", "git", "api", "testing", "agile", "communication", "teamwork",
  "problem solving", "leadership", "data analysis", "project management",
  "html", "css", "c++",
];

export interface TargetRole {
  id: string;
  label: string;
  keywords: string[];
}

/** Per-role keyword banks, used when a role is selected without a pasted JD. */
export const TARGET_ROLES: TargetRole[] = [
  {
    id: "frontend",
    label: "Frontend Developer",
    keywords: ["react", "typescript", "javascript", "html", "css", "tailwind css", "redux", "next.js", "vite", "accessibility", "responsive design", "api", "testing", "git", "figma", "performance optimization"],
  },
  {
    id: "backend",
    label: "Backend Developer",
    keywords: ["node.js", "python", "java", "sql", "postgresql", "mongodb", "rest", "graphql", "microservices", "docker", "kubernetes", "aws", "system design", "api", "testing", "ci/cd"],
  },
  {
    id: "fullstack",
    label: "Full-Stack Developer",
    keywords: ["react", "node.js", "typescript", "javascript", "sql", "postgresql", "mongodb", "rest", "aws", "docker", "git", "testing", "api"],
  },
  {
    id: "data-analyst",
    label: "Data Analyst",
    keywords: ["python", "sql", "excel", "tableau", "power bi", "pandas", "statistics", "data visualization", "data analysis", "etl", "machine learning", "communication"],
  },
  {
    id: "product-manager",
    label: "Product Manager",
    keywords: ["product management", "roadmap", "stakeholder management", "agile", "scrum", "jira", "a/b testing", "data analysis", "communication", "leadership", "prioritization", "user research"],
  },
  {
    id: "devops",
    label: "DevOps Engineer",
    keywords: ["docker", "kubernetes", "aws", "ci/cd", "linux", "terraform", "monitoring", "cloud", "python", "git", "security", "automation"],
  },
  {
    id: "qa",
    label: "QA Engineer",
    keywords: ["testing", "automation", "selenium", "cypress", "test cases", "bug tracking", "api testing", "jira", "agile", "regression testing", "performance testing"],
  },
  {
    id: "ui-ux",
    label: "UI/UX Designer",
    keywords: ["figma", "ui design", "ux design", "user research", "wireframing", "prototyping", "design systems", "accessibility", "usability testing", "html", "css"],
  },
];

export function roleById(id?: string): TargetRole | null {
  if (!id) return null;
  return TARGET_ROLES.find((r) => r.id === id) ?? null;
}

const ACTION_VERBS = [
  "led", "built", "designed", "improved", "increased", "reduced", "delivered",
  "launched", "managed", "drove", "created", "automated", "optimized", "grew",
  "saved", "shipped", "owned", "mentored", "developed", "implemented",
  "achieved", "boosted", "cut", "raised", "transformed", "spearheaded",
  "coordinated", "streamlined", "established", "accelerated", "presented",
  "ran", "negotiated", "resolved",
];

/** Terms that signal leadership scope when they appear in the resume text. */
const LEADERSHIP_TERMS = [
  "led", "managed", "mentored", "spearheaded", "coordinated", "supervised",
  "drove", "owned", "directed", "delegated",
];

const SECTION_HEADINGS: Record<string, string[]> = {
  Summary: ["summary", "profile", "professional summary", "about", "objective"],
  Experience: ["experience", "work experience", "employment", "work history"],
  Education: ["education", "academic", "qualifications"],
  Skills: ["skills", "technical skills", "core skills", "technologies"],
  Projects: ["projects", "personal projects", "key projects"],
  Certifications: ["certifications", "certificates", "licenses"],
};

const DEGREE_TERMS = [
  "bachelor", "master", "mba", "phd", "b.tech", "btech", "b.sc", "bsc",
  "m.sc", "msc", "bca", "mca", "diploma", "degree", "b.e", "be", "associate",
  "b.com", "m.com", "bba",
];

const FIELD_TERMS = [
  "computer science", "engineering", "data science", "business",
  "mathematics", "statistics", "design", "information technology",
  "electronics", "mechanical", "commerce", "economics",
];

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(\+?\d[\d\s().-]{7,}\d)/;
const LINKEDIN_RE = /linkedin\.com/i;
const YEAR_RE = /\b(19|20)\d{2}\b/g;
const RECENT_YEAR_RE = /\b(2024|2025|2026)\b/;
const NUMBER_RE = /\d+(\.\d+)?\s*(%|\$|k|m|\+|x\b)?/i;
/** Bullets start a line with one of these marks — including ∗ (U+2217), the
 *  asterisk-operator many resume templates use instead of •. */
const BULLET_RE = /^\s*[•\-*–—·∗‣▪▸]\s+/;
/** A header line that looks like "City, State/Country" with no digits. */
const LOCATION_RE = /^[A-Za-z][A-Za-z .'-]{1,30},\s*[A-Za-z][A-Za-z .'-]{1,30}$/;

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, Math.round(n)));
const round1 = (n: number) => Math.round(n * 10) / 10;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Match a whole term, not part of another word. Lookarounds (not \b) so
 *  terms ending in non-word characters — "c++", "c#", ".net" — match too. */
function containsTerm(text: string, term: string): boolean {
  return new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(term)}(?![A-Za-z0-9])`, "i").test(text);
}

/** Resumes spell the same technology many ways ("NodeJS", "ReactJS",
 *  "HTML5"). Canonicalize the common concatenated forms before keyword
 *  matching so a real skill is not missed for its spelling. */
const TECH_NORMALIZATIONS: [RegExp, string][] = [
  [/\bnodejs\b/gi, "node.js"],
  [/\breactjs\b/gi, "react"],
  [/\bnextjs\b/gi, "next.js"],
  [/\bvuejs\b/gi, "vue.js"],
  [/\btailwindcss\b/gi, "tailwind css"],
  [/\bhtml5\b/gi, "html"],
  [/\bcss3\b/gi, "css"],
];

function normalizeTechTerms(text: string): string {
  let out = text;
  for (const [re, rep] of TECH_NORMALIZATIONS) out = out.replace(re, rep);
  return out;
}

function wordsOf(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

function linesOf(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/** Which known section, if any, a line is a heading for. */
function headingOf(line: string): string | null {
  const clean = line.toLowerCase().replace(/[:\s]+$/, "");
  for (const [section, aliases] of Object.entries(SECTION_HEADINGS)) {
    if (aliases.some((a) => clean === a || clean.startsWith(`${a} `))) return section;
  }
  return null;
}

function detectSections(lines: string[]): string[] {
  const found: string[] = [];
  for (const line of lines) {
    const h = headingOf(line);
    if (h && !found.includes(h)) found.push(h);
  }
  return found;
}

/** Lines belonging to one section (up to the next known heading). */
function sectionLines(lines: string[], section: string): string[] {
  const start = lines.findIndex((l) => headingOf(l) === section);
  if (start === -1) return [];
  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (headingOf(lines[i])) break;
    out.push(lines[i]);
  }
  return out;
}

/** Words of the Summary section (or 0 when there is none). */
function summaryWords(lines: string[]): number {
  const body = sectionLines(lines, "Summary");
  return wordsOf(body.join(" ")).length;
}

/** Split a pasted job description into required vs preferred terms. */
function mineJobDescription(jd: string, role: TargetRole | null): {
  required: string[];
  preferred: string[];
} {
  const lower = normalizeTechTerms(jd.toLowerCase());
  // Everything after a "preferred / nice to have / bonus" heading is preferred.
  const lines = lower.split(/\r?\n/);
  const prefStart = lines.findIndex((l) =>
    /^(preferred|nice to have|bonus|plus|desired|good to have)\b/.test(l.trim()),
  );
  const requiredText = prefStart === -1 ? lower : lines.slice(0, prefStart).join("\n");
  const preferredText = prefStart === -1 ? "" : lines.slice(prefStart).join("\n");

  const vocab = [...new Set([...SKILL_BANK, ...(role ? role.keywords : [])])];
  const required = vocab.filter((t) => containsTerm(requiredText, t));

  const preferredFromBank = vocab.filter(
    (t) => preferredText && containsTerm(preferredText, t) && !required.includes(t),
  );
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
    .filter((w) => !required.some((b) => b.includes(w)) && !preferredFromBank.includes(w));

  return {
    required: required.slice(0, 20),
    preferred: [...new Set([...preferredFromBank, ...frequent])].slice(0, 10),
  };
}

interface KeywordResult {
  score: number;
  required: string[];
  preferred: string[];
  matchedRequired: string[];
  missingRequired: string[];
  matchedPreferred: string[];
  missingPreferred: string[];
  /** True when the terms were mined from a pasted job description. */
  fromJobDescription: boolean;
}

function scoreKeywords(
  text: string,
  jobDescription?: string,
  role: TargetRole | null = null,
): KeywordResult {
  // Match against the tech-normalized text so "NodeJS"/"ReactJS"/"HTML5"
  // count as the skills they are.
  const matchText = normalizeTechTerms(text);
  let required: string[];
  let preferred: string[] = [];
  let fromJobDescription = false;

  if (jobDescription && jobDescription.trim().length >= 20) {
    const mined = mineJobDescription(jobDescription, role);
    if (mined.required.length + mined.preferred.length >= 3) {
      required = mined.required;
      preferred = mined.preferred;
      fromJobDescription = true;
    } else if (role) {
      required = role.keywords;
    } else {
      required = CORE_BANK;
    }
  } else if (role) {
    required = role.keywords;
  } else {
    required = CORE_BANK;
  }

  const matchedRequired = required.filter((k) => containsTerm(matchText, k));
  const missingRequired = required.filter((k) => !containsTerm(matchText, k));
  const matchedPreferred = preferred.filter((k) => containsTerm(matchText, k));
  const missingPreferred = preferred.filter((k) => !containsTerm(matchText, k));

  // Required terms count double — they are the must-haves.
  const total = required.length * 2 + preferred.length;
  const hit = matchedRequired.length * 2 + matchedPreferred.length;
  const score = total === 0 ? 50 : (hit / total) * 100;

  return {
    score: clamp(score),
    required,
    preferred,
    matchedRequired,
    missingRequired,
    matchedPreferred,
    missingPreferred,
    fromJobDescription,
  };
}

function scoreExperience(opts: {
  expLines: string[];
  expBullets: string[];
  hasRecentYear: boolean;
  hasExperience: boolean;
}): { score: number; entries: number; quantified: number; actionVerbs: number; quantifiedExample: string; deductions: string[]; suggestions: string[] } {
  const { expLines, expBullets, hasRecentYear, hasExperience } = opts;
  const deductions: string[] = [];
  const suggestions: string[] = [];

  if (!hasExperience) {
    deductions.push("No Work Experience section found (−25 points).");
    suggestions.push("Add a Work Experience section with your roles, employers, and dates.");
    return { score: 0, entries: 0, quantified: 0, actionVerbs: 0, quantifiedExample: "", deductions, suggestions };
  }

  const datedLines = expLines.filter((l) => /\b(19|20)\d{2}\b/.test(l));
  const entries = Math.min(datedLines.length, 3);
  const entriesScore = entries >= 2 ? 15 : entries === 1 ? 8 : 0;
  if (entries < 2) {
    deductions.push(`Only ${entries} dated role${entries === 1 ? "" : "s"} found (−${15 - entriesScore} points).`);
    suggestions.push("Give each role its employer and dates so parsers can build your timeline.");
  }

  const quantified = expBullets.filter((b) => NUMBER_RE.test(b));
  const quantifiedRatio = expBullets.length === 0 ? 0 : quantified.length / expBullets.length;
  const quantifiedScore = Math.round(quantifiedRatio * 30);
  if (quantified.length === 0) {
    deductions.push("No experience bullet proves a result with a number (−30 points).");
    suggestions.push("Quantify results in your experience bullets — e.g. “cut load time by 40%” or “served 10,000 users”.");
  } else if (quantifiedRatio < 0.5) {
    deductions.push(`Only ${quantified.length} of ${expBullets.length} experience bullets include a number (−${30 - quantifiedScore} points).`);
    suggestions.push("Add numbers to more experience bullets — percentages, counts, and sizes of impact.");
  }

  const withVerbs = expBullets.filter((b) => {
    const t = b.replace(BULLET_RE, "");
    return ACTION_VERBS.some((v) => new RegExp(`^${escapeRegExp(v)}\\b`, "i").test(t));
  });
  const verbRatio = expBullets.length === 0 ? 0 : withVerbs.length / expBullets.length;
  const verbScore = Math.round(verbRatio * 15);
  if (verbRatio < 0.5) {
    deductions.push(`Only ${Math.round(verbRatio * 100)}% of experience bullets start with an action verb (−${15 - verbScore} points).`);
    suggestions.push("Start experience bullets with action verbs — Led, Built, Improved, Delivered.");
  }

  const recentScore = hasRecentYear ? 15 : 0;
  if (!hasRecentYear) {
    deductions.push("No recent (2024–2026) role found (−15 points).");
    suggestions.push("Make sure your most recent role and its dates are listed.");
  }

  const example = quantified[0] ?? "";
  return {
    score: clamp(25 + entriesScore + quantifiedScore + verbScore + recentScore),
    entries,
    quantified: quantified.length,
    actionVerbs: withVerbs.length,
    quantifiedExample: example.length > 90 ? `${example.slice(0, 87)}…` : example,
    deductions,
    suggestions,
  };
}

function scoreEducation(opts: {
  hasEducation: boolean;
  text: string;
  eduLines: string[];
  hasCertifications: boolean;
}): { score: number; degreeFound: string | null; deductions: string[]; suggestions: string[] } {
  const { hasEducation, text, eduLines, hasCertifications } = opts;
  const deductions: string[] = [];
  const suggestions: string[] = [];

  if (!hasEducation) {
    deductions.push("No Education section found (−25 points).");
    suggestions.push("Add an Education section with your degree, field, and graduation year.");
    return { score: 0, degreeFound: null, deductions, suggestions };
  }

  const degreeFound = DEGREE_TERMS.find((d) => containsTerm(text, d)) ?? null;
  const degreeScore = degreeFound ? 30 : 0;
  if (!degreeFound) {
    deductions.push("No degree named in the Education section (−30 points).");
    suggestions.push("Name your degree explicitly — e.g. “BTech in Computer Science”.");
  }

  const fieldFound = FIELD_TERMS.some((f) => containsTerm(eduLines.join(" "), f));
  const fieldScore = fieldFound || hasCertifications ? 25 : 0;
  if (!fieldFound && !hasCertifications) {
    deductions.push("No field of study or certification named (−25 points).");
    suggestions.push("Name your field of study and list any certifications you hold.");
  }

  const yearScore = /\b(19|20)\d{2}\b/.test(eduLines.join(" ")) ? 20 : 0;
  if (yearScore === 0) {
    deductions.push("No graduation year found (−20 points).");
    suggestions.push("Add your graduation year so recruiters can see when you qualified.");
  }

  return { score: clamp(25 + degreeScore + fieldScore + yearScore), degreeFound, deductions, suggestions };
}

function scoreProjects(opts: {
  hasProjects: boolean;
  projLines: string[];
  text: string;
}): { score: number; wordCount: number; techFound: string[]; deductions: string[]; suggestions: string[] } {
  const { hasProjects, projLines, text } = opts;
  const deductions: string[] = [];
  const suggestions: string[] = [];
  const projText = projLines.join(" ");
  const wordCount = wordsOf(projText).length;
  const techFound = SKILL_BANK.filter((t) => containsTerm(projText, t));

  if (!hasProjects) {
    deductions.push("No Projects section found (−25 points).");
    suggestions.push("Add a Projects section — recruiters look for what you actually built.");
    return { score: 0, wordCount, techFound, deductions, suggestions };
  }

  const depthScore = wordCount >= 40 ? 25 : wordCount >= 20 ? 12 : 0;
  if (depthScore < 25) {
    deductions.push(`Projects section is only ${wordCount} words (−${25 - depthScore} points).`);
    suggestions.push("Describe each project in 2–3 lines: what it does, what you used, and what it achieved.");
  }
  const techScore = techFound.length >= 3 ? 25 : techFound.length >= 1 ? 12 : 0;
  if (techScore < 25) {
    deductions.push(`Only ${techFound.length} technologies named in projects (−${25 - techScore} points).`);
    suggestions.push("Name the technologies each project uses — languages, frameworks, and tools.");
  }
  const outcomeScore = NUMBER_RE.test(projText) ? 25 : 0;
  if (outcomeScore === 0) {
    deductions.push("No measurable outcome in any project (−25 points).");
    suggestions.push("Add a result to at least one project — users reached, time saved, or revenue affected.");
  }

  return {
    score: clamp(25 + depthScore + techScore + outcomeScore),
    wordCount,
    techFound,
    deductions,
    suggestions,
  };
}

function scoreFormatting(opts: {
  wordCount: number;
  bulletCount: number;
  sectionsFound: string[];
  text: string;
}): { score: number; deductions: string[]; suggestions: string[] } {
  const { wordCount, bulletCount, sectionsFound, text } = opts;
  const deductions: string[] = [];
  const suggestions: string[] = [];

  const lengthScore =
    wordCount >= 400 && wordCount <= 850 ? 25
    : (wordCount >= 250 && wordCount < 400) || (wordCount > 850 && wordCount <= 1100) ? 18
    : (wordCount >= 150 && wordCount < 250) || (wordCount > 1100 && wordCount <= 1400) ? 10
    : 5;
  if (lengthScore < 25) {
    deductions.push(
      wordCount < 400
        ? `Only ${wordCount} words — shorter than a typical 1-page resume (−${25 - lengthScore} points).`
        : `${wordCount} words is longer than the ideal 400–850 (−${25 - lengthScore} points).`,
    );
    suggestions.push("Aim for 400–850 words, about 1–2 pages, for ATS readability.");
  }

  const bulletsScore = bulletCount >= 5 ? 25 : bulletCount >= 3 ? 18 : bulletCount >= 1 ? 10 : 0;
  if (bulletsScore < 25) {
    deductions.push(`${bulletCount} bullet point${bulletCount === 1 ? "" : "s"} found (−${25 - bulletsScore} points).`);
    suggestions.push("Use bullet points for responsibilities and achievements — parsers read them best.");
  }

  const headingsScore = sectionsFound.length >= 4 ? 25 : sectionsFound.length === 3 ? 18 : sectionsFound.length === 2 ? 10 : 5;
  if (headingsScore < 25) {
    deductions.push(`Only ${sectionsFound.length} standard section headings found (−${25 - headingsScore} points).`);
    suggestions.push("Use standard headings — Summary, Experience, Education, Skills, Projects — so parsers can find each part.");
  }

  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 0);
  const avgSentenceWords = sentences.length === 0 ? 0 : wordsOf(text).length / sentences.length;
  const readabilityScore = avgSentenceWords > 0 && avgSentenceWords <= 28 ? 25 : 10;
  if (readabilityScore < 25) {
    deductions.push(`Average sentence is ${Math.round(avgSentenceWords)} words — long sentences hurt readability (−15 points).`);
    suggestions.push("Keep sentences short — one idea per sentence, under ~28 words.");
  }

  return { score: clamp(lengthScore + bulletsScore + headingsScore + readabilityScore), deductions, suggestions };
}

function scoreSections(sectionsFound: string[]): {
  score: number;
  missing: string[];
  deductions: string[];
  suggestions: string[];
} {
  const expected = ["Summary", "Experience", "Education", "Skills", "Projects", "Certifications"];
  const missing = expected.filter((s) => !sectionsFound.includes(s));
  const score = clamp((sectionsFound.length / expected.length) * 100);
  const deductions =
    missing.length > 0
      ? [`Missing sections: ${missing.join(", ")} (−${Math.round((missing.length / expected.length) * 100)} points).`]
      : [];
  const suggestions =
    missing.length > 0
      ? [`Add the missing ${missing.length === 1 ? "section" : "sections"}: ${missing.join(", ")} — parsers look for standard headings.`]
      : [];
  return { score, missing, deductions, suggestions };
}

function scoreContact(opts: {
  hasEmail: boolean;
  hasPhone: boolean;
  hasLinkedIn: boolean;
  hasLocation: boolean;
}): { score: number; missing: string[]; deductions: string[]; suggestions: string[] } {
  const { hasEmail, hasPhone, hasLinkedIn, hasLocation } = opts;
  const missing = [
    !hasEmail ? "email" : null,
    !hasPhone ? "phone number" : null,
    !hasLinkedIn ? "LinkedIn" : null,
    !hasLocation ? "location" : null,
  ].filter(Boolean) as string[];
  const score = clamp((hasEmail ? 40 : 0) + (hasPhone ? 30 : 0) + (hasLinkedIn ? 20 : 0) + (hasLocation ? 10 : 0));
  const deductions =
    missing.length > 0 ? [`Missing contact details: ${missing.join(", ")} (−${100 - score} points).`] : [];
  const suggestions =
    missing.length > 0
      ? [`Add ${missing.join(" and ")} at the top of your resume so recruiters can reach you.`]
      : [];
  return { score, missing, deductions, suggestions };
}

/** Documented per-engine re-weighting of the same seven dimensions. */
const ENGINE_WEIGHTS: Record<string, Partial<Record<CategoryKey, number>>> = {
  Workday: { keywords: 0.35, experience: 0.2, formatting: 0.2, sections: 0.15, contact: 0.1 },
  Greenhouse: { keywords: 0.25, experience: 0.25, projects: 0.2, formatting: 0.15, education: 0.15 },
  Lever: { experience: 0.3, projects: 0.25, keywords: 0.2, education: 0.15, contact: 0.1 },
  Taleo: { keywords: 0.45, formatting: 0.25, sections: 0.2, contact: 0.1 },
  iCIMS: { keywords: 0.3, experience: 0.25, education: 0.15, projects: 0.15, formatting: 0.15 },
};

const CATEGORY_CRITERIA: Record<CategoryKey, string> = {
  keywords: "Share of the job description's required and preferred terms found in the resume (required terms count double). Without a job description, the selected role's keyword bank — or a general core bank — is used instead.",
  experience: "Work Experience section present, dated roles listed, experience bullets that prove results with numbers, action-verb starts, and a recent role.",
  education: "Education section present, a named degree, a field of study or certification, and a graduation year.",
  projects: "Projects section present, with enough description, named technologies, and at least one measurable outcome.",
  formatting: "Resume length (400–850 words ≈ 1–2 pages is ideal), bullet use, standard section headings, and readable sentence lengths.",
  sections: "How many of the six standard sections are present: Summary, Experience, Education, Skills, Projects, Certifications.",
  contact: "Email, phone number, LinkedIn profile, and location at the top of the resume.",
};

export function analyzeResume(text: string, options: AnalyzeOptions): AnalysisOutcome {
  if (CATEGORY_WEIGHTS_SUM !== 100) {
    throw new Error(`ATS category weights must total 100, got ${CATEGORY_WEIGHTS_SUM}.`);
  }
  const filename = options.filename;
  const role = roleById(options.targetRole);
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
  const headerLines = lines.slice(0, 4);
  // A location is "City, Region" in the header, or a bare city name on its
  // own line in the header ("Ghaziabad" under the name). The "City, Region"
  // check stays header-only: a "React, TypeScript" skills line would match
  // the same pattern. A bare header line that reads like a role title
  // ("Frontend Developer") is not a location, so role words exclude it.
  const ROLE_WORDS = [
    "developer", "engineer", "designer", "manager", "analyst", "intern",
    "student", "consultant", "lead", "architect", "scientist", "specialist",
    "associate", "fresher", "graduate", "founder", "head", "director",
  ];
  const hasLocation =
    headerLines.some((l) => LOCATION_RE.test(l) && !/\d/.test(l)) ||
    headerLines.slice(1).some((l) => {
      const words = l.split(/\s+/).filter(Boolean);
      const lower = l.toLowerCase();
      return (
        words.length >= 1 &&
        words.length <= 2 &&
        /^[A-Za-z][A-Za-z .'-]{1,30}$/.test(l) &&
        !headingOf(l) &&
        !/\d/.test(l) &&
        !ROLE_WORDS.some((w) => lower.includes(w))
      );
    });
  const yearCount = text.match(YEAR_RE)?.length ?? 0;
  const hasRecentYear = RECENT_YEAR_RE.test(text);
  const sumWords = summaryWords(lines);
  const expLines = sectionLines(lines, "Experience");
  const expBullets = expLines.filter((l) => BULLET_RE.test(l));
  const eduLines = sectionLines(lines, "Education");
  const projLines = sectionLines(lines, "Projects");

  const kw = scoreKeywords(text, options.jobDescription, role);
  const experience = scoreExperience({
    expLines,
    expBullets,
    hasRecentYear,
    hasExperience: sectionsFound.includes("Experience"),
  });
  const education = scoreEducation({
    hasEducation: sectionsFound.includes("Education"),
    text,
    eduLines,
    hasCertifications: sectionsFound.includes("Certifications"),
  });
  const projects = scoreProjects({
    hasProjects: sectionsFound.includes("Projects"),
    projLines,
    text,
  });
  const formatting = scoreFormatting({ wordCount, bulletCount: bullets.length, sectionsFound, text });
  const sections = scoreSections(sectionsFound);
  const contact = scoreContact({ hasEmail, hasPhone, hasLinkedIn, hasLocation });

  const dimensions: AtsDimensions = {
    keywords: kw.score,
    experience: experience.score,
    education: education.score,
    projects: projects.score,
    formatting: formatting.score,
    sections: sections.score,
    contact: contact.score,
  };

  // Final ATS Compatibility Score = Σ (Category Score × Category Weight).
  // In points terms each category awards at most its weight (e.g. keywords
  // at 90/100 awards 22.5 of 25 points); the final score is the sum.
  const breakdown: CategoryBreakdown[] = (Object.keys(CATEGORY_WEIGHTS) as CategoryKey[]).map(
    (key) => {
      const weight = CATEGORY_WEIGHTS[key];
      const score = dimensions[key];
      const detail =
        key === "experience"
          ? experience
          : key === "education"
            ? education
            : key === "projects"
              ? projects
              : key === "formatting"
                ? formatting
                : key === "sections"
                  ? sections
                  : contact;
      const kwDetail =
        key === "keywords"
          ? {
              deductions:
                kw.missingRequired.length > 0
                  ? [`Missing required terms: ${kw.missingRequired.slice(0, 5).join(", ")}.`]
                  : [],
              suggestions:
                kw.missingRequired.length > 0
                  ? [
                      `Add these terms where you have genuinely used them: ${kw.missingRequired.slice(0, 5).join(", ")}.`,
                    ]
                  : kw.missingPreferred.length > 0
                    ? [`Preferred terms worth adding: ${kw.missingPreferred.slice(0, 5).join(", ")}.`]
                    : [],
            }
          : { deductions: detail.deductions, suggestions: detail.suggestions };
      return {
        key,
        label: CATEGORY_LABELS[key],
        weight,
        maxPoints: weight,
        points: round1((score * weight) / 100),
        score,
        criteria: CATEGORY_CRITERIA[key],
        deductions: kwDetail.deductions,
        suggestions: kwDetail.suggestions,
      };
    },
  );
  const overall = clamp(Math.round(breakdown.reduce((acc, b) => acc + b.points, 0)));

  const atsEstimates: AtsEngineEstimate[] = Object.entries(ENGINE_WEIGHTS).map(([engine, weights]) => {
    const score = (Object.entries(weights) as [CategoryKey, number][]).reduce(
      (acc, [dim, w]) => acc + dimensions[dim] * w,
      0,
    );
    return { engine, score: clamp(score) };
  });

  const interviewEstimate = clamp(overall * 0.85, 5, 92);
  const pageEstimate = Math.max(0.5, Math.round((wordCount / 450) * 10) / 10);

  const matchedKeywords = [...kw.matchedRequired, ...kw.matchedPreferred];
  const missingKeywords = [...kw.missingRequired, ...kw.missingPreferred];
  const skillVocab = new Set([...SKILL_BANK, ...TARGET_ROLES.flatMap((r) => r.keywords)]);
  const matchedSkills = matchedKeywords.filter((k) => skillVocab.has(k));
  const missingSkills = missingKeywords.filter((k) => skillVocab.has(k));

  const insights: AtsInsight[] = [];
  if (contact.missing.length === 0) {
    insights.push({ type: "win", text: "Contact details complete — email, phone, LinkedIn and location all found." });
  } else {
    insights.push({ type: "warn", text: `Add ${contact.missing.join(" and ")} so recruiters can reach you.` });
  }
  if (experience.quantified >= 3) {
    insights.push({ type: "win", text: `${experience.quantified} experience bullets prove impact with numbers — e.g. “${experience.quantifiedExample}”` });
  } else if (experience.quantified === 0) {
    insights.push({ type: "warn", text: "No experience bullet shows a measurable result — add numbers like %, $ or team size." });
  } else {
    insights.push({ type: "warn", text: `Only ${experience.quantified} experience bullet${experience.quantified === 1 ? "" : "s"} prove impact with numbers — quantify more results.` });
  }
  if (kw.fromJobDescription) {
    if (kw.missingRequired.length > 0) {
      insights.push({ type: "warn", text: `Missing from the job description: ${kw.missingRequired.slice(0, 5).join(", ")}.` });
    } else {
      insights.push({ type: "win", text: "Strong keyword match with the job description." });
    }
  } else if (kw.missingRequired.length > 0) {
    insights.push({ type: "warn", text: `Consider adding role keywords: ${kw.missingRequired.slice(0, 5).join(", ")}.` });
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
  if (yearCount === 0) {
    insights.push({ type: "warn", text: "No dates found — add employment dates so parsers can build your timeline." });
  }

  // Recommendations — one per real weakness found, each tied to actual content.
  const recommendations: AtsRecommendation[] = [];
  if (kw.missingRequired.length > 0) {
    recommendations.push({
      category: "keywords",
      text: `Add these missing terms where you have genuinely used them: ${kw.missingRequired.slice(0, 5).join(", ")}.`,
      evidence: `Missing from the ${kw.fromJobDescription ? "job description" : "role keyword bank"}: ${kw.missingRequired.slice(0, 5).join(", ")}`,
    });
  }
  if (experience.score < 60) {
    recommendations.push({
      category: "experience",
      text: "Strengthen the Experience section with dated roles and quantified results.",
      evidence: `Experience section has ${expBullets.length} bullets, ${experience.quantified} with numbers; ${experience.entries} dated role${experience.entries === 1 ? "" : "s"}.`,
    });
  }
  if (education.score < 60) {
    recommendations.push({
      category: "education",
      text: "Complete the Education section with your degree, field, and graduation year.",
      evidence: education.degreeFound
        ? `Degree found (“${education.degreeFound}”) but field or graduation year is missing.`
        : "No degree named anywhere in the resume.",
    });
  }
  if (projects.score < 60) {
    recommendations.push({
      category: "projects",
      text: "Flesh out project descriptions with the technologies used and a measurable outcome.",
      evidence: `Projects section is ${projects.wordCount} words and names ${projects.techFound.length} technologies.`,
    });
  }
  if (formatting.score < 60) {
    recommendations.push({
      category: "formatting",
      text: "Tighten formatting — aim for 400–850 words with bullet points and standard headings.",
      evidence: `${wordCount} words (about ${pageEstimate} pages), ${bullets.length} bullet points, ${sectionsFound.length} standard headings.`,
    });
  }
  if (sections.missing.length > 0) {
    recommendations.push({
      category: "sections",
      text: `Add the missing section${sections.missing.length === 1 ? "" : "s"}: ${sections.missing.join(", ")}.`,
      evidence: `Sections found: ${sectionsFound.join(", ") || "none"}.`,
    });
  }
  if (contact.missing.length > 0) {
    recommendations.push({
      category: "contact",
      text: `Add ${contact.missing.join(" and ")} at the top of your resume.`,
      evidence: `Contact details found: ${["email", "phone", "LinkedIn", "location"].filter((_, i) => [hasEmail, hasPhone, hasLinkedIn, hasLocation][i]).join(", ") || "none"}.`,
    });
  }

  // Raw signals for derived views (Recruiter Sim, Resume DNA, Benchmark).
  // Every one is a count measured from this resume's text — nothing here
  // is a constant, a cohort average, or another resume's number.
  const leadershipTerms = LEADERSHIP_TERMS.filter((t) => containsTerm(text, t));
  const expYears = [
    ...new Set(expLines.flatMap((l) => l.match(YEAR_RE) ?? []).map(Number)),
  ];
  const experienceSpanYears =
    expYears.length >= 2 ? Math.max(...expYears) - Math.min(...expYears) : 0;
  const signals: ResumeSignals = {
    experienceBullets: expBullets.length,
    quantifiedBullets: experience.quantified,
    actionVerbBullets: experience.actionVerbs,
    leadershipTerms,
    experienceSpanYears,
    summaryWords: sumWords,
  };

  return {
    ok: true,
    analysis: {
      filename,
      overall,
      dimensions,
      breakdown,
      insights: insights.slice(0, 6),
      recommendations: recommendations.slice(0, 6),
      matchedKeywords,
      missingKeywords,
      missingRequiredKeywords: kw.missingRequired,
      missingPreferredKeywords: kw.missingPreferred,
      matchedSkills,
      missingSkills,
      atsEstimates,
      interviewEstimate,
      wordCount,
      pageEstimate,
      sectionsFound,
      signals,
      targetRole: role ? role.id : null,
      matchedAgainstJobDescription: kw.fromJobDescription,
      isJobSpecific: kw.fromJobDescription,
    },
  };
}
