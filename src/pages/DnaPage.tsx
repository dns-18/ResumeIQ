import { motion } from "framer-motion";
import { Radar, RadarChart, PolarAngleAxis, PolarGrid, ResponsiveContainer } from "recharts";
import { Dna, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Reveal } from "@/components/app/Reveal";
import { SectionCard } from "@/components/app/SectionCard";
import { CopilotPanel } from "@/components/CopilotPanel";
import { usePageTitle } from "@/hooks/usePageTitle";

const traits = [
  { axis: "Strategic", v: 88 },
  { axis: "Analytical", v: 82 },
  { axis: "Creative", v: 64 },
  { axis: "Execution", v: 90 },
  { axis: "Communication", v: 76 },
  { axis: "Leadership", v: 84 },
];
const archetypes = [
  { name: "Strategic Leader", match: 88 },
  { name: "Analytical Builder", match: 82 },
  { name: "Creative Innovator", match: 64 },
  { name: "Execution Specialist", match: 90 },
];

export default function DnaPage() {
  usePageTitle("Resume DNA · ResumeIQ");

  return (
    <div className="min-h-screen text-foreground">
      <main className="mx-auto max-w-7xl px-4 pt-8 pb-28 md:py-8 space-y-6">
        <Reveal>
          <PageHeader
            eyebrow="Personality Analytics"
            icon={<Dna className="h-8 w-8 text-white" />}
            title="Resume Personality DNA"
            description="How recruiters subconsciously perceive your communication style."
          />
        </Reveal>

        <Reveal delay={0.05}>
        <div className="grid lg:grid-cols-2 gap-4">
          <SectionCard>
            <h3 className="text-xl font-semibold mb-2">Trait signature</h3>
            <div className="h-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={traits}>
                  <PolarGrid stroke="hsl(var(--border))" />
                  <PolarAngleAxis dataKey="axis" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 13 }} />
                  <Radar dataKey="v" stroke="hsl(0 0% 100% / 0.9)" fill="hsl(0 0% 100%)" fillOpacity={0.15} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard>
            <h3 className="text-xl font-semibold mb-4">Archetype match</h3>
            <div className="space-y-4">
              {archetypes.map((a, i) => (
                <div key={a.name}>
                  <div className="flex justify-between text-sm mb-1.5">
                    <span className="font-medium">{a.name}</span>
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
          </SectionCard>
        </div>
        </Reveal>

        <Reveal delay={0.1}>
        <SectionCard>
          <h3 className="text-xl font-semibold mb-3 flex items-center gap-2"><Sparkles className="h-4 w-4 text-white" />Recruiter perception</h3>
          <p className="text-muted-foreground leading-relaxed">
            Your resume reads as a <span className="text-foreground font-medium">decisive, outcome-driven operator</span> with a calm, executive tone.
            Quantified impact and crisp verbs project confidence. To unlock higher-tier roles, lean further into vision-setting language —
            recruiters scanning for VP+ candidates respond to phrases like <span className="font-mono text-white">"set the roadmap"</span> and
            <span className="font-mono text-white"> "aligned 4 orgs around"</span>.
          </p>
        </SectionCard>
        </Reveal>
      </main>
      <CopilotPanel />
    </div>
  );
}