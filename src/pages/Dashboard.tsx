import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Radar, RadarChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis,
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid
} from "recharts";
import {
  Target, Sparkles, CheckCircle2, AlertTriangle,
  FileText, Brain, ArrowUpRight, Download, Lightbulb
} from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Reveal } from "@/components/app/Reveal";
import { SectionCard } from "@/components/app/SectionCard";
import { ScoreRing } from "@/components/ScoreRing";
import { UploadZone, type ResumeUploadResult } from "@/components/UploadZone";
import { CopilotPanel } from "@/components/CopilotPanel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "react-router-dom";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useAuth } from "@/components/auth/auth-context";
import { canAccess, useSubscription } from "@/lib/subscription";
import { LockedFeature, UpgradePrompt } from "@/components/subscription/UpgradePrompt";
import {
  TARGET_ROLES,
  type AtsAnalysis,
  type AtsDimensions,
  type CategoryKey,
} from "@/lib/ats-analyzer";
import {
  EMPTY_METRICS,
  ResumeStoreError,
  analysisContentHash,
  detectStoreStatus,
  getCurrentUserId,
  getDashboardMetrics,
  loadLatestAnalysis,
  resumeContentHash,
  saveAnalysis,
  saveResume,
  type DashboardMetrics,
  type StoreStatus,
} from "@/lib/resume-store";

/** Persona words for the strongest dimensions of a real analysis. */
const DNA_LABELS: Record<CategoryKey, string> = {
  keywords: "Keyword-Rich",
  experience: "Experienced",
  education: "Well-Qualified",
  projects: "Project-Driven",
  formatting: "Well-Formatted",
  sections: "Complete",
  contact: "Reachable",
};

const RADAR_AXES: { key: CategoryKey; axis: string }[] = [
  { key: "keywords", axis: "Keywords" },
  { key: "experience", axis: "Experience" },
  { key: "education", axis: "Education" },
  { key: "projects", axis: "Projects" },
  { key: "formatting", axis: "Formatting" },
  { key: "sections", axis: "Sections" },
  { key: "contact", axis: "Contact" },
];

type SaveNote = "saved" | "deduped" | "session-only" | "save-failed" | "version-limit" | null;

const SAVE_NOTES: Record<Exclude<SaveNote, null>, string> = {
  saved: "Saved to your history.",
  deduped: "This exact analysis was already saved — showing the saved result.",
  "session-only": "Shown for this session only — it is not saved.",
  "save-failed": "Analysis complete, but saving failed — showing this session only.",
  "version-limit":
    "Free plan keeps 1 resume version — this resume was analyzed but not saved. Upgrade to Career Pro for unlimited versions.",
};

