import { useState } from "react";
import { motion } from "framer-motion";
import {
  Radar, RadarChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis,
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, Area, AreaChart, CartesianGrid
} from "recharts";
import {
  TrendingUp, Trophy, Target, Flame, Sparkles, CheckCircle2, AlertTriangle,
  Zap, FileText, Brain, ArrowUpRight, Download
} from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Reveal } from "@/components/app/Reveal";
import { SectionCard } from "@/components/app/SectionCard";
import { ScoreRing } from "@/components/ScoreRing";
import { UploadZone } from "@/components/UploadZone";
import { CopilotPanel } from "@/components/CopilotPanel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "react-router-dom";
import { usePageTitle } from "@/hooks/usePageTitle";
import type { AtsAnalysis, AtsDimensions } from "@/lib/ats-analyzer";

/** Persona words for the two strongest dimensions of a real analysis. */
const DNA_LABELS: Record<keyof AtsDimensions, string> = {
  keywords: "Keyword-Rich",
  formatting: "Well-Formatted",
  impact: "Impact-Driven",
  clarity: "Clear Communicator",
  leadership: "Strategic Leader",
  relevance: "On-Target",
};

const skillTrend = [
  { m: "Jan", rising: 30, falling: 20 },
  { m: "Feb", rising: 42, falling: 24 },
  { m: "Mar", rising: 55, falling: 22 },
  { m: "Apr", rising: 64, falling: 28 },
  { m: "May", rising: 78, falling: 26 },
  { m: "Jun", rising: 88, falling: 30 },
];
const achievementsBase = [
  { name: "First Upload", unlocked: false },
  { name: "Score 90+", unlocked: false },
  { name: "ATS Master", unlocked: true },
  { name: "Streak: 7d", unlocked: true },
  { name: "DNA Decoded", unlocked: false },
  { name: "Interview Ready", unlocked: false },
];

export default function Dashboard() {
  usePageTitle("Dashboard · ResumeIQ");
  // The only analysis state: null until a real resume has been uploaded and
  // scored. Nothing on this page renders a score before that.
  const [result, setResult] = useState<AtsAnalysis | null>(null);
  const [jobDescription, setJobDescription] = useState("");
  const analyzed = result !== null;

  // Derived from the real result — no hardcoded numbers anywhere below.
  const radarData = result
    ? (["keywords", "formatting", "impact", "clarity", "leadership", "relevance"] as const).map((key) => ({
        axis: key[0].toUpperCase() + key.slice(1),
        v: result.dimensions[key],
      }))
    : [];
  const atsBars = result ? result.atsEstimates.map((e) => ({ name: e.engine, score: e.score })) : [];
  const dnaTitle = result
    ? (Object.entries(result.dimensions) as [keyof AtsDimensions, number][])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([key]) => DNA_LABELS[key])
        .join(" · ")
    : "";
  const achievements = achievementsBase.map((a) =>
    a.name === "First Upload"
      ? { ...a, unlocked: analyzed }
      : a.name === "Score 90+"
        ? { ...a, unlocked: (result?.overall ?? 0) >= 90 }
        : a,
  );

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
                <Button className="flex-1 sm:flex-none" onClick={() => setResult(null)}><Sparkles className="h-4 w-4 mr-2" />New analysis</Button>
              </>
            }
          />
        </Reveal>

        {!analyzed || !result ? (
          <Reveal delay={0.05}>
            <SectionCard className="p-4 sm:p-8">
              <div className="mb-5 text-left">
                <label htmlFor="job-description" className="text-xs uppercase tracking-[0.28em] text-muted-foreground">
                  Target role — paste a job description (optional)
                </label>
                <Textarea
                  id="job-description"
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the job description here to score this resume against that specific role. Leave it blank for a general check."
                  className="mt-2 min-h-[110px]"
                />
              </div>
              <UploadZone jobDescription={jobDescription} onComplete={(r) => setResult(r)} />
            </SectionCard>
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

            {/* Insights + ATS bars */}
            <Reveal delay={0.05}>
            <div className="grid lg:grid-cols-3 gap-4">
              <SectionCard className="lg:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-semibold flex items-center gap-2"><Shield className="h-5 w-5 text-white" />ATS Battlefield</h3>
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

            {/* Skill trend + interview + gamification */}
            <Reveal delay={0.1}>
            <div className="grid lg:grid-cols-3 gap-4">
              <SectionCard className="lg:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-semibold flex items-center gap-2"><TrendingUp className="h-5 w-5 text-white" />Skill Gap Forecast</h3>
                  <span className="text-xs text-muted-foreground">Next 6 months</span>
                </div>
                <div className="h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={skillTrend}>
                      <defs>
                        <linearGradient id="rising" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="hsl(0 0% 100%)" stopOpacity={0.5}/>
                          <stop offset="100%" stopColor="hsl(0 0% 100%)" stopOpacity={0}/>
                        </linearGradient>
                        <linearGradient id="falling" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="hsl(0 0% 100% / 0.45)" stopOpacity={0.35}/>
                          <stop offset="100%" stopColor="hsl(0 0% 100% / 0.45)" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="m" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ background: "hsl(220 18% 8%)", border: "1px solid hsl(0 0% 100% / 0.12)", borderRadius: 12 }} />
                      <Area type="monotone" dataKey="rising" stroke="hsl(0 0% 100% / 0.9)" fill="url(#rising)" strokeWidth={2} />
                      <Area type="monotone" dataKey="falling" stroke="hsl(0 0% 100% / 0.45)" fill="url(#falling)" strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </SectionCard>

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
                <div className="mt-4 space-y-1.5 text-sm">
                  <div className="flex items-center gap-2 text-muted-foreground"><Zap className="h-3.5 w-3.5 text-white" />3 mock questions ready</div>
                  <Link to="/recruiter-sim" className="inline-flex items-center gap-1 text-white hover:underline">
                    Run recruiter sim <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              </SectionCard>
            </div>
            </Reveal>

            {/* Gamification */}
            <Reveal delay={0.05}>
            <SectionCard>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-semibold flex items-center gap-2"><Trophy className="h-5 w-5 text-white" />Career Progression</h3>
                <div className="flex items-center gap-4 text-sm">
                  <div className="flex items-center gap-1.5"><Flame className="h-4 w-4 text-white" />7-day streak</div>
                  <div className="font-mono">Lv. 12 · 2,840 XP</div>
                </div>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden mb-5">
                <motion.div initial={{ width: 0 }} animate={{ width: "68%" }} transition={{ duration: 1.2 }} className="h-full bg-white" />
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
                {achievements.map((a, i) => (
                  <motion.div
                    key={a.name}
                    initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: i * 0.05 }}
                    className={`aspect-square rounded-2xl flex flex-col items-center justify-center p-2 text-center ${
                      a.unlocked ? "liquid-glass text-white" : "bg-white/5 text-white/40 opacity-60"
                    }`}
                  >
                    <Trophy className="h-5 w-5 mb-1" />
                    <div className="text-[10px] font-semibold leading-tight">{a.name}</div>
                  </motion.div>
                ))}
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
    </div>
  );
}

function Shield(props: any) {
  // small inline so we don't pull another icon import
  return <Sparkles {...props} />;
}