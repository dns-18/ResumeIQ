import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { analyzeResume } from "./ats-analyzer";
import {
  EMPTY_METRICS,
  ResumeStoreError,
  analysisContentHash,
  detectStoreStatus,
  getCurrentUserId,
  getDashboardMetrics,
  listUserResumes,
  loadLatestAnalysis,
  resumeContentHash,
  saveAnalysis,
  saveResume,
  sha256Hex,
} from "./resume-store";

// ---------------------------------------------------------------------------
// Minimal in-memory fake of the supabase-js query builder. It implements only
// the chainable surface the store uses (select/insert/delete + eq/order/
// limit/single) and resolves with the same { data, error, count } shape, so
// the store's dedup, metrics and error handling are tested for real —
// including the unique (resume_id, content_hash) index and the missing-table
// error (Postgres 42P01).
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

class FakeTable {
  rows: Row[] = [];
  seq = 0;
}

class FakeQuery {
  private filters: ((r: Row) => boolean)[] = [];
  private orderCol: string | null = null;
  private orderAsc = true;
  private limitN: number | null = null;
  private mode: "select" | "insert" | "delete" = "select";
  private insertRows: Row[] = [];
  private wantSingle = false;
  private wantHeadCount = false;

  constructor(
    private table: FakeTable,
    private missingTables: boolean,
    private isAnalyses: boolean = false,
  ) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.mode !== "insert") {
      this.mode = "select";
      if (opts?.head) this.wantHeadCount = true;
    }
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orderCol = col;
    this.orderAsc = opts?.ascending !== false;
    return this;
  }

  limit(n: number) {
    this.limitN = n;
    return this;
  }

  single() {
    this.wantSingle = true;
    return this;
  }

  insert(rows: Row | Row[]) {
    this.mode = "insert";
    this.insertRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  delete() {
    this.mode = "delete";
    return this;
  }

  private matches(r: Row): boolean {
    return this.filters.every((f) => f(r));
  }

  private sorted(rows: Row[]): Row[] {
    if (!this.orderCol) return rows;
    const col = this.orderCol;
    const sorted = [...rows].sort((a, b) => {
      const av = (a[col] as string | number) ?? "";
      const bv = (b[col] as string | number) ?? "";
      return av < bv ? -1 : av > bv ? 1 : 0;
    });
    return this.orderAsc ? sorted : sorted.reverse();
  }

  then(
    resolve: (v: { data: unknown; error: { code?: string; message?: string } | null; count?: number }) => void,
  ) {
    if (this.missingTables) {
      resolve({
        data: null,
        error: { code: "42P01", message: 'relation "public.resumes" does not exist' },
      });
      return;
    }
    if (this.mode === "insert") {
      // Enforce the unique (resume_id, content_hash) index on analyses.
      const inserted: Row[] = [];
      for (const row of this.insertRows) {
        const dup =
          this.isAnalyses &&
          this.table.rows.some(
            (r) => r.resume_id === row.resume_id && r.content_hash === row.content_hash,
          );
        if (dup) {
          resolve({
            data: null,
            error: { code: "23505", message: "duplicate key value violates unique constraint" },
          });
          return;
        }
        const id = `fake-${++idCounter}`;
        const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, ++this.table.seq)).toISOString();
        const full = { ...row, id, created_at: createdAt };
        this.table.rows.push(full);
        inserted.push(full);
      }
      resolve({ data: this.wantSingle ? inserted[0] ?? null : inserted, error: null });
      return;
    }
    if (this.mode === "delete") {
      this.table.rows = this.table.rows.filter((r) => !this.matches(r));
      resolve({ data: null, error: null });
      return;
    }
    let rows = this.table.rows.filter((r) => this.matches(r));
    const total = rows.length;
    rows = this.sorted(rows);
    if (this.limitN !== null) rows = rows.slice(0, this.limitN);
    if (this.wantHeadCount) {
      resolve({ data: [], error: null, count: total });
      return;
    }
    resolve({ data: this.wantSingle ? (rows[0] ?? null) : rows, error: null });
  }
}

// The fake query needs to know which table is "analyses" for the unique
// index check; the flag is passed in the constructor per client instance.
let idCounter = 0;