export default function Dashboard() {
  usePageTitle("Dashboard · ResumeIQ");
  const { user } = useAuth();
  // ATS Tuning is a Career Pro feature — the upload form and new analyses
  // are gated on the server-verified subscription (admin bypasses). Past
  // results stay readable; the database trigger enforces the version cap
  // on the save path even if the UI gate is bypassed.
  const { sub } = useSubscription();
  const atsAllowed = canAccess("ats_tuning", sub);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeFeature, setUpgradeFeature] = useState<"ats_tuning" | "multi_version">("ats_tuning");

  // The current analysis: from this session's upload, or the user's latest
  // saved analysis restored on load. Null until a real resume has been
  // uploaded and scored — nothing on this page renders a score before that.
  const [result, setResult] = useState<AtsAnalysis | null>(null);
  const [jobDescription, setJobDescription] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [storeStatus, setStoreStatus] = useState<StoreStatus>("not-configured");
  const [storeLoading, setStoreLoading] = useState(true);
  const [metrics, setMetrics] = useState<DashboardMetrics>(EMPTY_METRICS);
  const [saveNote, setSaveNote] = useState<SaveNote>(null);

  // Load the user's saved history on mount: metrics + latest analysis.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const status = await detectStoreStatus();
      if (cancelled) return;
      setStoreStatus(status);
      if (status !== "ready" || !user) {
        setStoreLoading(false);
        return;
      }
      try {
        const [m, latest] = await Promise.all([
          getDashboardMetrics(user.id),
          loadLatestAnalysis(user.id),
        ]);
        if (cancelled) return;
        setMetrics(m);
        if (latest) setResult(latest.analysis);
      } catch (e) {
        if (cancelled) return;
        // History is unavailable — the page still works session-only.
        if (e instanceof ResumeStoreError && e.kind === "tables-missing") {
          setStoreStatus("tables-missing");
        } else {
          setStoreStatus("unavailable");
        }
      } finally {
        if (!cancelled) setStoreLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleUploadComplete = useCallback(
    async (upload: ResumeUploadResult) => {
      setResult(upload.analysis);
      setSaveNote(null);
      if (storeStatus !== "ready" || !user) {
        setSaveNote("session-only");
        return;
      }
      try {
        const userId = await getCurrentUserId();
        const rHash = await resumeContentHash(upload.extractedText);
        const { row: resume } = await saveResume(
          {
            filename: upload.filename,
            fileType: upload.fileType,
            fileSize: upload.fileSize,
            extractedText: upload.extractedText,
            contentHash: rHash,
          },
          userId,
        );
        const aHash = await analysisContentHash(
          upload.extractedText,
          upload.jobDescription,
          upload.targetRole,
        );
        const { deduped } = await saveAnalysis(
          {
            resumeId: resume.id,
            userId,
            targetRole: upload.targetRole,
            jobDescription: upload.jobDescription,
            contentHash: aHash,
            analysis: upload.analysis,
          },
        );
        setSaveNote(deduped ? "deduped" : "saved");
        setMetrics(await getDashboardMetrics(userId));
      } catch (e) {
        // The analysis itself succeeded — only saving failed. A Free-plan
        // version cap is enforced by a database trigger and surfaces here.
        if (e instanceof Error && /RESUME_VERSION_LIMIT/.test(e.message)) {
          setSaveNote("version-limit");
          setUpgradeFeature("multi_version");
          setUpgradeOpen(true);
        } else {
          setSaveNote("save-failed");
        }
      }
    },
    [storeStatus, user],
  );

  const analyzed = result !== null;

  // Metrics shown in the strip: database values when the store is ready,
  // otherwise this session's real result, otherwise honest zeros.
  const display: DashboardMetrics =
    storeStatus === "ready"
      ? metrics
      : result
        ? {
            resumeCount: metrics.resumeCount,
            analysisCount: metrics.analysisCount,
            latestScore: result.overall,
            averageScore: result.overall,
            skillsScore: result.dimensions.keywords,
            experienceScore: result.dimensions.experience,
            formattingScore: result.dimensions.formatting,
            improvement: null,
            lastAnalyzedAt: null,
          }
        : EMPTY_METRICS;

  const radarData = result ? RADAR_AXES.map(({ key, axis }) => ({ axis, v: result.dimensions[key] })) : [];
  const atsBars = result ? result.atsEstimates.map((e) => ({ name: e.engine, score: e.score })) : [];
  const dnaTitle = result
    ? (Object.entries(result.dimensions) as [CategoryKey, number][])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([key]) => DNA_LABELS[key])
        .join(" · ")
    : "";
  const roleLabel = result?.targetRole
    ? (TARGET_ROLES.find((r) => r.id === result.targetRole)?.label ?? result.targetRole)
    : null;

  const metricTiles: { label: string; value: string; hint: string }[] = [
    { label: "ATS Score", value: String(display.latestScore ?? 0), hint: "Latest analysis" },
    { label: "Skills Match", value: String(display.skillsScore ?? 0), hint: "Keyword score" },
    { label: "Experience", value: String(display.experienceScore ?? 0), hint: "Experience score" },
    { label: "Formatting", value: String(display.formattingScore ?? 0), hint: "Formatting score" },
    { label: "Resumes", value: String(display.resumeCount), hint: "Uploaded" },
    { label: "Analyses", value: String(display.analysisCount), hint: "Completed" },
    { label: "Average Score", value: String(display.averageScore ?? 0), hint: "All analyses" },
    {
      label: "Improvement",
      value:
        display.improvement === null
          ? "—"
          : `${display.improvement > 0 ? "+" : ""}${display.improvement}`,
      hint: "vs previous analysis",
    },
  ];

  const statusLine = storeLoading
    ? "Loading your history…"
    : storeStatus === "ready"
      ? display.lastAnalyzedAt
        ? `From your saved history · last analysis ${new Date(display.lastAnalyzedAt).toLocaleDateString()}`
        : "From your saved history."
      : storeStatus === "tables-missing"
        ? "History isn't saved yet — the database tables aren't set up. Analyses still run and show for this session."
        : storeStatus === "not-configured"
          ? "History isn't available — Supabase isn't configured in this build."
          : "Couldn't reach your history right now — showing this session only.";

  return (
    <div className="min-h-screen text-foreground">
      <main className="mx-auto max-w-7xl px-4 pt-8 pb-28 md:py-8 space-y-6">
        {/* Header */}
        <Reveal>
          <PageHeader
            eyebrow="Workspace"
            title="AI Analysis Dashboard"
            actions={
              <>
                <Button variant="outline" className="flex-1 sm:flex-none"><Download className="h-4 w-4 mr-2" />Export PDF</Button>
                <Button
                  className="flex-1 sm:flex-none"
                  onClick={() => {
                    if (!atsAllowed) {
                      setUpgradeFeature("ats_tuning");
                      setUpgradeOpen(true);
                      return;
                    }
                    setResult(null);
                  }}
                >
                  <Sparkles className="h-4 w-4 mr-2" />New analysis
                </Button>
              </>
            }
          />
        </Reveal>

        {/* Metrics strip — real values from the database, honest zeros until data exists */}
        <Reveal delay={0.05}>
          <SectionCard>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {metricTiles.map((t) => (
                <div key={t.label} className="rounded-2xl bg-white/5 p-3 sm:p-4">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-white/45">{t.label}</div>
                  <div className="text-2xl sm:text-3xl font-bold text-white mt-1">{t.value}</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{t.hint}</div>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              {analyzed || display.analysisCount > 0
                ? statusLine
                : "Upload a resume to see your ATS score. Every number above starts at 0 until a real analysis exists."}
              {saveNote && ` ${SAVE_NOTES[saveNote]}`}
            </p>
          </SectionCard>
        </Reveal>

        {!analyzed || !result ? (
          <Reveal delay={0.05}>
            <LockedFeature feature="ats_tuning" sub={sub}>
              <SectionCard className="p-4 sm:p-8">
              <div className="mb-5 text-left space-y-4">
                <div>
                  <label htmlFor="target-role" className="text-xs uppercase tracking-[0.28em] text-muted-foreground">
                    Target role (optional)
                  </label>
                  <select
                    id="target-role"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    className="mt-2 w-full rounded-full border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white outline-none focus:border-white/30"
                  >
                    <option value="" className="bg-zinc-900">No specific role — general assessment</option>
                    {TARGET_ROLES.map((r) => (
                      <option key={r.id} value={r.id} className="bg-zinc-900">{r.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="job-description" className="text-xs uppercase tracking-[0.28em] text-muted-foreground">
                    Paste a job description (optional)
                  </label>
                  <Textarea
                    id="job-description"
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                    placeholder="Paste the job description here to score this resume against that specific role. Leave it blank for a general check."
                    className="mt-2 min-h-[110px]"
                  />
                </div>
              </div>
              <UploadZone
                jobDescription={jobDescription}
                targetRole={targetRole || undefined}
                onComplete={(r) => void handleUploadComplete(r)}
              />
              </SectionCard>
            </LockedFeature>
          </Reveal>
        ) : (
          <>
            {/* Top grid */}
            <Reveal>
            <div className="grid lg:grid-cols-3 gap-4">
              <SectionCard className="lg:col-span-1 flex flex-col items-center justify-center">
                <ScoreRing score={result.overall} />
                <div className="mt-4 text-center">
                  <div className="text-sm text-muted-foreground">Overall ATS compatibility</div>
                  <div className="mt-2 text-sm font-medium truncate max-w-[220px]">{result.filename}</div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {result.wordCount} words · about {result.pageEstimate} page{result.pageEstimate === 1 ? "" : "s"}
                  </div>
                  <div className="mt-2">
                    {result.isJobSpecific ? (
                      <Badge>Job-specific match{roleLabel ? ` · ${roleLabel}` : ""}</Badge>
                    ) : (
                      <Badge>General assessment{roleLabel ? ` · ${roleLabel} profile` : ""}</Badge>
                    )}
                  </div>
                </div>
              </SectionCard>

              <SectionCard className="lg:col-span-2">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <div className="text-xs uppercase tracking-[0.28em] text-white/45">Resume Personality DNA</div>
                    <h3 className="text-xl font-semibold mt-1">{dnaTitle}</h3>
                  </div>
                  <Badge>DNA</Badge>
                </div>
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData}>
                      <PolarGrid stroke="hsl(var(--border))" />
                      <PolarAngleAxis dataKey="axis" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} />
                      <PolarRadiusAxis tick={false} axisLine={false} />
                      <Radar dataKey="v" stroke="hsl(0 0% 100% / 0.9)" fill="hsl(0 0% 100%)" fillOpacity={0.15} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </SectionCard>
            </div>
            </Reveal>

            {/* Score breakdown — every point explained */}
            <Reveal delay={0.05}>
              <SectionCard>
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-xl font-semibold">Score breakdown</h3>
                  <span className="text-xs text-muted-foreground">Final score = sum of (category score × weight)</span>
                </div>
                <p className="text-xs text-muted-foreground mb-4">
                  Each category is scored 0–100, then weighted. The points below add up to the overall score of {result.overall}.
                </p>
                <div className="space-y-4">
                  {result.breakdown.map((b) => (
                    <div key={b.key} className="rounded-2xl bg-white/5 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold">{b.label}</div>
                        <div className="text-sm text-muted-foreground">
                          <span className="text-white font-semibold">{b.points}</span> / {b.maxPoints} points
                          <span className="text-white/45"> · weight {b.weight}% · score {b.score}/100</span>
                        </div>
                      </div>
                      <div className="h-1.5 mt-2 rounded-full bg-white/10 overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${b.score}%` }}
                          transition={{ duration: 0.8 }}
                          className="h-full bg-white"
                        />
                      </div>
                      <p className="text-xs text-muted-foreground mt-2">{b.criteria}</p>
                      {b.deductions.map((d, i) => (
                        <p key={i} className="text-xs text-amber-200/90 mt-1">− {d}</p>
                      ))}
                      {b.suggestions.map((s, i) => (
                        <p key={i} className="text-xs text-white/70 mt-1">→ {s}</p>
                      ))}
                    </div>
                  ))}
                </div>
              </SectionCard>
            </Reveal>

            {/* Insights + ATS bars */}
            <Reveal delay={0.05}>
            <div className="grid lg:grid-cols-3 gap-4">
              <SectionCard className="lg:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-semibold flex items-center gap-2"><Sparkles className="h-5 w-5 text-white" />ATS Battlefield</h3>
                  <span className="text-xs text-muted-foreground">Estimated compatibility</span>
                </div>
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={atsBars}>
                      <defs>
                        <linearGradient id="bar-grad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="hsl(0 0% 100% / 0.9)" />
                          <stop offset="100%" stopColor="hsl(0 0% 100% / 0.25)" />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ background: "hsl(220 18% 8%)", border: "1px solid hsl(0 0% 100% / 0.12)", borderRadius: 12 }} />
                      <Bar dataKey="score" fill="url(#bar-grad)" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  Estimates from your resume&apos;s dimension scores — Workday, Greenhouse, Lever, Taleo and iCIMS don&apos;t publish exact scoring formulas, so these are approximations, not their real scores.
                </p>
              </SectionCard>

              <SectionCard>
                <h3 className="text-xl font-semibold flex items-center gap-2 mb-4"><Brain className="h-5 w-5 text-white" />Resume Insights</h3>
                <div className="space-y-2.5">
                  {result.insights.map((i, idx) => {
                    const Icon = i.type === "win" ? CheckCircle2 : AlertTriangle;
                    return (
                      <motion.div
                        key={idx}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.08 }}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/5"
                      >
                        <Icon className={`h-4 w-4 mt-0.5 ${i.type === "win" ? "text-neon-lime" : "text-neon-amber"}`} />
                        <span className="text-sm">{i.text}</span>
                      </motion.div>
                    );
                  })}
                </div>
              </SectionCard>
            </div>
            </Reveal>

            {/* Job match + recommendations */}
            <Reveal delay={0.05}>
              <SectionCard>
                <h3 className="text-xl font-semibold flex items-center gap-2 mb-1">
                  <Lightbulb className="h-5 w-5 text-white" />
                  {result.isJobSpecific ? "Job-specific match" : "General assessment"}
                </h3>
                <p className="text-xs text-muted-foreground mb-4">
                  {result.isJobSpecific
                    ? "Scored against the pasted job description. Matched terms are quoted from the description; missing terms are the ones the description asks for and this resume does not show."
                    : "No job description was pasted, so this is a general resume-quality and ATS-readiness assessment — not a job-specific match. Paste a job description above to get a job-specific report."}
                </p>
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs uppercase tracking-[0.18em] text-white/45 mb-2">
                      Matched keywords ({result.matchedKeywords.length})
                    </div>
                    {result.matchedKeywords.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {result.matchedKeywords.map((k) => (
                          <span key={k} className="text-xs px-2.5 py-1 rounded-full bg-white/10 text-white">{k}</span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No keywords matched.</p>
                    )}
                    <div className="text-xs uppercase tracking-[0.18em] text-white/45 mt-4 mb-2">
                      Matched skills ({result.matchedSkills.length})
                    </div>
                    {result.matchedSkills.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {result.matchedSkills.map((k) => (
                          <span key={k} className="text-xs px-2.5 py-1 rounded-full bg-white/10 text-white">{k}</span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No skills matched.</p>
                    )}
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-[0.18em] text-white/45 mb-2">
                      Missing keywords ({result.missingKeywords.length})
                    </div>
                    {result.missingKeywords.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {result.missingKeywords.map((k) => (
                          <span key={k} className="text-xs px-2.5 py-1 rounded-full bg-amber-400/10 text-amber-200">{k}</span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">Nothing missing — every required term was found.</p>
                    )}
                    <div className="text-xs uppercase tracking-[0.18em] text-white/45 mt-4 mb-2">
                      Missing skills ({result.missingSkills.length})
                    </div>
                    {result.missingSkills.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {result.missingSkills.map((k) => (
                          <span key={k} className="text-xs px-2.5 py-1 rounded-full bg-amber-400/10 text-amber-200">{k}</span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No skills missing.</p>
                    )}
                  </div>
                </div>
                <div className="mt-5">
                  <div className="text-xs uppercase tracking-[0.18em] text-white/45 mb-2">
                    Experience relevance — {result.dimensions.experience}/100
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {result.dimensions.experience >= 70
                      ? "Experience reads as relevant: dated roles with quantified results."
                      : result.dimensions.experience >= 40
                        ? "Experience is partly relevant — add dates and quantified results to the roles that match this job."
                        : "Experience reads as thin or unclear for this role — add dated roles with concrete responsibilities and results."}
                  </p>
                </div>
                <div className="mt-5">
                  <div className="text-xs uppercase tracking-[0.18em] text-white/45 mb-2">Recommendations</div>
                  {result.recommendations.length > 0 ? (
                    <ul className="space-y-2.5">
                      {result.recommendations.map((r, i) => (
                        <li key={i} className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/5">
                          <Lightbulb className="h-4 w-4 mt-0.5 text-white shrink-0" />
                          <span className="text-sm">
                            {r.text}
                            <span className="block text-xs text-muted-foreground mt-0.5">Why: {r.evidence}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">No major weaknesses found — this resume covers the checks above.</p>
                  )}
                </div>
              </SectionCard>
            </Reveal>

            {/* Interview predictor */}
            <Reveal delay={0.1}>
              <SectionCard>
                <h3 className="text-xl font-semibold flex items-center gap-2 mb-1"><Target className="h-5 w-5 text-white" />Interview Predictor</h3>
                <p className="text-xs text-muted-foreground mb-4">
                  {result.matchedAgainstJobDescription
                    ? "Callback estimate for the pasted job description"
                    : "Callback estimate for your target role"}
                </p>
                <div className="text-5xl font-bold text-white">{result.interviewEstimate}%</div>
                <div className="h-2 mt-3 rounded-full bg-white/10 overflow-hidden">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${result.interviewEstimate}%` }} transition={{ duration: 1.2 }} className="h-full bg-white" />
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  Rough estimate from your overall score — not a prediction from hiring data.
                </p>
                <div className="mt-4">
                  <Link to="/recruiter-sim" className="inline-flex items-center gap-1 text-white hover:underline text-sm">
                    Run recruiter sim <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              </SectionCard>
            </Reveal>

            <Reveal delay={0.1}>
            <div className="grid md:grid-cols-3 gap-4">
              <Link to="/recruiter-sim"><SectionCard interactive className="cursor-pointer h-full">
                <FileText className="h-6 w-6 text-white mb-2" />
                <div className="font-semibold">Recruiter Simulation</div>
                <p className="text-sm text-muted-foreground mt-1">See the 6-second scan with heatmap & AI commentary.</p>
              </SectionCard></Link>
              <Link to="/dna"><SectionCard interactive className="cursor-pointer h-full">
                <Brain className="h-6 w-6 text-white mb-2" />
                <div className="font-semibold">Resume DNA</div>
                <p className="text-sm text-muted-foreground mt-1">Decode tone, leadership, recruiter perception.</p>
              </SectionCard></Link>
              <Link to="/copilot"><SectionCard interactive className="cursor-pointer h-full">
                <Sparkles className="h-6 w-6 text-white mb-2" />
                <div className="font-semibold">Rewrite Studio</div>
                <p className="text-sm text-muted-foreground mt-1">Inline AI suggestions on every line.</p>
              </SectionCard></Link>
            </div>
            </Reveal>
          </>
        )}
      </main>
      <CopilotPanel />
      <UpgradePrompt feature={upgradeFeature} open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />
    </div>
  );
}
