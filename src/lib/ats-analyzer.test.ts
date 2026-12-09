import { describe, it, expect } from "vitest";
// Node's File (with working .text()/.arrayBuffer()) — jsdom's File lacks them.
import { File as NodeFile } from "node:buffer";
import {
  analyzeResume,
  CATEGORY_WEIGHTS,
  CATEGORY_WEIGHTS_SUM,
  TARGET_ROLES,
} from "./ats-analyzer";
import { extractResumeText, ResumeTextError, MAX_RESUME_BYTES } from "./resume-text";

const STRONG_RESUME = `Dhruv Seth
dhruv@example.com | +91 98765 43210 | linkedin.com/in/dhruv-seth
Frontend Developer

Summary
Frontend developer with 3 years of experience building React and TypeScript applications for fintech and e-commerce products. I led a team of 4 engineers, shipped features used by 50,000 people, and care about performance, accessibility, and clean, tested code. I want to join a product team where I can own user-facing features end to end.

Experience
Senior Frontend Developer, Acme Corp — 2023 – Present
- Led a team of 4 engineers to rebuild the customer dashboard in React and TypeScript, increasing user engagement by 32%
- Improved page load time by 45% by optimizing API calls, lazy loading routes, and code splitting
- Built a design system used by 6 product teams, reducing development time by 20%
- Mentored 3 junior developers and drove adoption of automated testing, raising coverage to 85%
- Owned the migration from JavaScript to TypeScript across 40,000 lines of code
- Presented the new dashboard to stakeholders every sprint and gathered feedback from 200 users

Frontend Developer, Beta Labs — 2022 – 2023
- Delivered 12 client projects using React, Node.js, and AWS
- Automated deployment with Docker and CI/CD, cutting release time by 60%
- Created reusable components that saved the team 15 hours every week
- Ran A/B testing on the checkout flow, lifting conversion by 12%

Education
BTech in Computer Science, Delhi University — 2022

Skills
React, TypeScript, JavaScript, Node.js, SQL, AWS, Docker, Git, HTML, CSS, API design, Agile, Testing, Communication, Problem Solving, Data Analysis, Project Management, Cloud, CI/CD, Stakeholder Management

Projects
Resume Analyzer — Built a resume scoring tool with React and Python that processed 1,000 resumes and improved shortlisting speed by 40%.
Study Groups App — Created a platform where 2,000 students formed study groups; grew weekly active users by 25%.

Certifications
AWS Certified Cloud Practitioner — 2024
Google UX Design Certificate — 2023
`;

const WEAK_RESUME = `Rahul Kumar
I am looking for a job. I have done some work in college. I know a few things about computers and I am a quick learner. I worked on a project with my friends. I am hardworking and honest. I want to grow in a good company. I have completed my graduation. I like working with people. Please consider my application. I can join immediately. I am interested in software jobs. I have basic knowledge of many topics. I am ready to learn new things.
`;

const MID_RESUME = `Priya Sharma
priya.sharma@gmail.com | +91 98111 22334 | linkedin.com/in/priya-sharma
New Delhi, India

Summary
Software developer with 2 years of experience working on web applications. I enjoy building features, fixing bugs, and learning new tools with my team.

Experience
Software Developer, TechMahindra — 2023 – Present
- Built admin pages in React for an internal tool used by 300 employees
- Fixed bugs and added features in weekly sprints with a team of 5 developers
- Wrote unit tests for new components

Junior Developer, StartupHub — 2022 – 2023
- Helped build a company website using JavaScript and HTML
- Worked on customer support tickets

Education
BTech in Information Technology, Mumbai University — 2022

Skills
JavaScript, React, HTML, CSS, Git, SQL, Node.js

Projects
Expense Tracker — A web app to track monthly expenses using React and local storage.
`;

