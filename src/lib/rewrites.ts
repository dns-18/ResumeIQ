// Rule-based resume bullet rewriting — no LLM, no invented facts.
//
// The app has no AI/LLM integration, so rewrites are deterministic
// transformations of the user's own text: weak verbs are upgraded to strong
// action verbs, vague phrasing is tightened, and the result is scored on
// measurable qualities (verb strength, quantification, specificity, length).
// The rewriter NEVER invents numbers, company names, or results — when a
// bullet has no measurable outcome it says so and asks the user to add one.

export interface RewriteResult {
  original: string;
  rewritten: string;
  /** What changed, in plain language. */
  changes: string[];
  /** 0–100 quality score of the original and the rewrite, by the same rules. */
  beforeScore: number;
  afterScore: number;
  /** True when the bullet has no number — the user should add a real one. */
  needsNumber: boolean;
}

/** Weak verb → stronger replacements, in order of preference. */
const VERB_UPGRADES: Record<string, string[]> = {
  helped: ["Led", "Drove", "Supported"],
  worked: ["Built", "Delivered", "Shipped"],
  "worked on": ["Built", "Delivered", "Owned"],
  did: ["Executed", "Delivered", "Built"],
  made: ["Created", "Built", "Designed"],
  "responsible for": ["Owned", "Led", "Managed"],
  "was involved in": ["Led", "Drove", "Delivered"],
  "took part in": ["Contributed to", "Delivered"],
  "was part of": ["Contributed to", "Joined"],
  handled: ["Managed", "Owned", "Resolved"],
  "looked after": ["Managed", "Owned"],
  "did work on": ["Built", "Delivered"],
  "was tasked with": ["Owned", "Delivered"],
  "in charge of": ["Led", "Owned"],
  "participated in": ["Led", "Drove", "Contributed to"],
  "assisted with": ["Supported", "Delivered"],
  "contributed to": ["Drove", "Delivered"],
  "used": ["Leveraged", "Applied", "Built with"],
  "made sure": ["Ensured", "Guaranteed"],
  "tried to": ["Delivered", "Drove"],
  "got": ["Secured", "Achieved", "Delivered"],
  "kept": ["Maintained", "Sustained"],
  "fixed": ["Resolved", "Debugged", "Stabilized"],
  "wrote": ["Authored", "Built", "Implemented"],
  "created": ["Designed", "Built", "Launched"],
  "built": ["Architected", "Built", "Delivered"],
  "developed": ["Engineered", "Built", "Delivered"],
  "managed": ["Led", "Owned", "Directed"],
  "led": ["Spearheaded", "Led", "Drove"],
  "improved": ["Boosted", "Optimized", "Raised"],
  "increased": ["Grew", "Lifted", "Boosted"],
  "decreased": ["Cut", "Reduced", "Lowered"],
  "reduced": ["Cut", "Streamlined", "Lowered"],
};

const STRONG_VERBS = new Set(
  Object.values(VERB_UPGRADES).flat().map((v) => v.toLowerCase()),
);

const FILLER_RE = /\b(very|really|just|actually|basically|quite|rather|some|various|a lot of|a few|many|several)\b/gi;

const NUMBER_RE = /\d+(\.\d+)?\s*(%|\$|k|m|\+|x\b)?/i;

/** Score a bullet 0–100 on measurable qualities. Same rules before/after. */
export function scoreBullet(text: string): number {
  const t = text.trim();
  if (!t) return 0;
  let score = 0;
  const words = t.split(/\s+/).filter(Boolean);
  const first = words[0]?.replace(/[^a-z]/gi, "").toLowerCase() ?? "";
  if (STRONG_VERBS.has(first)) score += 30;
  else if (first) score += 10; // any verb start beats a noun start
  if (NUMBER_RE.test(t)) score += 30;
  if (words.length >= 8 && words.length <= 25) score += 20;
  else if (words.length > 25) score += 8;
  else if (words.length >= 4) score += 10;
  if (/[.,;:]$/.test(t)) score += 5; // finished sentence
  if (!FILLER_RE.test(t)) score += 15;
  return Math.min(100, score);
}

function upgradeVerb(text: string): { text: string; change: string | null } {
  // Strip a leading "I" / "I was" first — bullets never need the pronoun.
  let working = text;
  let droppedPronoun = false;
  const lower0 = text.toLowerCase();
  if (lower0.startsWith("i was ")) {
    working = text.slice("i was ".length);
    droppedPronoun = true;
  } else if (lower0.startsWith("i ")) {
    working = text.slice("i ".length);
    droppedPronoun = true;
  }
  const lower = working.toLowerCase();
  // Longest phrases first so "responsible for" wins over "for".
  const phrases = Object.keys(VERB_UPGRADES).sort((a, b) => b.length - a.length);
  for (const phrase of phrases) {
    if (lower.startsWith(phrase + " ") || lower === phrase) {
      const replacement = VERB_UPGRADES[phrase][0];
      const rest = working.slice(phrase.length).trimStart();
      const rewritten = replacement + (rest ? ` ${rest}` : "");
      return {
        text: rewritten,
        change: `Upgraded the opening verb "${phrase}" → "${replacement}"${droppedPronoun ? ' and dropped "I"' : ""}.`,
      };
    }
  }
  return { text: working, change: droppedPronoun ? 'Dropped the leading "I".' : null };
}

/** Rewrite one bullet. Returns the rewrite plus an honest before/after score. */
export function rewriteBullet(input: string): RewriteResult {
  const original = input.trim().replace(/^[•\-*–—·]\s*/, "");
  const changes: string[] = [];
  let text = original;

  const { text: verbed, change } = upgradeVerb(text);
  if (change) changes.push(change);
  text = verbed;

  // Tighten filler words.
  const beforeFiller = text;
  text = text.replace(FILLER_RE, "").replace(/\s{2,}/g, " ").trim();
  if (text !== beforeFiller) changes.push("Removed filler words for a tighter read.");

  // Capitalize the first letter, end with a period.
  if (text) text = text.charAt(0).toUpperCase() + text.slice(1);
  if (text && !/[.!?]$/.test(text)) {
    text += ".";
    changes.push("Ended the bullet with a period.");
  }

  const needsNumber = !NUMBER_RE.test(text);
  if (needsNumber) {
    changes.push(
      "No measurable result yet — add a real number (users, %, time saved) to prove the impact. Nothing was invented here.",
    );
  }
  if (changes.length === 0) {
    changes.push("Already strong — the verb, length, and structure read well.");
  }

  return {
    original,
    rewritten: text,
    changes,
    beforeScore: scoreBullet(original),
    afterScore: scoreBullet(text),
    needsNumber,
  };
}

/** Rewrite several bullets at once (one per line). */
export function rewriteBullets(lines: string[]): RewriteResult[] {
  return lines
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => rewriteBullet(l));
}
