import { describe, it, expect } from "vitest";
// Node's File (with working .text()/.arrayBuffer()) — jsdom's File lacks them.
import { File as NodeFile } from "node:buffer";
import { analyzeResume } from "./ats-analyzer";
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

const FRONTEND_JD = `We are hiring a Frontend Developer. You must know React, TypeScript, JavaScript, Tailwind CSS, and Node.js. Experience with AWS, Docker, Git, and Agile is required. You will build accessible user interfaces and work with product managers and stakeholders.`;

const DATA_JD = `We are hiring a Data Analyst. You must know Python, SQL, Machine Learning, Statistics, Tableau, Pandas, and Data Visualization. Experience with ETL, Spark, and Power BI is required. You will analyze data, build dashboards, and present insights to stakeholders.`;

describe("analyzeResume — different resumes get different scores", () => {
  it("scores a strong resume far above a weak one", () => {
    const strong = analyzeResume(STRONG_RESUME, { filename: "strong.txt" });
    const weak = analyzeResume(WEAK_RESUME, { filename: "weak.txt" });
    expect(strong.ok).toBe(true);
    expect(weak.ok).toBe(true);
    if (!strong.ok || !weak.ok) return;
    expect(strong.analysis.overall).toBeGreaterThanOrEqual(70);
    expect(weak.analysis.overall).toBeLessThanOrEqual(40);
    expect(strong.analysis.overall - weak.analysis.overall).toBeGreaterThan(40);
    expect(strong.analysis.overall).not.toBe(weak.analysis.overall);
  });

  it("finds the strong resume's sections, contact details and quantified impact", () => {
    const result = analyzeResume(STRONG_RESUME, { filename: "strong.txt" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.analysis.sectionsFound).toContain("Experience");
    expect(result.analysis.sectionsFound).toContain("Education");
    expect(result.analysis.sectionsFound).toContain("Skills");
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
  });

  it("flags the weak resume's gaps with warnings, not wins", () => {
    const result = analyzeResume(WEAK_RESUME, { filename: "weak.txt" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.analysis.insights.length).toBeGreaterThan(0);
    expect(result.analysis.insights.every((i) => i.type === "warn")).toBe(true);
    expect(result.analysis.insights.some((i) => /section/i.test(i.text))).toBe(true);
    expect(result.analysis.missingKeywords.length).toBeGreaterThan(0);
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

describe("analyzeResume — job description matching", () => {
  it("scores the same resume differently against different job descriptions", () => {
    const frontend = analyzeResume(STRONG_RESUME, { filename: "strong.txt", jobDescription: FRONTEND_JD });
    const data = analyzeResume(STRONG_RESUME, { filename: "strong.txt", jobDescription: DATA_JD });
    expect(frontend.ok).toBe(true);
    expect(data.ok).toBe(true);
    if (!frontend.ok || !data.ok) return;
    expect(frontend.analysis.matchedAgainstJobDescription).toBe(true);
    expect(data.analysis.matchedAgainstJobDescription).toBe(true);
    expect(frontend.analysis.dimensions.keywords).toBeGreaterThan(data.analysis.dimensions.keywords);
    expect(frontend.analysis.overall).toBeGreaterThan(data.analysis.overall);
    expect(frontend.analysis.missingKeywords).toContain("tailwind css");
    expect(data.analysis.missingKeywords).toContain("tableau");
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