function createFakeClient(opts: { userId?: string | null; missingTables?: boolean } = {}) {
  const db: Record<string, FakeTable> = { resumes: new FakeTable(), analyses: new FakeTable() };
  const client = {
    auth: {
      getUser: async () =>
        opts.userId
          ? { data: { user: { id: opts.userId } }, error: null }
          : { data: { user: null }, error: { message: "not signed in" } },
    },
    from: (table: string) => new FakeQuery(db[table], opts.missingTables ?? false, table === "analyses"),
  };
  return client as unknown as SupabaseClient;
}

const SAMPLE_TEXT = `Maya Chen
maya@example.com | +1 555 010 2030 | linkedin.com/in/maya-chen
San Francisco, CA

Summary
Product designer with 4 years of experience crafting mobile apps.

Experience
Senior Product Designer, Northwind — 2023 – Present
- Redesigned the checkout flow in Figma, increasing conversion by 22%
- Led weekly design critiques for a team of 6 designers

Product Designer, Brightlab — 2021 – 2023
- Shipped 8 features for a fitness app with 40,000 users

Education
BA in Design, State University — 2021

Skills
Figma, UI Design, UX Design, User Research, Prototyping, HTML, CSS, Accessibility

Projects
Habit Tracker — Designed and prototyped a habit app in Figma; 5,000 downloads in 3 months.

Certifications
Google UX Design Certificate — 2023
`;

const FRONTEND_JD = "We are hiring a Frontend Developer. You must know React, TypeScript, JavaScript, and Tailwind CSS.";
const DATA_JD = "We are hiring a Data Analyst. You must know Python, SQL, Tableau, and Statistics.";

async function analyzeSample() {
  const outcome = analyzeResume(SAMPLE_TEXT, { filename: "maya.txt" });
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) throw new Error("sample must analyze");
  return outcome.analysis;
}

