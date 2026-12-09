import { motion } from "framer-motion";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid, Cell } from "recharts";
import { TrendingUp, Trophy, Users, Sparkles, Target } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyAnalysisState } from "@/components/app/EmptyAnalysisState";
import { Reveal } from "@/components/app/Reveal";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useLatestAnalysis } from "@/hooks/useLatestAnalysis";
import { scoreBand } from "@/lib/score-bands";
import { useSubscription } from "@/lib/subscription";
import { LockedFeature } from "@/components/subscription/UpgradePrompt";

// Benchmark — there is no cohort of other candidates in this app, so this
// page never claims a percentile, a "top 10% average", or a cohort average.
// "Your score" is the user's latest real ATS score, the band is a fixed
// threshold of ResumeIQ's own 0–100 scale, the distribution is the user's
// own per-category scores, and every metric is counted from their resume.
// All values are 0 until a resume has actually been uploaded and scored.

export default function Benchmark() {
  usePageTitle("Benchmark · ResumeIQ");
  const latest = useLatestAnalysis();
  // Interview Edge feature — gated on the server-verified subscription.
  const { sub } = useSubscription();
  const analysis = latest.status === "ready" ? latest.result.analysis : null;
  const filename = latest.status === "ready" ? latest.result.resume.filename : null;

  const overall = analysis ? analysis.overall : 0;
  const band = analysis ? scoreBand(overall) : null;
  const strongest = analysis
    ? analysis.breakdown.reduce((a, b) => (b.score > a.score ? b : a), analysis.breakdown[0])
    : null;

  // Real metrics, each with a documented ResumeIQ target the bar is scaled
  // against (width = value / target, capped at 100%). No cohort involved.
  const s = analysis?.signals;
  const metrics = analysis && s
    ? [
        {
          label: "Keyword match",
          value: `${analysis.dimensions.keywords}%`,
          target: "Target 80%",
          width: analysis.dimensions.keywords,
        },
        {
          label: "Quantified bullets",
          value: `${s.quantifiedBullets}`,
          target: "Target 3+",
          width: Math.min(100, (s.quantifiedBullets / 3) * 100),
        },
        {
          label: "Action verbs",
          value: `${s.actionVerbBullets} of ${s.experienceBullets} bullets`,
          target: "Target half of bullets",
          width: s.experienceBullets === 0 ? 0 : (s.actionVerbBullets / s.experienceBullets) * 100,
        },
        {
          label: "Years experience",
          value: s.experienceSpanYears === 0 ? "0" : `${s.experienceSpanYears} yrs`,
          target: "Dated-role span",
          width: Math.min(100, (s.experienceSpanYears / 10) * 100),
        },
        {
          label: "Skills matched",
          value: `${analysis.matchedSkills.length}`,
          target: `${analysis.matchedSkills.length + analysis.missingSkills.length} terms checked`,
          width:
            analysis.matchedSkills.length + analysis.missingSkills.length === 0
              ? 0
              : (analysis.matchedSkills.length /
                  (analysis.matchedSkills.length + analysis.missingSkills.length)) *
                100,
        },
      ]
    : [];

  const categoryData = analysis
    ? analysis.breakdown.map((b) => ({ range: b.label.replace(" & ", " / "), count: b.score, you: b.key === strongest?.key }))
    : [];

  return (
    <div className="min-h-screen text-foreground">
      <main className="mx-auto max-w-7xl px-4 pt-8 pb-28 md:py-8 space-y-6">
        <Reveal>
          <PageHeader
            eyebrow="Your own benchmark"
            title="Where you stand vs the scoring bands"
            description={
              analysis
                ? <>Your latest analysis: <span className="text-white font-semibold">{filename}</span> — measured against ResumeIQ&apos;s own bands and targets. No other candidates are involved.</>
                : <>Measured against ResumeIQ&apos;s own bands and targets — no other candidates are involved.</>
            }
          />
        </Reveal>

        <LockedFeature feature="benchmark" sub={sub}>
        {(latest.status === "empty" || latest.status === "unavailable") && (
          <Reveal delay={0.05}>
            <EmptyAnalysisState
              title="No resume analyzed yet"
              description={
                latest.status === "empty"
                  ? "Upload a resume on the Dashboard and this page will benchmark it — your real score, its band, and per-category and per-metric values counted from your resume."
                  : latest.reason
              }
            />
          </Reveal>
        )}

        <Reveal>
        <div className="grid md:grid-cols-3 gap-4">
          <SectionCard>
            <div className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-muted-foreground"><Trophy className="h-4 w-4 text-white" />Your band</div>
            <div className="text-5xl font-bold text-white mt-2">{band ? band.label : "—"}</div>
            <div className="mt-2 text-sm text-muted-foreground">
              {band ? band.description : "0 until a resume is uploaded and scored."}
            </div>
          </SectionCard>
          <SectionCard>
            <div className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-muted-foreground"><Users className="h-4 w-4 text-white" />Your score</div>
            <div className="text-5xl font-bold mt-2">{overall}</div>
            <div className="mt-2 text-sm text-muted-foreground">
              {band
                ? <>Band: <span className="text-white font-mono">{band.label}</span> · next: <span className="font-mono">{band.nextThreshold ? `Excellent at 90` : "top band"}</span></>
                : "No score yet — upload a resume first."}
            </div>
          </SectionCard>
          <SectionCard>
            <div className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-muted-foreground"><Target className="h-4 w-4 text-white" />Gap to next band</div>
            <div className="text-5xl font-bold mt-2">
              {band ? (band.nextThreshold ? `${band.gapToNext} pts` : "0 pts") : "—"}
            </div>
            <div className="mt-2 text-sm text-muted-foreground">
              {band
                ? band.nextThreshold
                  ? <>Close it by fixing the gaps in your breakdown below</>
                  : "Already in the top band."
                : "No gap to measure yet."}
            </div>
          </SectionCard>
        </div>
        </Reveal>

        <Reveal>
        <SectionCard>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl font-semibold flex items-center gap-2"><Users className="h-5 w-5 text-white" />Your score by category</h3>
            {strongest && <span className="text-xs text-muted-foreground">Strongest: {strongest.label}</span>}
          </div>
          <div className="h-[280px]">
            {analysis ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="range" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} axisLine={false} tickLine={false} interval={0} angle={-18} textAnchor="end" height={64} />
                  <YAxis domain={[0, 100]} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: "hsl(220 18% 8%)", border: "1px solid hsl(0 0% 100% / 0.12)", borderRadius: 12 }} />
                  <Bar dataKey="count" radius={[8, 8, 0, 0]}>
                    {categoryData.map((d, i) => <Cell key={i} fill={d.you ? "hsl(0 0% 100% / 0.95)" : "hsl(0 0% 100% / 0.3)"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                {latest.status === "loading" ? "Loading your latest analysis…" : "No category scores yet — upload a resume first."}
              </div>
            )}
          </div>
        </SectionCard>
        </Reveal>

        <Reveal>
        <SectionCard>
          <h3 className="text-xl font-semibold flex items-center gap-2 mb-5"><TrendingUp className="h-5 w-5 text-white" />Metric-by-metric breakdown</h3>
          {analysis ? (
            <div className="space-y-4">
              {metrics.map((m, i) => (
                <motion.div key={m.label} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}>
                  <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm mb-1.5">
                    <span className="min-w-0">{m.label}</span>
                    <span className="text-muted-foreground font-mono text-right break-words">You {m.value} · {m.target}</span>
                  </div>
                  <div className="relative h-3 rounded-full bg-white/10 overflow-hidden">
                    <div className="absolute inset-y-0 left-0 bg-white" style={{ width: `${m.width}%` }} />
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {latest.status === "loading" ? "Loading your latest analysis…" : "No metrics yet — upload a resume first."}
            </p>
          )}
          <div className="liquid-glass relative mt-6 p-4 rounded-xl flex items-start gap-3">
            <Sparkles className="h-5 w-5 text-white mt-0.5" />
            <div className="text-sm">
              <div className="font-semibold mb-1">Recommendations from your latest analysis</div>
              {analysis && analysis.recommendations.length > 0 ? (
                <ul className="space-y-2 text-muted-foreground">
                  {analysis.recommendations.slice(0, 3).map((r, i) => (
                    <li key={i}>
                      {r.text}{" "}
                      <span className="text-white/60">({r.evidence})</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">
                  {latest.status === "loading"
                    ? "Loading…"
                    : "No recommendations yet — upload a resume and they will be generated from what it actually contains."}
                </p>
              )}
            </div>
          </div>
        </SectionCard>
        </Reveal>
        </LockedFeature>
      </main>
    </div>
  );
}
