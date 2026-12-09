// Guided Interview Prep — a role-based 5-day plan with curated questions,
// answer practice, and deterministic scoring of the user's own answers.
// Interview Edge feature (admin bypasses the gate). Progress is stored per
// account in localStorage; nothing is sent to a server.

import { useMemo, useState } from "react";
import { GraduationCap, CheckCircle2, Circle, Send } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Reveal } from "@/components/app/Reveal";
import { SectionCard } from "@/components/app/SectionCard";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useAuth } from "@/components/auth/auth-context";
import {
  PREP_ROLES,
  PREP_QUESTIONS,
  buildPrepPlan,
  evaluateAnswer,
  loadProgress,
  saveProgress,
  type AnswerEvaluation,
  type PrepRoleId,
} from "@/lib/interview-prep";
import { useSubscription } from "@/lib/subscription";
import { LockedFeature } from "@/components/subscription/UpgradePrompt";

export default function InterviewPrep() {
  usePageTitle("Guided Interview Prep · ResumeIQ");
  const { sub, loading } = useSubscription();
  const { user } = useAuth();
  const [role, setRole] = useState<PrepRoleId>("frontend");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [evaluation, setEvaluation] = useState<AnswerEvaluation | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>(() =>
    user ? loadProgress(user.id, role) : {},
  );

  const plan = useMemo(() => buildPrepPlan(role), [role]);
  const questions = PREP_QUESTIONS[role];
  const answeredCount = Object.keys(progress).length;
  const progressPct = Math.round((answeredCount / questions.length) * 100);

  const pickRole = (r: PrepRoleId) => {
    setRole(r);
    setActiveId(null);
    setAnswer("");
    setEvaluation(null);
    if (user) setProgress(loadProgress(user.id, r));
  };

  const submitAnswer = () => {
    const q = questions.find((x) => x.id === activeId);
    if (!q || !answer.trim() || !user) return;
    const ev = evaluateAnswer(q, answer);
    setEvaluation(ev);
    const next = { ...progress, [q.id]: ev.score };
    setProgress(next);
    saveProgress(user.id, role, next);
  };

  const active = questions.find((q) => q.id === activeId) ?? null;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  return (
    <div className="min-h-screen text-foreground">
      <main className="mx-auto max-w-5xl px-4 pt-8 pb-28 md:py-8 space-y-6">
        <Reveal>
          <PageHeader
            eyebrow="Interview Edge"
            icon={<GraduationCap className="h-8 w-8 text-white" />}
            title="Guided Interview Prep"
            description="A 5-day plan for your target role: curated technical and behavioral questions, practice answers, and scored feedback based on what your answer actually covers."
          />
        </Reveal>

        <LockedFeature feature="interview_prep" sub={sub}>
          <Reveal delay={0.05}>
            <SectionCard>
              <div className="flex flex-wrap gap-2">
                {PREP_ROLES.map((r) => (
                  <Button
                    key={r.id}
                    size="sm"
                    variant={role === r.id ? "default" : "outline"}
                    onClick={() => pickRole(r.id)}
                  >
                    {r.label}
                  </Button>
                ))}
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                {PREP_ROLES.find((r) => r.id === role)?.blurb} Progress: {answeredCount} of{" "}
                {questions.length} questions answered.
              </p>
              <Progress value={progressPct} className="mt-3" />
            </SectionCard>
          </Reveal>

          {/* 5-day plan */}
          <Reveal delay={0.08}>
            <SectionCard>
              <h2 className="text-lg font-semibold">Your 5-day plan</h2>
              <div className="mt-4 space-y-3">
                {plan.map((day) => (
                  <div key={day.day} className="flex items-start gap-3 rounded-xl bg-white/5 p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-medium">
                      {day.day}
                    </span>
                    <div className="flex-1">
                      <p className="text-sm font-medium">{day.title}</p>
                      <p className="text-sm text-muted-foreground">{day.focus}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {day.questionIds.map((qid) => {
                          const q = questions.find((x) => x.id === qid);
                          if (!q) return null;
                          const done = progress[q.id] !== undefined;
                          return (
                            <Button
                              key={qid}
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setActiveId(q.id);
                                setAnswer("");
                                setEvaluation(null);
                              }}
                            >
                              {done ? <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> : <Circle className="mr-1 h-3.5 w-3.5" />}
                              {q.question.slice(0, 42)}…
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>
          </Reveal>

          {/* Practice */}
          {active && (
            <Reveal delay={0.1}>
              <SectionCard>
                <p className="text-xs uppercase tracking-widest text-white/50">
                  {active.kind === "technical" ? "Technical" : "Behavioral"} · Day{" "}
                  {plan.find((d) => d.questionIds.includes(active.id))?.day ?? "—"}
                </p>
                <h3 className="mt-2 text-lg font-semibold">{active.question}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{active.guide}</p>
                <Textarea
                  className="mt-4"
                  rows={5}
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                    setEvaluation(null);
                  }}
                  placeholder="Write your answer here — 2–4 sentences, with a concrete example and a number if you have one."
                />
                <div className="mt-3 flex items-center gap-3">
                  <Button onClick={submitAnswer} disabled={!answer.trim()}>
                    <Send className="mr-2 h-4 w-4" /> Get feedback
                  </Button>
                  {progress[active.id] !== undefined && (
                    <span className="text-sm text-muted-foreground">
                      Best score: {progress[active.id]}/100
                    </span>
                  )}
                </div>
                {evaluation && (
                  <div className="mt-4 space-y-2 rounded-xl bg-white/5 p-4">
                    <p className="text-sm">
                      Score: <strong>{evaluation.score}/100</strong>
                    </p>
                    {evaluation.covered.length > 0 && (
                      <p className="text-sm text-green-400">Covered: {evaluation.covered.join(", ")}</p>
                    )}
                    {evaluation.missed.length > 0 && (
                      <p className="text-sm text-amber-300">Missing: {evaluation.missed.join(", ")}</p>
                    )}
                    <ul className="space-y-1 text-sm text-muted-foreground">
                      {evaluation.feedback.map((f, i) => (
                        <li key={i}>→ {f}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </SectionCard>
            </Reveal>
          )}
        </LockedFeature>
      </main>
    </div>
  );
}