const CAREER_CHANGER_RESUME = `Anita Desai
anita.desai@gmail.com | +91 90000 11111 | linkedin.com/in/anita-desai
Bengaluru, Karnataka

Summary
Former school teacher with 6 years of classroom experience, now moving into data analytics. I completed a data analytics certificate and built dashboards for my school's attendance and results data. I enjoy turning messy data into clear stories.

Experience
Senior Teacher, Delhi Public School — 2019 – 2025
- Taught mathematics to 180 students across 6 classes and improved average exam scores by 18%
- Built an Excel tracker for attendance and grades used by 12 teachers, cutting reporting time by 40%
- Led a team of 5 teachers to redesign the assessment process

Data Analyst Intern, EduMetrics — 2025 – Present
- Cleaned attendance data for 2,000 students using Python and Pandas
- Built a Tableau dashboard showing dropout risk, used by the principal every month

Education
BA in English Literature, Delhi University — 2018

Skills
Python, SQL, Excel, Tableau, Pandas, Data Analysis, Communication, Problem Solving, Statistics

Projects
School Results Dashboard — Built with Python and Tableau, it shows pass rates for 2,000 students and helped teachers spot struggling students 3 weeks earlier.
Attendance Predictor — Used Pandas to flag students at risk of dropping out, with 78% accuracy.

Certifications
Google Data Analytics Certificate — 2025
`;

const MINIMAL_RESUME = `Aarav Patel
Looking for work. I know computers and I did a course last year. I am hardworking and I learn fast. I want a job in a good company where I can grow. I have some experience helping friends with their websites. I am available to join immediately and I will work hard every day. Please give me a chance to prove myself in your company.
`;

const FRONTEND_JD = `We are hiring a Frontend Developer. You must know React, TypeScript, JavaScript, Tailwind CSS, and Node.js. Experience with AWS, Docker, Git, and Agile is required. You will build accessible user interfaces and work with product managers and stakeholders.`;

const DATA_JD = `We are hiring a Data Analyst. You must know Python, SQL, Machine Learning, Statistics, Tableau, Pandas, and Data Visualization. Experience with ETL, Spark, and Power BI is required. You will analyze data, build dashboards, and present insights to stakeholders.`;

function overall(text: string, opts: Record<string, string> = {}): number {
  const r = analyzeResume(text, { filename: "resume.txt", ...opts });
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error("expected analysis to succeed");
  return r.analysis.overall;
}

