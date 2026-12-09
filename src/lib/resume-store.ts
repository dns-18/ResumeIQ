// Supabase persistence for resumes and analyses.
//
// Every row is owned by one authenticated user (user_id) and every query
// filters by that id; the database also enforces it with row-level security
// (see supabase/migrations/001_resumes_analyses.sql). Until the migration
// has been applied, calls fail with a typed "tables-missing" error and the
// UI degrades honestly to session-only analysis — it never fabricates
// numbers.
//
// Content hashing (SHA-256 of extracted text + job description + role) is
// what makes re-analysis safe: analyzing identical content against the
// identical job description returns the existing analysis row instead of
// inserting a duplicate; changed content or a changed job description
// creates a new row (enforced by a unique index too, for races).

import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { analyzeResume, type AtsAnalysis, type AtsInsight } from "./ats-analyzer";

export type StoreStatus = "ready" | "not-configured" | "tables-missing" | "unavailable";

export type StoreErrorKind =
  | "not-configured"
  | "tables-missing"
  | "unauthenticated"
  | "db-error"
  | "hash-unavailable";

/** An error with a message that is safe to show to the user as-is. */
export class ResumeStoreError extends Error {
  readonly kind: StoreErrorKind;
  constructor(message: string, kind: StoreErrorKind) {
    super(message);
    this.name = "ResumeStoreError";
    this.kind = kind;
  }
}

export interface ResumeRow {
  id: string;
  user_id: string;
  filename: string;
  file_type: string;
  file_size: number;
  content_hash: string;
  extracted_text: string;
  created_at: string;
}

export interface AnalysisRow {
  id: string;
  resume_id: string;
  user_id: string;
  target_role: string | null;
  job_description: string;
  content_hash: string;
  overall_score: number;
  category_scores: Record<string, number>;
  insights: AtsInsight[];
  missing_keywords: string[];
  created_at: string;
}

export interface ResumeWithLatest extends ResumeRow {
  latestAnalysis: AnalysisRow | null;
  analysisCount: number;
}

export interface DashboardMetrics {
  resumeCount: number;
  analysisCount: number;
  /** Latest completed analysis score, or null when no analysis exists. */
  latestScore: number | null;
  /** Mean of all completed analysis scores, or null when none exist. */
  averageScore: number | null;
  /** Latest analysis keyword score, or null. */
  skillsScore: number | null;
  /** Latest analysis experience score, or null. */
  experienceScore: number | null;
  /** Latest analysis formatting score, or null. */
  formattingScore: number | null;
  /** Latest score minus the previous score, or null with fewer than 2 analyses. */
  improvement: number | null;
  lastAnalyzedAt: string | null;
}

export const EMPTY_METRICS: DashboardMetrics = {
  resumeCount: 0,
  analysisCount: 0,
  latestScore: null,
  averageScore: null,
  skillsScore: null,
  experienceScore: null,
  formattingScore: null,
  improvement: null,
  lastAnalyzedAt: null,
};

type Client = SupabaseClient;

function clientOrThrow(client?: Client | null): Client {
  const c = client ?? supabase;
  if (!c) {
    throw new ResumeStoreError(
      "Supabase is not configured for this build, so nothing can be saved.",
      "not-configured",
    );
  }
  return c;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  return (
    !!error &&
    (error.code === "42P01" || /relation .* does not exist/i.test(error.message ?? ""))
  );
}

function toStoreError(error: { code?: string; message?: string } | null, fallback: string): ResumeStoreError {
  if (isMissingTableError(error)) {
    return new ResumeStoreError(
      "The database tables for resumes are not set up yet. Your analysis still runs, but it is not saved.",
      "tables-missing",
    );
  }
  return new ResumeStoreError(
    error?.message ? `Database error: ${error.message}` : fallback,
    "db-error",
  );
}

/** SHA-256 hex of a string. Runs in the browser (secure context) and in Node. */
export async function sha256Hex(input: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new ResumeStoreError(
      "Content hashing is unavailable in this browser, so this analysis cannot be saved.",
      "hash-unavailable",
    );
  }
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Identity of a resume file: its extracted text. */
export function resumeContentHash(extractedText: string): Promise<string> {
  return sha256Hex(extractedText);
}

/** Identity of one analysis: text + job description + target role. */
export function analysisContentHash(
  extractedText: string,
  jobDescription: string,
  targetRole: string | null,
): Promise<string> {
  return sha256Hex(`${extractedText}\n---\n${jobDescription}\n---\n${targetRole ?? ""}`);
}

