import { motion } from "framer-motion";
import { Radar, RadarChart, PolarAngleAxis, PolarGrid, ResponsiveContainer } from "recharts";
import { Dna, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Reveal } from "@/components/app/Reveal";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyAnalysisState } from "@/components/app/EmptyAnalysisState";
import { CopilotPanel } from "@/components/CopilotPanel";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useLatestAnalysis } from "@/hooks/useLatestAnalysis";
import { deriveArchetypes, deriveDnaTraits, derivePerception } from "@/lib/dna-traits";
import { useSubscription } from "@/lib/subscription";
import { LockedFeature } from "@/components/subscription/UpgradePrompt";

// Resume DNA — every trait is measured from the user's latest saved resume
// (see lib/dna-traits.ts for the formulas). All traits are 0 and the radar
// is flat until a resume has actually been uploaded and scored.

export default function DnaPage() {
  usePageTitle("Resume DNA · ResumeIQ");
  const latest = useLatestAnalysis();
  // DNA is measured from an ATS analysis, so it follows the ATS Tuning
  // (Career Pro) gate — same server-verified subscription.
  const { sub } = useSubscription();
  const analysis = latest.status === "ready" ? latest.result.analysis : null;
  const filename = latest.status === "ready" ? latest.result.resume.filename : null;

  const traits = analysis
    ? deriveDnaTraits(analysis)
    : [
        { key: "strategic", label: "Strategic", value: 0, basis: "" },
        { key: "analytical", label: "Analytical", value: 0, basis: "" },
        { key: "creative", label: "Creative", value: 0, basis: "" },
        { key: "execution", label: "Execution", value: 0, basis: "" },
        { key: "communication", label: "Communication", value: 0, basis: "" },
        { key: "leadership", label: "Leadership", value: 0, basis: "" },
      ];
  const archetypes = analysis ? deriveArchetypes(traits) : traits.slice(0, 4).map((t) => ({ name: "", match: 0, traitKey: t.key }));
  const archetypeNames = ["Strategic Leader", "Analytical Builder", "Creative Innovator", "Execution Specialist"];
  const perception = analysis ? derivePerception(analysis, traits) : null;

  return (
    <div className="min-h-screen text-foreground">
      <main className="mx-auto max-w-7xl px-4 pt-8 pb-28 md:py-8 space-y-6">
        <Reveal>
          <PageHeader
            eyebrow="Personality Analytics"
            icon={<Dna className="h-8 w-8 text-white" />}
            title="Resume Personality DNA"
            description={
              analysis
                ? `How recruiters subconsciously perceive your communication style. Measured from your latest analysis: ${filename}.`
                : "How recruiters subconsciously perceive your communication style."
            }
          />
        </Reveal>

        <LockedFeature feature="ats_tuning" sub={sub} title="Resume DNA — Career Pro feature">
        {(latest.status === "empty" || latest.status === "unavailable") && (
          <Reveal delay={0.05}>
            <EmptyAnalysisState
              title="No resume analyzed yet"
              description={
                latest.status === "empty"
                  ? "Upload a resume on the Dashboard and this page will measure its traits — analytical, execution, leadership, communication, strategic, and creative — all counted from your resume's own text."
                  : latest.reason
              }
            />
          </Reveal>
        )}

        <Reveal delay={0.05}>
        <div className="grid lg:grid-cols-2 gap-4">
          <SectionCard>
            <h3 className="text-xl font-semibold mb-2">Trait signature</h3>
            <div className="h-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={traits.map((t) => ({ axis: t.label, v: t.value }))}>
                  <PolarGrid stroke="hsl(var(--border))" />
                  <PolarAngleAxis dataKey="axis" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 13 }} />
                  <Radar dataKey="v" stroke="hsl(0 0% 100% / 0.9)" fill="hsl(0 0% 100%)" fillOpacity={0.15} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 space-y-1">
              {traits.map((t) => (
                <p key={t.key} className="text-xs text-muted-foreground">
                  <span className="text-foreground font-medium">{t.label} {t.value}%</span>
                  {t.basis ? ` — ${t.basis}` : " — 0 until a resume is scored."}
                </p>
              ))}
            </div>
          </SectionCard>

          <SectionCard>
            <h3 className="text-xl font-semibold mb-4">Archetype match</h3>
            <div className="space-y-4">
              {archetypes.map((a, i) => (
                <div key={archetypeNames[i]}>
                  <div className="flex justify-between text-sm mb-1.5">
                    <span className="font-medium">{archetypeNames[i]}</span>
                    <span className="font-mono text-muted-foreground">{a.match}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${a.match}%` }}
                      transition={{ delay: i * 0.1, duration: 1 }}
                      className="h-full bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Each archetype match is the matching trait's value — not a separate score.
            </p>
          </SectionCard>
        </div>
        </Reveal>

        <Reveal delay={0.1}>
        <SectionCard>
          <h3 className="text-xl font-semibold mb-3 flex items-center gap-2"><Sparkles className="h-4 w-4 text-white" />Recruiter perception</h3>
          {perception ? (
            <>
              <p className="text-foreground font-medium mb-2">{perception.headline}</p>
              <p className="text-muted-foreground leading-relaxed">{perception.body}</p>
            </>
          ) : (
            <p className="text-muted-foreground leading-relaxed">
              {latest.status === "loading"
                ? "Loading your latest analysis…"
                : "Upload a resume and this will describe, in plain words, the strongest signal your resume sends — and the one improvement that matters most."}
            </p>
          )}
        </SectionCard>
        </Reveal>
        </LockedFeature>
      </main>
      <CopilotPanel />
    </div>
  );
}
