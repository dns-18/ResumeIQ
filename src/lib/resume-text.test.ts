import { describe, it, expect, vi } from "vitest";
// Node's File (with working .text()/.arrayBuffer()) — jsdom's File lacks them.
import { File as NodeFile } from "node:buffer";

// pdf.js's standard build refuses Node, so the test runs the legacy build.
// The app code is untouched — only these imports are substituted here.
vi.mock("pdfjs-dist", async () => {
  const legacy = await import("pdfjs-dist/legacy/build/pdf.mjs");
  return legacy;
});
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({
  // Absolute path: import.meta.url is virtual under vitest, so resolve from
  // the repo root (vitest's working directory) instead.
  default: `${process.cwd()}/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs`,
}));

import { extractResumeText, pdfTextItemsToLines } from "./resume-text";
import { analyzeResume } from "./ats-analyzer";

/** Build a minimal valid one-page PDF from text lines, with correct xref. */
export function buildPdf(lines: string[], linkUrl?: string): Uint8Array {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const contentLines = ["BT /F1 13 Tf 40 750 Td"];
  lines.forEach((line, i) => {
    contentLines.push(i === 0 ? `(${esc(line)}) Tj` : `0 -18 Td (${esc(line)}) Tj`);
  });
  contentLines.push("ET");
  const stream = contentLines.join("\n");
  const streamBytes = new TextEncoder().encode(stream);
  const objs: string[] = [];
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  objs.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R${linkUrl ? " /Annots [6 0 R]" : ""} >>`,
  );
  objs.push(
    `<< /Length ${streamBytes.length} >>\nstream\n${stream}\nendstream`,
  );
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  if (linkUrl) {
    objs.push(
      `<< /Type /Annot /Subtype /Link /Rect [40 700 200 720] /A << /S /URI /URI (${linkUrl}) >> >>`,
    );
  }
  const out: number[] = [...new TextEncoder().encode("%PDF-1.4\n")];
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out.push(...new TextEncoder().encode(`${i + 1} 0 obj\n${o}\nendobj\n`));
  });
  const xrefPos = out.length;
  let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, "0")} 00000 n \n`;
  xref += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  out.push(...new TextEncoder().encode(xref));
  return new Uint8Array(out);
}

describe("pdfTextItemsToLines", () => {
  it("rebuilds lines from y-changes instead of joining everything", () => {
    const lines = pdfTextItemsToLines([
      { str: "DHRUV SETH", transform: [1, 0, 0, 1, 40, 750] },
      { str: "EDUCATION", transform: [1, 0, 0, 1, 40, 720] },
      { str: "BTech, 2022", transform: [1, 0, 0, 1, 40, 702] },
    ]);
    expect(lines).toEqual(["DHRUV SETH", "EDUCATION", "BTech, 2022"]);
  });

  it("keeps same-baseline items on one line and honors hasEOL", () => {
    const lines = pdfTextItemsToLines([
      { str: "Ajay Kumar", transform: [1, 0, 0, 1, 40, 720] },
      { str: "Garg College", transform: [1, 0, 0, 1, 200, 720], hasEOL: true },
      { str: "BTech", transform: [1, 0, 0, 1, 40, 702] },
    ]);
    expect(lines).toEqual(["Ajay Kumar Garg College", "BTech"]);
  });

  it("does not glue words that were separate items", () => {
    const lines = pdfTextItemsToLines([
      { str: "React", transform: [1, 0, 0, 1, 40, 720] },
      { str: "TypeScript", transform: [1, 0, 0, 1, 90, 720] },
    ]);
    expect(lines).toEqual(["React TypeScript"]);
  });
});

describe("extractResumeText — PDF", () => {
  it("keeps headings and bullets on separate lines (the Dhruv resume bug)", async () => {
    const pdf = buildPdf(
      [
        "DHRUV SETH",
        "Ghaziabad",
        "sethdhruv927@gmail.com | +91 7460867814",
        "EDUCATION",
        "Ajay Kumar Garg Engineering College Aug 2024 - Aug 2028",
        "BTech in Computer Science and Engineering - Data Science",
        "TECHNICAL SKILLS",
        "Languages: C++, JavaScript(ES6+), Python",
        "Technologies: HTML5, CSS3, ReactJS, NodeJS, Typescript",
        "PROJECTS",
        "AppScribe",
        "• Built a full-stack blog platform with Appwrite BaaS.",
        "• Integrated TinyMCE rich-text editor with React Hook Form.",
        "• Live site here",
      ],
      "https://linkedin.com/in/dhruv-seth-95a158327",
    );
    const file = new NodeFile([pdf], "resume.pdf", { type: "application/pdf" });
    const text = await extractResumeText(file);

    // The regression: the old extractor joined the whole page with spaces,
    // so the analyzer saw ONE line and found no sections or bullets.
    const lines = text.split("\n");
    expect(lines.length).toBeGreaterThan(10);
    expect(lines).toContain("EDUCATION");
    expect(lines).toContain("PROJECTS");
    // The LinkedIn icon link has no text layer — its URL comes from the annotation.
    expect(text).toContain("https://linkedin.com/in/dhruv-seth-95a158327");

    const r = analyzeResume(text, { filename: "resume.pdf" });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("expected analysis to succeed");
    expect(r.analysis.sectionsFound).toEqual(
      expect.arrayContaining(["Education", "Skills", "Projects"]),
    );
    expect(r.analysis.dimensions.education).toBeGreaterThan(0);
    expect(r.analysis.dimensions.projects).toBeGreaterThan(0);
    expect(r.analysis.dimensions.contact).toBe(100);
    expect(r.analysis.matchedKeywords).toEqual(
      expect.arrayContaining(["node.js", "react", "c++"]),
    );
  });
});