export async function getCurrentUserId(client?: Client | null): Promise<string> {
  const c = clientOrThrow(client);
  const { data, error } = await c.auth.getUser();
  if (error || !data.user) {
    throw new ResumeStoreError("You are not signed in.", "unauthenticated");
  }
  return data.user.id;
}

/** Probe whether the resumes tables exist and are reachable. */
export async function detectStoreStatus(client?: Client | null): Promise<StoreStatus> {
  // An explicitly passed client (tests) is used as-is; otherwise the real
  // client is required — an unconfigured build reports "not-configured".
  const c = client ?? supabase;
  if (!c) return "not-configured";
  const { error } = await c.from("resumes").select("id", { count: "exact", head: true }).limit(1);
  if (error) {
    if (isMissingTableError(error)) return "tables-missing";
    return "unavailable";
  }
  return "ready";
}

export async function saveResume(
  input: { filename: string; fileType: string; fileSize: number; extractedText: string; contentHash: string },
  userId: string,
  client?: Client | null,
): Promise<{ row: ResumeRow; created: boolean }> {
  const c = clientOrThrow(client);
  const { data: existing, error: selErr } = await c
    .from("resumes")
    .select("*")
    .eq("user_id", userId)
    .eq("content_hash", input.contentHash)
    .limit(1);
  if (selErr) throw toStoreError(selErr, "Could not check for an existing copy of this resume.");
  if (existing && existing.length > 0) {
    return { row: existing[0] as ResumeRow, created: false };
  }
  const { data, error } = await c
    .from("resumes")
    .insert({
      user_id: userId,
      filename: input.filename,
      file_type: input.fileType,
      file_size: input.fileSize,
      content_hash: input.contentHash,
      extracted_text: input.extractedText,
    })
    .select()
    .single();
  if (error) throw toStoreError(error, "Could not save this resume.");
  return { row: data as ResumeRow, created: true };
}

/** Insert a copy of a resume as a new row (the Versions "duplicate" action). */
export async function duplicateResume(
  resumeId: string,
  userId: string,
  client?: Client | null,
): Promise<ResumeRow> {
  const c = clientOrThrow(client);
  const { data: rows, error: selErr } = await c
    .from("resumes")
    .select("*")
    .eq("id", resumeId)
    .eq("user_id", userId)
    .limit(1);
  if (selErr) throw toStoreError(selErr, "Could not find that resume.");
  if (!rows || rows.length === 0) {
    throw new ResumeStoreError("That resume no longer exists.", "db-error");
  }
  const src = rows[0] as ResumeRow;
  const { data, error } = await c
    .from("resumes")
    .insert({
      user_id: userId,
      filename: `${src.filename} (copy)`,
      file_type: src.file_type,
      file_size: src.file_size,
      content_hash: src.content_hash,
      extracted_text: src.extracted_text,
    })
    .select()
    .single();
  if (error) throw toStoreError(error, "Could not duplicate that resume.");
  return data as ResumeRow;
}

export async function saveAnalysis(
  input: {
    resumeId: string;
    userId: string;
    targetRole: string | null;
    jobDescription: string;
    contentHash: string;
    analysis: AtsAnalysis;
  },
  client?: Client | null,
): Promise<{ row: AnalysisRow; deduped: boolean }> {
  const c = clientOrThrow(client);
  const { data: existing, error: selErr } = await c
    .from("analyses")
    .select("*")
    .eq("resume_id", input.resumeId)
    .eq("content_hash", input.contentHash)
    .limit(1);
  if (selErr) throw toStoreError(selErr, "Could not check for an existing analysis.");
  if (existing && existing.length > 0) {
    return { row: existing[0] as AnalysisRow, deduped: true };
  }
  const { data, error } = await c
    .from("analyses")
    .insert({
      resume_id: input.resumeId,
      user_id: input.userId,
      target_role: input.targetRole,
      job_description: input.jobDescription,
      content_hash: input.contentHash,
      overall_score: input.analysis.overall,
      category_scores: input.analysis.dimensions,
      insights: input.analysis.insights,
      missing_keywords: input.analysis.missingKeywords,
    })
    .select()
    .single();
  if (error) {
    if (error.code === "23505") {
      // A concurrent identical insert won the race — return its row.
      const { data: raced } = await c
        .from("analyses")
        .select("*")
        .eq("resume_id", input.resumeId)
        .eq("content_hash", input.contentHash)
        .limit(1);
      if (raced && raced.length > 0) return { row: raced[0] as AnalysisRow, deduped: true };
    }
    throw toStoreError(error, "Could not save this analysis.");
  }
  return { row: data as AnalysisRow, deduped: false };
}