describe("scoring formula", () => {
  it("weights total exactly 100", () => {
    expect(CATEGORY_WEIGHTS_SUM).toBe(100);
    expect(Object.values(CATEGORY_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    expect(Object.keys(CATEGORY_WEIGHTS)).toHaveLength(7);
  });

  it("breakdown points add up to the overall score (formula check)", () => {
    const r = analyzeResume(STRONG_RESUME, { filename: "strong.txt" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const b of r.analysis.breakdown) {
      expect(b.maxPoints).toBe(b.weight);
      expect(Math.abs(b.points - (b.score * b.weight) / 100)).toBeLessThanOrEqual(0.1);
      expect(b.score).toBeGreaterThanOrEqual(0);
      expect(b.score).toBeLessThanOrEqual(100);
    }
    const sum = r.analysis.breakdown.reduce((acc, b) => acc + b.points, 0);
    expect(Math.abs(sum - r.analysis.overall)).toBeLessThanOrEqual(1);
    expect(r.analysis.overall).toBeGreaterThanOrEqual(0);
    expect(r.analysis.overall).toBeLessThanOrEqual(100);
  });

  it("is deterministic — same resume twice gives identical output", () => {
    const a = analyzeResume(STRONG_RESUME, { filename: "a.txt", jobDescription: FRONTEND_JD });
    const b = analyzeResume(STRONG_RESUME, { filename: "a.txt", jobDescription: FRONTEND_JD });
    expect(a).toEqual(b);
    const c = analyzeResume(WEAK_RESUME, { filename: "b.txt" });
    const d = analyzeResume(WEAK_RESUME, { filename: "b.txt" });
    expect(c).toEqual(d);
  });
});

describe("analyzeResume — five genuinely different resumes", () => {
  it("scores them in line with their actual quality", () => {
    const strong = overall(STRONG_RESUME);
    const mid = overall(MID_RESUME);
    const changer = overall(CAREER_CHANGER_RESUME);
    const weak = overall(WEAK_RESUME);
    const minimal = overall(MINIMAL_RESUME);
    // Honest separations: the strong resume is far ahead; the weak and the
    // minimal one are both near the floor (genuinely similar quality).
    expect(strong).toBeGreaterThanOrEqual(70);
    expect(strong).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(weak);
    expect(changer).toBeGreaterThan(weak);
    expect(changer).toBeLessThan(strong);
    expect(weak).toBeLessThanOrEqual(40);
    expect(minimal).toBeLessThanOrEqual(40);
    expect(strong).not.toBe(weak);
    expect(strong).not.toBe(minimal);
  });

  it("finds the strong resume's sections, contact details and quantified impact", () => {
    const result = analyzeResume(STRONG_RESUME, { filename: "strong.txt" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.analysis.sectionsFound).toContain("Experience");
    expect(result.analysis.sectionsFound).toContain("Education");
    expect(result.analysis.sectionsFound).toContain("Skills");
    expect(result.analysis.sectionsFound).toContain("Projects");
    expect(result.analysis.wordCount).toBeGreaterThan(300);
    expect(result.analysis.atsEstimates).toHaveLength(5);
    result.analysis.atsEstimates.forEach((e) => {
      expect(e.score).toBeGreaterThanOrEqual(0);
      expect(e.score).toBeLessThanOrEqual(100);
    });
    expect(result.analysis.interviewEstimate).toBeGreaterThanOrEqual(5);
    expect(result.analysis.interviewEstimate).toBeLessThanOrEqual(92);
    expect(result.analysis.insights.some((i) => i.type === "win")).toBe(true);
    expect(result.analysis.insights.some((i) => /numbers|impact/i.test(i.text))).toBe(true);
    expect(result.analysis.breakdown).toHaveLength(7);
  });

  it("flags the weak resume's gaps with warnings and content-based recommendations", () => {
    const result = analyzeResume(WEAK_RESUME, { filename: "weak.txt" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.analysis.insights.length).toBeGreaterThan(0);
    expect(result.analysis.insights.every((i) => i.type === "warn")).toBe(true);
    expect(result.analysis.insights.some((i) => /section/i.test(i.text))).toBe(true);
    expect(result.analysis.missingKeywords.length).toBeGreaterThan(0);
    // Recommendations must reference actual gaps, not generic filler.
    expect(result.analysis.recommendations.length).toBeGreaterThan(0);
    expect(
      result.analysis.recommendations.some((r) => /degree|section|number/i.test(r.evidence)),
    ).toBe(true);
  });

  it("gives the career-changer credit for real transferable evidence", () => {
    const result = analyzeResume(CAREER_CHANGER_RESUME, { filename: "changer.txt" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.analysis.sectionsFound).toContain("Experience");
    expect(result.analysis.sectionsFound).toContain("Projects");
    expect(result.analysis.dimensions.experience).toBeGreaterThan(40);
    expect(result.analysis.dimensions.education).toBeLessThan(100);
  });

  it("refuses to score empty or near-empty text", () => {
    expect(analyzeResume("", { filename: "empty.txt" }).ok).toBe(false);
    expect(analyzeResume("Hello world", { filename: "tiny.txt" }).ok).toBe(false);
    const outcome = analyzeResume("   \n  ", { filename: "blank.txt" });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.reason.length).toBeGreaterThan(0);
    }
  });
});

describe("analyzeResume — job description and role matching", () => {
  it("scores the same resume differently against different job descriptions", () => {
    const frontend = analyzeResume(STRONG_RESUME, { filename: "strong.txt", jobDescription: FRONTEND_JD });
    const data = analyzeResume(STRONG_RESUME, { filename: "strong.txt", jobDescription: DATA_JD });
    expect(frontend.ok).toBe(true);
    expect(data.ok).toBe(true);
    if (!frontend.ok || !data.ok) return;
    expect(frontend.analysis.matchedAgainstJobDescription).toBe(true);
    expect(frontend.analysis.isJobSpecific).toBe(true);
    expect(data.analysis.matchedAgainstJobDescription).toBe(true);
    expect(frontend.analysis.dimensions.keywords).toBeGreaterThan(data.analysis.dimensions.keywords);
    expect(frontend.analysis.overall).toBeGreaterThan(data.analysis.overall);
    expect(frontend.analysis.missingKeywords).toContain("tailwind css");
    expect(data.analysis.missingKeywords).toContain("tableau");
  });

  it("splits required vs preferred terms from a job description", () => {
    const jd = `${FRONTEND_JD}\nPreferred qualifications: Figma, GraphQL, and experience with design systems is a plus.`;
    const result = analyzeResume(STRONG_RESUME, { filename: "strong.txt", jobDescription: jd });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.analysis.missingPreferredKeywords).toContain("figma");
    expect(result.analysis.missingRequiredKeywords).toContain("tailwind css");
  });

  it("scores the same resume differently for different target roles", () => {
    const fe = analyzeResume(STRONG_RESUME, { filename: "s.txt", targetRole: "frontend" });
    const da = analyzeResume(STRONG_RESUME, { filename: "s.txt", targetRole: "data-analyst" });
    expect(fe.ok && da.ok).toBe(true);
    if (!fe.ok || !da.ok) return;
    expect(fe.analysis.targetRole).toBe("frontend");
    expect(fe.analysis.isJobSpecific).toBe(false);
    expect(fe.analysis.dimensions.keywords).toBeGreaterThan(da.analysis.dimensions.keywords);
  });

  it("labels a no-JD result as a general assessment, not a job match", () => {
    const result = analyzeResume(STRONG_RESUME, { filename: "s.txt" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.analysis.isJobSpecific).toBe(false);
    expect(result.analysis.matchedAgainstJobDescription).toBe(false);
  });

  it("exposes the eight target roles with keyword banks", () => {
    expect(TARGET_ROLES.map((r) => r.id)).toEqual([
      "frontend",
      "backend",
      "fullstack",
      "data-analyst",
      "product-manager",
      "devops",
      "qa",
      "ui-ux",
    ]);
    for (const r of TARGET_ROLES) {
      expect(r.keywords.length).toBeGreaterThanOrEqual(10);
    }
  });
});

describe("analyzeResume — resume signals", () => {
  it("counts the strong resume's real evidence", () => {
    const r = analyzeResume(STRONG_RESUME, { filename: "strong.txt" });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("expected analysis to succeed");
    const s = r.analysis.signals;
    expect(s.experienceBullets).toBe(10);
    expect(s.quantifiedBullets).toBe(10);
    expect(s.actionVerbBullets).toBe(10);
    expect(s.leadershipTerms).toEqual(expect.arrayContaining(["led", "mentored", "drove", "owned"]));
    expect(s.leadershipTerms).toHaveLength(4);
    expect(s.experienceSpanYears).toBe(1);
    expect(s.summaryWords).toBeGreaterThan(0);
  });

  it("reports zeros for the weak resume's missing evidence", () => {
    const r = analyzeResume(WEAK_RESUME, { filename: "weak.txt" });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("expected analysis to succeed");
    const s = r.analysis.signals;
    expect(s.experienceBullets).toBe(0);
    expect(s.quantifiedBullets).toBe(0);
    expect(s.actionVerbBullets).toBe(0);
    expect(s.leadershipTerms).toEqual([]);
    expect(s.experienceSpanYears).toBe(0);
    expect(s.summaryWords).toBe(0);
  });

  it("measures the mid and career-changer resumes in between", () => {
    const mid = analyzeResume(MID_RESUME, { filename: "mid.txt" });
    expect(mid.ok).toBe(true);
    if (!mid.ok) throw new Error("expected analysis to succeed");
    expect(mid.analysis.signals.experienceBullets).toBe(5);
    expect(mid.analysis.signals.quantifiedBullets).toBe(2);
    expect(mid.analysis.signals.actionVerbBullets).toBe(1);
    expect(mid.analysis.signals.leadershipTerms).toEqual([]);
    expect(mid.analysis.signals.experienceSpanYears).toBe(1);

    const changer = analyzeResume(CAREER_CHANGER_RESUME, { filename: "changer.txt" });
    expect(changer.ok).toBe(true);
    if (!changer.ok) throw new Error("expected analysis to succeed");
    expect(changer.analysis.signals.experienceBullets).toBe(5);
    expect(changer.analysis.signals.quantifiedBullets).toBe(4);
    expect(changer.analysis.signals.actionVerbBullets).toBe(3);
    expect(changer.analysis.signals.leadershipTerms).toEqual(["led"]);
    expect(changer.analysis.signals.experienceSpanYears).toBe(6); // 2019–2025 dated roles
  });
});

describe("analyzeResume — PDF-extraction shaped text", () => {
  it("counts ∗ bullets (the asterisk-operator many templates use)", () => {
    const text = `Asha Verma
asha@example.com | +91 90000 11111 | linkedin.com/in/asha-verma
New Delhi, India

Experience
Frontend Developer, Zeta — 2023 – Present
∗ Built a dashboard in React used by 500 users, cutting load time by 30%
∗ Led a team of 3 engineers and shipped 12 features
∗ Automated testing with Cypress, raising coverage to 80%
`;
    const r = analyzeResume(text, { filename: "resume.txt" });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("expected analysis to succeed");
    expect(r.analysis.signals.experienceBullets).toBe(3);
    expect(r.analysis.signals.quantifiedBullets).toBe(3);
    expect(r.analysis.signals.actionVerbBullets).toBe(3);
  });

  it("matches NodeJS, ReactJS and C++ as the skills they are", () => {
    const text = `Rohan Mehta
rohan@example.com

Summary
Software developer with 2 years of experience building web applications for
small businesses. I enjoy solving problems with clean code and learning new
tools with my team every day.

Skills
C++, JavaScript, ReactJS, NodeJS, HTML5, CSS3, Git
`;
    const r = analyzeResume(text, { filename: "resume.txt" });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("expected analysis to succeed");
    expect(r.analysis.matchedKeywords).toEqual(
      expect.arrayContaining(["c++", "react", "node.js", "html", "css"]),
    );
  });

  it("reads a bare city name in the header as the location", () => {
    const text = `Dhruv Seth
Ghaziabad
sethdhruv927@gmail.com | +91 7460867814 | linkedin.com/in/dhruv-seth

Summary
Frontend developer with 3 years of experience building React and TypeScript
applications for fintech and e-commerce products. I led a team of 4 engineers
and care about performance, accessibility, and clean, tested code.

Skills
React, TypeScript
`;
    const r = analyzeResume(text, { filename: "resume.txt" });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("expected analysis to succeed");
    expect(r.analysis.dimensions.contact).toBe(100);
  });

  it("does not mistake a role title in the header for a location", () => {
    const text = `Dhruv Seth
Frontend Developer
sethdhruv927@gmail.com | +91 7460867814 | linkedin.com/in/dhruv-seth

Summary
Frontend developer with 3 years of experience building React and TypeScript
applications for fintech and e-commerce products. I led a team of 4 engineers
and care about performance, accessibility, and clean, tested code.

Skills
React, TypeScript
`;
    const r = analyzeResume(text, { filename: "resume.txt" });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("expected analysis to succeed");
    // Email + phone + LinkedIn, but no location.
    expect(r.analysis.dimensions.contact).toBe(90);
  });
});

describe("extractResumeText", () => {
  it("reads a .txt file's real content", async () => {
    const file = new NodeFile(["Dhruv Seth\ndhruv@example.com"], "resume.txt", { type: "text/plain" });
    await expect(extractResumeText(file)).resolves.toContain("Dhruv Seth");
  });

  it("rejects legacy .doc with a clear message", async () => {
    const file = new NodeFile(["fake"], "resume.doc", { type: "application/msword" });
    await expect(extractResumeText(file)).rejects.toThrow(ResumeTextError);
    await expect(extractResumeText(file)).rejects.toThrow(/\.doc/);
  });

  it("rejects files over the 10MB limit", async () => {
    const file = new NodeFile([new Uint8Array(MAX_RESUME_BYTES + 1)], "big.pdf", { type: "application/pdf" });
    await expect(extractResumeText(file)).rejects.toThrow(/10MB/);
  });

  it("rejects unsupported file types", async () => {
    const file = new NodeFile(["<html>"], "resume.html", { type: "text/html" });
    await expect(extractResumeText(file)).rejects.toThrow(ResumeTextError);
  });
});
