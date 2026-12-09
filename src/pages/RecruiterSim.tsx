import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, Play, RefreshCw, Sparkles, MessageSquare, Send } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Reveal } from "@/components/app/Reveal";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyAnalysisState } from "@/components/app/EmptyAnalysisState";
import { CopilotPanel } from "@/components/CopilotPanel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScoreRing } from "@/components/ScoreRing";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useLatestAnalysis } from "@/hooks/useLatestAnalysis";
import type { AtsAnalysis, CategoryKey } from "@/lib/ats-analyzer";
import { useSubscription, canAccess } from "@/lib/subscription";
import { LockedFeature } from "@/components/subscription/UpgradePrompt";
import {
  PREP_ROLES,
  PREP_QUESTIONS,
  evaluateAnswer,
  type AnswerEvaluation,
  type PrepRoleId,
} from "@/lib/interview-prep";

// Recruiter Sim — every number on this page comes from the user's latest
// saved analysis. "Attention" is that section's real category score (or a
// defined summary-quality score), "confidence" IS the overall ATS score,
// and each comment is the category's real deduction — never a constant, and
// 0 until a resume has actually been uploaded and scored.

interface SimSection {
  id: string;
  label: string;
  x: string;
  y: string;
  w: string;
  h: string;
  attention: number;
  comment: string;
}

const LAYOUT: Omit<SimSection, "attention" | "comment">[] = [
  { id: "header", label: "Header", x: "10%", y: "8%", w: "80%", h: "14%" },
  { id: "summary", label: "Summary", x: "10%", y: "26%", w: "80%", h: "14%" },
  { id: "exp", label: "Experience", x: "10%", y: "44%", w: "80%", h: "30%" },
  { id: "edu", label: "Education", x: "10%", y: "78%", w: "45%", h: "10%" },
  { id: "skills", label: "Skills", x: "58%", y: "78%", w: "32%", h: "10%" },
];

/** First deduction for a category, or undefined when the category is clean. */
function deduction(analysis: AtsAnalysis, key: CategoryKey): string | undefined {
  return analysis.breakdown.find((b) => b.key === key)?.deductions[0];
}

/** Summary attention: 0 when absent, 90 in the 20–120 word range, lower outside it. */
function summaryAttention(analysis: AtsAnalysis): number {
  const w = analysis.signals.summaryWords;
  if (w === 0) return 0;
  if (w < 20) return 40;
  if (w <= 120) return 90;
  return 60;
}

function deriveSections(analysis: AtsAnalysis | null): SimSection[] {
  if (!analysis) {
    return LAYOUT.map((l) => ({ ...l, attention: 0, comment: "No resume analyzed yet." }));
  }
  const summaryInsight = analysis.insights.find((i) => /summary/i.test(i.text))?.text;
  return [
    {
      ...LAYOUT[0],
      attention: analysis.dimensions.contact,
      comment:
        deduction(analysis, "contact") ??
        "Contact details complete — email, phone, LinkedIn and location all found.",
    },
    {
      ...LAYOUT[1],
      attention: summaryAttention(analysis),
      comment:
        summaryInsight ??
        (analysis.signals.summaryWords > 0
          ? `Summary is ${analysis.signals.summaryWords} words — in the 20–120 word range for a 6-second scan.`
          : "No summary section found."),
    },
    {
      ...LAYOUT[2],
      attention: analysis.dimensions.experience,
      comment:
        deduction(analysis, "experience") ??
        "Experience shows dated roles with quantified, action-led results.",
    },
    {
      ...LAYOUT[3],
      attention: analysis.dimensions.education,
      comment:
        deduction(analysis, "education") ??
        "Education names a degree, field, and graduation year.",
    },
    {
      ...LAYOUT[4],
      attention: analysis.dimensions.keywords,
      comment:
        deduction(analysis, "keywords") ?? "All required terms for this role are present.",
    },
  ];
}