describe("sha256Hex and content hashing", () => {
  it("is real SHA-256 (known vector for 'abc')", async () => {
    await expect(sha256Hex("abc")).resolves.toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("is deterministic and changes with the job description", async () => {
    const a = await analysisContentHash(SAMPLE_TEXT, FRONTEND_JD, "frontend");
    const b = await analysisContentHash(SAMPLE_TEXT, FRONTEND_JD, "frontend");
    const c = await analysisContentHash(SAMPLE_TEXT, DATA_JD, "data-analyst");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    const r1 = await resumeContentHash(SAMPLE_TEXT);
    const r2 = await resumeContentHash(SAMPLE_TEXT + " ");
    expect(r1).not.toBe(r2);
  });
});

describe("resume store — dedup and user scoping", () => {
  it("saves a resume once and returns the existing row on re-upload", async () => {
    const client = createFakeClient({ userId: "user-1" });
    const hash = await resumeContentHash(SAMPLE_TEXT);
    const first = await saveResume(
      { filename: "maya.txt", fileType: "txt", fileSize: 100, extractedText: SAMPLE_TEXT, contentHash: hash },
      "user-1",
      client,
    );
    expect(first.created).toBe(true);
    const second = await saveResume(
      { filename: "maya.txt", fileType: "txt", fileSize: 100, extractedText: SAMPLE_TEXT, contentHash: hash },
      "user-1",
      client,
    );
    expect(second.created).toBe(false);
    expect(second.row.id).toBe(first.row.id);
  });

  it("dedups identical re-analysis and creates a new row when the JD changes", async () => {
    const client = createFakeClient({ userId: "user-1" });
    const analysis = await analyzeSample();
    const rHash = await resumeContentHash(SAMPLE_TEXT);
    const { row: resume } = await saveResume(
      { filename: "maya.txt", fileType: "txt", fileSize: 100, extractedText: SAMPLE_TEXT, contentHash: rHash },
      "user-1",
      client,
    );
    const aHash = await analysisContentHash(SAMPLE_TEXT, FRONTEND_JD, "frontend");
    const first = await saveAnalysis(
      { resumeId: resume.id, userId: "user-1", targetRole: "frontend", jobDescription: FRONTEND_JD, contentHash: aHash, analysis },
      client,
    );
    expect(first.deduped).toBe(false);
    const second = await saveAnalysis(
      { resumeId: resume.id, userId: "user-1", targetRole: "frontend", jobDescription: FRONTEND_JD, contentHash: aHash, analysis },
      client,
    );
    expect(second.deduped).toBe(true);
    expect(second.row.id).toBe(first.row.id);
    const changed = await saveAnalysis(
      {
        resumeId: resume.id,
        userId: "user-1",
        targetRole: "data-analyst",
        jobDescription: DATA_JD,
        contentHash: await analysisContentHash(SAMPLE_TEXT, DATA_JD, "data-analyst"),
        analysis,
      },
      client,
    );
    expect(changed.deduped).toBe(false);
    expect(changed.row.id).not.toBe(first.row.id);
  });

  it("isolates users — one user cannot see another's resumes", async () => {
    const client = createFakeClient({ userId: "user-1" });
    const hash = await resumeContentHash(SAMPLE_TEXT);
    await saveResume(
      { filename: "maya.txt", fileType: "txt", fileSize: 100, extractedText: SAMPLE_TEXT, contentHash: hash },
      "user-1",
      client,
    );
    await expect(listUserResumes("user-1", client)).resolves.toHaveLength(1);
    await expect(listUserResumes("user-2", client)).resolves.toHaveLength(0);
    await expect(getDashboardMetrics("user-2", client)).resolves.toEqual({
      ...EMPTY_METRICS,
      resumeCount: 0,
    });
  });

  it("derives dashboard metrics from real rows (counts, latest, average, improvement)", async () => {
    const client = createFakeClient({ userId: "user-1" });
    const analysis = await analyzeSample();
    const rHash = await resumeContentHash(SAMPLE_TEXT);
    const { row: resume } = await saveResume(
      { filename: "maya.txt", fileType: "txt", fileSize: 100, extractedText: SAMPLE_TEXT, contentHash: rHash },
      "user-1",
      client,
    );
    await saveAnalysis(
      { resumeId: resume.id, userId: "user-1", targetRole: null, jobDescription: "", contentHash: await analysisContentHash(SAMPLE_TEXT, "", null), analysis },
      client,
    );
    const weaker = { ...analysis, overall: Math.max(0, analysis.overall - 12) };
    await saveAnalysis(
      { resumeId: resume.id, userId: "user-1", targetRole: "frontend", jobDescription: FRONTEND_JD, contentHash: await analysisContentHash(SAMPLE_TEXT, FRONTEND_JD, "frontend"), analysis: weaker },
      client,
    );
    const metrics = await getDashboardMetrics("user-1", client);
    expect(metrics.resumeCount).toBe(1);
    expect(metrics.analysisCount).toBe(2);
    expect(metrics.latestScore).toBe(weaker.overall);
    expect(metrics.averageScore).toBe(Math.round((analysis.overall + weaker.overall) / 2));
    expect(metrics.improvement).toBe(weaker.overall - analysis.overall);
    expect(metrics.skillsScore).toBe(weaker.dimensions.keywords);
  });

  it("returns empty metrics when the user has no data", async () => {
    const client = createFakeClient({ userId: "user-1" });
    await expect(getDashboardMetrics("user-1", client)).resolves.toEqual(EMPTY_METRICS);
  });

  it("reconstructs the latest analysis identically from stored text", async () => {
    const client = createFakeClient({ userId: "user-1" });
    const analysis = await analyzeSample();
    const rHash = await resumeContentHash(SAMPLE_TEXT);
    const { row: resume } = await saveResume(
      { filename: "maya.txt", fileType: "txt", fileSize: 100, extractedText: SAMPLE_TEXT, contentHash: rHash },
      "user-1",
      client,
    );
    await saveAnalysis(
      { resumeId: resume.id, userId: "user-1", targetRole: null, jobDescription: "", contentHash: await analysisContentHash(SAMPLE_TEXT, "", null), analysis },
      client,
    );
    const latest = await loadLatestAnalysis("user-1", client);
    expect(latest).not.toBeNull();
    expect(latest?.analysis.overall).toBe(analysis.overall);
    expect(latest?.analysis).toEqual(analysis);
    expect(latest?.resume.id).toBe(resume.id);
  });

  it("reports tables-missing when the migration has not been applied", async () => {
    const client = createFakeClient({ userId: "user-1", missingTables: true });
    await expect(detectStoreStatus(client)).resolves.toBe("tables-missing");
    await expect(getDashboardMetrics("user-1", client)).rejects.toThrow(ResumeStoreError);
    await expect(getDashboardMetrics("user-1", client)).rejects.toThrow(/not set up/);
  });

  it("requires a signed-in user", async () => {
    const client = createFakeClient({ userId: null });
    await expect(getCurrentUserId(client)).rejects.toThrow(ResumeStoreError);
  });
});
