// Structured extraction for the Voice Builder.
//
// Rule-based parsing of what the user actually said (or typed). There is no
// external AI call here: the browser's Web Speech API produces the
// transcript, and this module sorts the user's own words into resume
// sections. Nothing is invented — a field stays empty when the transcript
// does not contain it, and `mergeVoiceResume` never overwrites a field the
// user already filled in.

export type VoiceResume = {
  fullName: string;
  headline: string;
  summary: string;
  email: string;
  phone: string;
  linkedin: string;
  location: string;
  skills: string[];
  experience: string[];
  projects: string[];
  education: string[];
  certifications: string[];
  achievements: string[];
  languages: string[];
};

export const emptyVoiceResume = (): VoiceResume => ({
  fullName: "",
  headline: "",
  summary: "",
  email: "",
  phone: "",
  linkedin: "",
  location: "",
  skills: [],
  experience: [],
  projects: [],
  education: [],
  certifications: [],
  achievements: [],
  languages: [],
});

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

const titleCase = (s: string) =>
  s
    .split(" ")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");

const dedupe = (items: string[]) => {
  const seen = new Set<string>();
  return items
    .map(clean)
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

const sentences = (text: string): string[] =>
  clean(text)
    .split(/(?<=[.!?])\s+/)
    .map(clean)
    .filter(Boolean);

const KNOWN_SKILLS = [
  "JavaScript", "TypeScript", "React", "Next.js", "Node.js", "Express", "Python",
  "Java", "C++", "C", "SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis",
  "HTML", "CSS", "Tailwind CSS", "Git", "GitHub", "Docker", "AWS", "Supabase",
  "Firebase", "Figma", "REST API", "GraphQL", "Redux", "Vue", "Angular",
  "Machine Learning", "Data Analysis", "Excel", "Power BI", "Communication",
  "Leadership", "Problem Solving", "Teamwork", "Project Management",
  "DSA", "Data Structures", "Algorithms", "UI Design", "UX Design",
];

const KNOWN_LANGUAGES = [
  "English", "Hindi", "Marathi", "Tamil", "Telugu", "Bengali", "Gujarati",
  "Punjabi", "Kannada", "Malayalam", "Spanish", "French", "German",
];

export function extractVoiceResume(transcript: string, existing?: VoiceResume): VoiceResume {
  const text = clean(transcript);
  const out = existing ? { ...existing, skills: [...existing.skills], experience: [...existing.experience], projects: [...existing.projects], education: [...existing.education], certifications: [...existing.certifications], achievements: [...existing.achievements], languages: [...existing.languages] } : emptyVoiceResume();
  if (!text) return out;

  // --- Contact: email / phone / LinkedIn (typed or spoken as words) ---
  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/);
  if (email && !out.email) out.email = email[0].replace(/[.,;]+$/, "");
  const phone = text.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/);
  if (phone && !out.phone) out.phone = phone[0];
  const linkedin = text.match(/linkedin\.com\/[^\s,;]+/i);
  if (linkedin && !out.linkedin) out.linkedin = linkedin[0].replace(/[.,;]+$/, "");

  // --- Name: "my name is Dhruv Seth" ---
  if (!out.fullName) {
    const nameMatch = text.match(/my name is\s+([A-Za-z]+(?:\s+[A-Za-z]+){0,2})/i);
    if (nameMatch) out.fullName = titleCase(nameMatch[1].replace(/\s+(and|i am|i'm).*$/i, ""));
  }

  // --- Headline / role: "I am a frontend developer", "I work as a ..." ---
  if (!out.headline) {
    const roleMatch = text.match(
      /(?:i am|i'm|i work as|my role is|working as)\s+(?:a\s+|an\s+|the\s+)?([^,.;]{3,60})/i,
    );
    if (roleMatch) {
      const role = clean(roleMatch[1]);
      // "I am Dhruv" is a name, not a role — skip single-name captures.
      if (!/^([A-Z][a-z]+(\s+[A-Z][a-z]+){0,1})$/.test(role) || role.split(" ").length > 2) {
        out.headline = role.replace(/\s+with\s+\d+.*$/i, "");
      }
    }
  }

  // --- Location: "based in Delhi", "live in Mumbai" ---
  if (!out.location) {
    const loc = text.match(/(?:based in|live in|living in|located in)\s+([A-Za-z][^,.;]{2,40})/i);
    if (loc) out.location = titleCase(clean(loc[1]));
  }

  // --- Skills: known vocabulary + "skilled in / I know X, Y and Z" lists ---
  const foundSkills = KNOWN_SKILLS.filter((skill) =>
    new RegExp(`\\b${skill.replace(/[.+]/g, "\\$&")}\\b`, "i").test(text),
  );
  const listMatch = text.match(
    /(?:skilled in|skills include|i know|i use|experienced (?:in|with))\s+([^.;]{3,120})/i,
  );
  const listedSkills = listMatch
    ? listMatch[1].split(/,|\band\b/).map((s) => titleCase(clean(s.replace(/^(a|an|the)\s+/i, "")))).filter((s) => s.length >= 2 && s.length <= 40)
    : [];
  out.skills = dedupe([...out.skills, ...foundSkills, ...listedSkills]);

  // --- Experience ---
  const expPatterns: RegExp[] = [
    /(?:worked|work|working)\s+(?:at|for|with)\s+([^,.;]{2,40}?)\s+as\s+(?:a\s+|an\s+)?([^,.;]{3,60})/i,
    /(?:as)\s+(?:a\s+|an\s+)?([^,.;]{3,50}?)\s+at\s+([^,.;]{2,40})/i,
    /intern(?:ed|ship)?\s+(?:at|with)\s+([^,.;]{2,40})/i,
  ];
  for (const pattern of expPatterns) {
    const m = text.match(pattern);
    if (!m) continue;
    if (pattern.source.includes("intern")) {
      out.experience.push(`Intern at ${titleCase(clean(m[1]))}`);
    } else if (pattern.source.startsWith("(?:as)")) {
      out.experience.push(`${titleCase(clean(m[1]))} at ${titleCase(clean(m[2]))}`);
    } else {
      out.experience.push(`${titleCase(clean(m[2]))} at ${titleCase(clean(m[1]))}`);
    }
  }
  const yearsMatch = text.match(/(\d+(?:\.\d+)?)\s+years?\s+of\s+experience/i);
  const years = yearsMatch ? yearsMatch[1] : null;

  // --- Projects ---
  const projectMatch =
    text.match(/my project(?: is| called| named)?\s+([^,.;]{3,60})/i) ||
    text.match(/project (?:called|named)\s+([^,.;]{3,60})/i) ||
    text.match(/(?:built|created|developed|made)\s+(?:a\s+|an\s+|my\s+)?([^,.;]{3,60})/i);
  if (projectMatch) out.projects.push(titleCase(clean(projectMatch[1])));

  // --- Education ---
  const eduMatch = text.match(
    /\b(B\.?\s?Tech|B\.?\s?Sc|B\.?\s?Com|B\.?\s?A|M\.?\s?Tech|M\.?\s?Sc|MBA|MCA|BCA|diploma|degree)\b\s*(?:in\s+)?([^,.;]{0,50}?)(?:\s+from\s+|\s+at\s+)?([^,.;]{0,50})/i,
  );
  if (eduMatch) {
    const degree = clean(eduMatch[1]).toUpperCase().replace(/\s+/g, "");
    const field = clean(eduMatch[2]);
    const school = clean(eduMatch[3]);
    out.education.push([degree, field, school].filter(Boolean).join(" — "));
  } else {
    const studied = text.match(/stud(?:ied|ying)\s+(?:at\s+)?([^,.;]{3,60})/i);
    if (studied) out.education.push(titleCase(clean(studied[1])));
  }

  // --- Certifications ---
  const certMatch = text.match(/certif(?:ied|icate|ication)\s+(?:in|for|as)?\s+([^,.;]{3,60})/i);
  if (certMatch) out.certifications.push(titleCase(clean(certMatch[1])));

  // --- Achievements: sentences with outcome verbs, kept verbatim ---
  const achievementVerbs = /\b(won|achieved|increased|improved|reduced|led|grew|award|ranked|selected)\b/i;
  for (const sentence of sentences(text)) {
    if (achievementVerbs.test(sentence) && sentence.length > 15 && sentence.length < 220) {
      out.achievements.push(sentence.replace(/[.!?]+$/, ""));
    }
  }

  // --- Languages ---
  const langs = KNOWN_LANGUAGES.filter((lang) =>
    new RegExp(`\\b${lang}\\b`, "i").test(text) &&
    /(speak|fluent|know|language)/i.test(text),
  );
  out.languages = dedupe([...out.languages, ...langs]);

  // --- Summary: built only from facts already extracted, never invented ---
  if (!out.summary) {
    const parts: string[] = [];
    if (out.headline) parts.push(out.headline);
    if (years) parts.push(`${years} years of experience`);
    if (out.skills.length) parts.push(`Skilled in ${out.skills.slice(0, 5).join(", ")}`);
    if (parts.length) out.summary = `${titleCase(parts[0])}${parts.length > 1 ? ` with ${parts.slice(1).join(", ")}` : ""}.`;
  }

  out.experience = dedupe(out.experience);
  out.projects = dedupe(out.projects);
  out.education = dedupe(out.education);
  out.certifications = dedupe(out.certifications);
  out.achievements = dedupe(out.achievements);
  return out;
}

/** Merge a fresh extraction into the user's existing fields: fill blanks,
 *  append new list items, never overwrite anything the user already has. */
export function mergeVoiceResume(existing: VoiceResume, extracted: VoiceResume): VoiceResume {
  const merged = emptyVoiceResume();
  (Object.keys(merged) as (keyof VoiceResume)[]).forEach((key) => {
    const a = existing[key];
    const b = extracted[key];
    if (Array.isArray(a) && Array.isArray(b)) {
      (merged[key] as string[]) = dedupe([...a, ...b]);
    } else if (typeof a === "string" && typeof b === "string") {
      (merged[key] as string) = a || b;
    }
  });
  return merged;
}

export function buildResumeText(r: VoiceResume): string {
  const lines: string[] = [];
  const name = r.fullName || "Your Name";
  lines.push(name.toUpperCase());
  const contact = [r.headline, r.email, r.phone, r.linkedin, r.location].filter(Boolean).join(" | ");
  if (contact) lines.push(contact);
  lines.push("");
  if (r.summary) lines.push("SUMMARY", r.summary, "");
  if (r.experience.length) lines.push("EXPERIENCE", ...r.experience.map((e) => `- ${e}`), "");
  if (r.projects.length) lines.push("PROJECTS", ...r.projects.map((p) => `- ${p}`), "");
  if (r.skills.length) lines.push("SKILLS", r.skills.join(" | "), "");
  if (r.education.length) lines.push("EDUCATION", ...r.education.map((e) => `- ${e}`), "");
  if (r.certifications.length) lines.push("CERTIFICATIONS", ...r.certifications.map((c) => `- ${c}`), "");
  if (r.achievements.length) lines.push("ACHIEVEMENTS", ...r.achievements.map((a) => `- ${a}`), "");
  if (r.languages.length) lines.push("LANGUAGES", r.languages.join(", "), "");
  return lines.join("\n").trim();
}