export default function RecruiterSim() {
  usePageTitle("Recruiter Sim · ResumeIQ");
  const latest = useLatestAnalysis();
  // Interview Edge feature — the scan and the practice interview both sit
  // behind the server-verified subscription (admin bypasses).
  const { sub, loading: subLoading } = useSubscription();
  const analysis = latest.status === "ready" ? latest.result.analysis : null;
  const filename = latest.status === "ready" ? latest.result.resume.filename : null;
  const sections = useMemo(() => deriveSections(analysis), [analysis]);

  const [step, setStep] = useState(-1);
  const [running, setRunning] = useState(false);

  // Practice interview — role-specific questions, answers scored on what
  // they actually cover (same deterministic evaluator as Interview Prep).
  const [practiceRole, setPracticeRole] = useState<PrepRoleId>("frontend");
  const [practiceQ, setPracticeQ] = useState<string>(PREP_QUESTIONS.frontend[0].id);
  const [practiceAnswer, setPracticeAnswer] = useState("");
  const [practiceEval, setPracticeEval] = useState<AnswerEvaluation | null>(null);
  const practiceQuestion = PREP_QUESTIONS[practiceRole].find((q) => q.id === practiceQ) ?? PREP_QUESTIONS[practiceRole][0];

  const submitPractice = () => {
    if (!practiceAnswer.trim()) return;
    setPracticeEval(evaluateAnswer(practiceQuestion, practiceAnswer));
  };

  const start = () => {
    if (!analysis) return;
    setRunning(true);
    setStep(-1);
    sections.forEach((_, i) => setTimeout(() => setStep(i), (i + 1) * 1100));
    setTimeout(() => setRunning(false), (sections.length + 1) * 1100);
  };

  // Auto-run the scan once, only when a real analysis is loaded.
  useEffect(() => {
    if (!analysis) return;
    const t = setTimeout(start, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis !== null]);

  const confidence = analysis ? analysis.overall : 0;

  return (
    <div className="min-h-screen text-foreground">
      <main className="mx-auto max-w-7xl px-4 pt-8 pb-28 md:py-8 space-y-6">
        <Reveal>
          <PageHeader
            eyebrow="Unique Feature"
            icon={<Eye className="h-8 w-8 text-white" />}
            title="Recruiter Simulation"
            description={
              analysis
                ? `Watch how a real recruiter scans your resume in 6 seconds. Based on your latest analysis: ${filename} (ATS ${analysis.overall}).`
                : "Watch how a real recruiter scans your resume in 6 seconds."
            }
            actions={
              <Button onClick={start} disabled={running || !analysis || !canAccess("recruiter_sim", sub)}>
                {running ? <><RefreshCw className="h-4 w-4 mr-2 animate-spin" />Scanning…</> : <><Play className="h-4 w-4 mr-2" />Replay scan</>}
              </Button>
            }
          />
        </Reveal>

        {subLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">Loading…</div>
        ) : (
        <LockedFeature feature="recruiter_sim" sub={sub}>
        {(latest.status === "empty" || latest.status === "unavailable") && (
          <Reveal delay={0.05}>
            <EmptyAnalysisState
              title="No resume analyzed yet"
              description={
                latest.status === "empty"
                  ? "Upload a resume on the Dashboard and this page will show how a recruiter scans it — recruiter confidence and per-section attention, all measured from your resume."
                  : latest.reason
              }
            />
          </Reveal>
        )}

        <Reveal delay={0.05}>
        <div className="grid lg:grid-cols-3 gap-4">
          <SectionCard className="lg:col-span-2 p-4">
            <div className="relative aspect-[4/5] rounded-xl bg-white/5 overflow-hidden border border-white/10">
              {/* resume outline scaffold */}
              {sections.map((s) => (
                <div
                  key={s.id}
                  className="absolute rounded-md bg-white/5 border border-white/10"
                  style={{ left: s.x, top: s.y, width: s.w, height: s.h }}
                >
                  <div className="p-2 text-[10px] uppercase tracking-wider text-muted-foreground">{s.label}</div>
                  <div className="px-2 space-y-1">
                    {[...Array(3)].map((_, i) => (
                      <div key={i} className="h-1.5 rounded-full bg-white/15" style={{ width: `${70 - i * 12}%` }} />
                    ))}
                  </div>
                </div>
              ))}

              {/* heatmap dots */}
              {sections.map((s, i) => step >= i && (
                <motion.div
                  key={`heat-${s.id}`}
                  initial={{ opacity: 0, scale: 0.4 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="absolute pointer-events-none rounded-full"
                  style={{
                    left: s.x, top: s.y, width: s.w, height: s.h,
                    background: `radial-gradient(circle, hsl(${s.attention > 70 ? "0 90% 60%" : s.attention > 50 ? "38 95% 60%" : "0 0% 100%"} / ${s.attention/100 * 0.55}), transparent 70%)`,
                    filter: "blur(8px)",
                  }}
                />
              ))}

              {/* eye cursor */}
              <AnimatePresence>
                {step >= 0 && step < sections.length && (
                  <motion.div
                    key={step}
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{
                      opacity: 1, scale: 1,
                      left: `calc(${sections[step].x} + ${sections[step].w} / 2 - 16px)`,
                      top: `calc(${sections[step].y} + ${sections[step].h} / 2 - 16px)`,
                    }}
                    transition={{ type: "spring", damping: 18, stiffness: 200 }}
                    className="absolute h-8 w-8 rounded-full bg-white flex items-center justify-center shadow-glass"
                  >
                    <Eye className="h-4 w-4 text-black" />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </SectionCard>

          <div className="space-y-4">
            <SectionCard className="text-center">
              <div className="text-xs uppercase tracking-[0.28em] text-white/45 mb-2">Recruiter confidence</div>
              <ScoreRing score={confidence} size={140} label="Confidence" />
              <p className="mt-2 text-xs text-muted-foreground">
                {analysis
                  ? "Your latest ATS score, shown as recruiter confidence."
                  : "0 until a resume is uploaded and scored."}
              </p>
            </SectionCard>
            <SectionCard>
              <h3 className="text-xl font-semibold mb-3 flex items-center gap-2"><Sparkles className="h-4 w-4 text-white" />Live AI commentary</h3>
              <div className="space-y-2.5 max-h-[280px] overflow-y-auto">
                {latest.status === "loading" && (
                  <p className="text-sm text-muted-foreground">Loading your latest analysis…</p>
                )}
                {analysis && sections.map((s, i) => step >= i && (
                  <motion.div
                    key={s.id}
                    initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                    className="p-3 rounded-xl bg-white/5 text-sm"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium">{s.label}</span>
                      <span className="text-xs font-mono text-muted-foreground">{s.attention}% attention</span>
                    </div>
                    <p className="text-muted-foreground text-xs">{s.comment}</p>
                  </motion.div>
                ))}
                {!analysis && latest.status !== "loading" && (
                  <p className="text-sm text-muted-foreground">No commentary yet — upload a resume to see what each section tells a recruiter.</p>
                )}
              </div>
            </SectionCard>
          </div>
        </div>
        </Reveal>

        {/* Practice interview — role-specific questions, answers scored on
            communication, relevance, technical accuracy, and completeness. */}
        <Reveal delay={0.1}>
          <SectionCard>
            <h3 className="flex items-center gap-2 text-lg font-semibold">
              <MessageSquare className="h-5 w-5 text-white" /> Practice interview
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Pick a role and a question, answer in your own words, and get scored feedback on
              what your answer covers — communication, relevance, technical accuracy, and completeness.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {PREP_ROLES.map((r) => (
                <Button
                  key={r.id}
                  size="sm"
                  variant={practiceRole === r.id ? "default" : "outline"}
                  onClick={() => {
                    setPracticeRole(r.id);
                    setPracticeQ(PREP_QUESTIONS[r.id][0].id);
                    setPracticeAnswer("");
                    setPracticeEval(null);
                  }}
                >
                  {r.label}
                </Button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {PREP_QUESTIONS[practiceRole].map((q) => (
                <Button
                  key={q.id}
                  size="sm"
                  variant={practiceQ === q.id ? "default" : "outline"}
                  onClick={() => {
                    setPracticeQ(q.id);
                    setPracticeAnswer("");
                    setPracticeEval(null);
                  }}
                >
                  {q.kind === "technical" ? "Technical" : "Behavioral"}: {q.question.slice(0, 36)}…
                </Button>
              ))}
            </div>
            <p className="mt-4 text-sm font-medium">{practiceQuestion.question}</p>
            <p className="mt-1 text-sm text-muted-foreground">{practiceQuestion.guide}</p>
            <Textarea
              className="mt-3"
              rows={4}
              value={practiceAnswer}
              onChange={(e) => {
                setPracticeAnswer(e.target.value);
                setPracticeEval(null);
              }}
              placeholder="Write your answer — 2–4 sentences with a concrete example."
            />
            <div className="mt-3">
              <Button onClick={submitPractice} disabled={!practiceAnswer.trim()}>
                <Send className="mr-2 h-4 w-4" /> Get feedback
              </Button>
            </div>
            {practiceEval && (
              <div className="mt-4 space-y-2 rounded-xl bg-white/5 p-4">
                <p className="text-sm">
                  Score: <strong>{practiceEval.score}/100</strong>
                </p>
                {practiceEval.covered.length > 0 && (
                  <p className="text-sm text-green-400">Covered: {practiceEval.covered.join(", ")}</p>
                )}
                {practiceEval.missed.length > 0 && (
                  <p className="text-sm text-amber-300">Missing: {practiceEval.missed.join(", ")}</p>
                )}
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {practiceEval.feedback.map((f, i) => (
                    <li key={i}>→ {f}</li>
                  ))}
                </ul>
              </div>
            )}
          </SectionCard>
        </Reveal>
        </LockedFeature>
        )}
      </main>
      <CopilotPanel />
    </div>
  );
}