export async function listUserResumes(
  userId: string,
  client?: Client | null,
): Promise<ResumeWithLatest[]> {
  const c = clientOrThrow(client);
  const { data: resumes, error: resErr } = await c
    .from("resumes")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (resErr) throw toStoreError(resErr, "Could not load your resumes.");
  const { data: analyses, error: anErr } = await c
    .from("analyses")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (anErr) throw toStoreError(anErr, "Could not load your analyses.");
  const byResume = new Map<string, AnalysisRow[]>();
  for (const a of (analyses ?? []) as AnalysisRow[]) {
    const list = byResume.get(a.resume_id) ?? [];
    list.push(a);
    byResume.set(a.resume_id, list);
  }
  return ((resumes ?? []) as ResumeRow[]).map((r) => {
    const list = byResume.get(r.id) ?? [];
    return { ...r, latestAnalysis: list[0] ?? null, analysisCount: list.length };
  });
}

export async function listUserAnalyses(
  userId: string,
  resumeId?: string,
  client?: Client | null,
): Promise<AnalysisRow[]> {
  const c = clientOrThrow(client);
  let q = c.from("analyses").select("*").eq("user_id", userId);
  if (resumeId) q = q.eq("resume_id", resumeId);
  const { data, error } = await q.order("created_at", { ascending: false });
  if (error) throw toStoreError(error, "Could not load your analyses.");
  return (data ?? []) as AnalysisRow[];
}

/** Every metric below comes from the user's own database rows — never a constant. */
export async function getDashboardMetrics(
  userId: string,
  client?: Client | null,
): Promise<DashboardMetrics> {
  const c = clientOrThrow(client);
  const { data: analyses, error: anErr } = await c
    .from("analyses")
    .select("overall_score, category_scores, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (anErr) throw toStoreError(anErr, "Could not load your analysis history.");
  const { count, error: resErr } = await c
    .from("resumes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (resErr) throw toStoreError(resErr, "Could not count your resumes.");

  const list = (analyses ?? []) as { overall_score: number; category_scores: Record<string, number>; created_at: string }[];
  if (list.length === 0) {
    return { ...EMPTY_METRICS, resumeCount: count ?? 0 };
  }
  const latest = list[0];
  const previous = list[1];
  const averageScore = Math.round(
    list.reduce((acc, a) => acc + a.overall_score, 0) / list.length,
  );
  return {
    resumeCount: count ?? 0,
    analysisCount: list.length,
    latestScore: latest.overall_score,
    averageScore,
    skillsScore: latest.category_scores?.keywords ?? null,
    experienceScore: latest.category_scores?.experience ?? null,
    formattingScore: latest.category_scores?.formatting ?? null,
    improvement: previous ? latest.overall_score - previous.overall_score : null,
    lastAnalyzedAt: latest.created_at,
  };
}

export async function deleteResume(
  resumeId: string,
  userId: string,
  client?: Client | null,
): Promise<void> {
  const c = clientOrThrow(client);
  const { error } = await c.from("resumes").delete().eq("id", resumeId).eq("user_id", userId);
  if (error) throw toStoreError(error, "Could not delete that resume.");
}

export interface LatestAnalysisResult {
  analysis: AtsAnalysis;
  row: AnalysisRow;
  resume: ResumeRow;
}

/**
 * The latest completed analysis for a user, fully reconstructed by re-running
 * the deterministic analyzer on the stored extracted text. Because scoring
 * is deterministic, the rebuilt result is identical to the original — and
 * no duplicate data is stored to achieve it. Returns null when the user has
 * no saved analyses or the stored text can no longer be scored.
 */
export async function loadLatestAnalysis(
  userId: string,
  client?: Client | null,
): Promise<LatestAnalysisResult | null> {
  const analyses = await listUserAnalyses(userId, undefined, client);
  if (analyses.length === 0) return null;
  const latest = analyses[0];
  const resumes = await listUserResumes(userId, client);
  const resume = resumes.find((r) => r.id === latest.resume_id);
  if (!resume) return null;
  const outcome = analyzeResume(resume.extracted_text, {
    filename: resume.filename,
    jobDescription: latest.job_description,
    targetRole: latest.target_role ?? undefined,
  });
  if (!outcome.ok) return null;
  return { analysis: outcome.analysis, row: latest, resume };
}
