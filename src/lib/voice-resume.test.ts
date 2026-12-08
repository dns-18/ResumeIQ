import { describe, it, expect } from "vitest";
import {
  buildResumeText,
  emptyVoiceResume,
  extractVoiceResume,
  mergeVoiceResume,
} from "./voice-resume";

describe("extractVoiceResume", () => {
  it("extracts name, role, contact and skills from a spoken story", () => {
    const r = extractVoiceResume(
      "My name is Dhruv Seth. I am a frontend developer. I know React, TypeScript and Tailwind CSS. My email is dhruv@example.com. I am based in Delhi.",
    );
    expect(r.fullName).toBe("Dhruv Seth");
    expect(r.headline.toLowerCase()).toContain("frontend developer");
    expect(r.email).toBe("dhruv@example.com");
    expect(r.location).toBe("Delhi");
    expect(r.skills).toContain("React");
    expect(r.skills).toContain("TypeScript");
  });

  it("extracts work, project and education into the right sections", () => {
    const r = extractVoiceResume(
      "I worked at Acme as a product intern. I built a resume analyzer app. I am doing BTech in Computer Science from Delhi University.",
    );
    expect(r.experience.some((e) => /Acme/i.test(e))).toBe(true);
    expect(r.projects.length).toBeGreaterThan(0);
    expect(r.education.some((e) => /BTECH/i.test(e))).toBe(true);
    // A project must not leak into the summary as a fake qualification.
    expect(r.projects.join(" ")).not.toMatch(/BTech/i);
  });

  it("invents nothing from an empty or vague transcript", () => {
    const r = extractVoiceResume("Hello, um, let me think about what to say.");
    expect(r.fullName).toBe("");
    expect(r.email).toBe("");
    expect(r.skills).toEqual([]);
    expect(r.experience).toEqual([]);
    expect(buildResumeText(r)).not.toMatch(/Dhruv|Acme|React/i);
  });

  it("merge never overwrites what the user already entered", () => {
    const existing = { ...emptyVoiceResume(), fullName: "Asha Verma", skills: ["Python"] };
    const extracted = extractVoiceResume("My name is Dhruv Seth. I know React and Python.");
    const merged = mergeVoiceResume(existing, extracted);
    expect(merged.fullName).toBe("Asha Verma");
    expect(merged.skills).toContain("Python");
    expect(merged.skills).toContain("React");
    expect(merged.skills.filter((s) => s === "Python")).toHaveLength(1);
  });

  it("buildResumeText only includes non-empty sections", () => {
    const r = { ...emptyVoiceResume(), fullName: "Asha Verma", skills: ["Python", "SQL"] };
    const text = buildResumeText(r);
    expect(text).toContain("ASHA VERMA");
    expect(text).toContain("Python | SQL");
    expect(text).not.toContain("EXPERIENCE");
    expect(text).not.toContain("PROJECTS");
  });
});
