// Advanced Rewrites — rewrite the user's own bullet points with stronger
// verbs, tighter language, and an honest before/after score. Rule-based:
// nothing is invented, and a bullet without a number is flagged, not padded
// with a fake one. Career Pro feature (admin bypasses the gate).

import { useMemo, useState } from "react";
import { Wand2, ArrowRight, AlertTriangle, Copy, Check } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Reveal } from "@/components/app/Reveal";
import { SectionCard } from "@/components/app/SectionCard";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { usePageTitle } from "@/hooks/usePageTitle";
import { rewriteBullets, type RewriteResult } from "@/lib/rewrites";
import { useSubscription } from "@/lib/subscription";
import { LockedFeature } from "@/components/subscription/UpgradePrompt";
import { useLatestAnalysis } from "@/hooks/useLatestAnalysis";

const BULLET_LINE_RE = /^\s*[•\-*–—·∗‣▪▸]\s+/;

export default function Rewrites() {
  usePageTitle("Advanced Rewrites · ResumeIQ");
  const { sub, loading } = useSubscription();
  const latest = useLatestAnalysis();
  const [input, setInput] = useState("");
  const [results, setResults] = useState<RewriteResult[] | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  const loadFromResume = () => {
    if (latest.status !== "ready") return;
    const lines = latest.result.resume.extracted_text
      .split("\n")
      .map((l) => l.replace(BULLET_LINE_RE, "").trim())
      .filter((l) => l.length > 20 && /[a-z]/i.test(l));
    setInput(lines.slice(0, 8).join("\n"));
    setResults(null);
  };

  const run = () => {
    const lines = input.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return;
    setResults(rewriteBullets(lines));
  };

  const copy = async (text: string, i: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(i);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard unavailable — the text is still visible to copy by hand.
    }
  };

  const avgGain = useMemo(() => {
    if (!results || results.length === 0) return null;
    const gain = results.reduce((a, r) => a + (r.afterScore - r.beforeScore), 0) / results.length;
    return Math.round(gain);
  }, [results]);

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
            eyebrow="Career Pro"
            icon={<Wand2 className="h-8 w-8 text-white" />}
            title="Advanced Rewrites"
            description="Paste your bullet points — one per line — and get professionally rewritten versions with a before/after score. Nothing is invented: a bullet without a real number is flagged, not padded."
          />
        </Reveal>

        <LockedFeature feature="advanced_rewrites" sub={sub}>
          <Reveal delay={0.05}>
            <SectionCard>
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={loadFromResume}
                    disabled={latest.status !== "ready"}
                  >
                    Load bullets from my latest resume
                  </Button>
                  {latest.status === "empty" && (
                    <span className="text-sm text-muted-foreground self-center">
                      Upload a resume on the Dashboard first to load its bullets.
                    </span>
                  )}
                </div>
                <Textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={"helped manage marketing campaigns\nworked on the checkout page\nresponsible for onboarding new hires"}
                  rows={6}
                />
                <Button onClick={run} disabled={!input.trim()}>
                  Rewrite bullets <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </SectionCard>
          </Reveal>

          {results && (
            <Reveal delay={0.05}>
              <SectionCard>
                <div className="space-y-5">
                  {avgGain !== null && (
                    <p className="text-sm text-muted-foreground">
                      Average quality gain: <strong className="text-foreground">+{avgGain} points</strong> (same
                      scoring rules before and after).
                    </p>
                  )}
                  {results.map((r, i) => (
                    <div key={i} className="rounded-2xl bg-white/5 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs uppercase tracking-widest text-white/50">
                          Before {r.beforeScore} → After {r.afterScore}
                        </span>
                        <Button size="sm" variant="ghost" onClick={() => void copy(r.rewritten, i)}>
                          {copied === i ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                          {copied === i ? "Copied" : "Copy"}
                        </Button>
                      </div>
                      <p className="text-sm text-muted-foreground line-through decoration-white/30">{r.original}</p>
                      <p className="text-sm leading-relaxed">{r.rewritten}</p>
                      <ul className="space-y-1 text-sm text-muted-foreground">
                        {r.changes.map((c, j) => (
                          <li key={j} className="flex items-start gap-2">
                            <span className="text-white/60">→</span> {c}
                          </li>
                        ))}
                      </ul>
                      {r.needsNumber && (
                        <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-sm text-amber-300">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          Add a real number from your work (users, %, time saved) — this tool will not invent one for you.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </SectionCard>
            </Reveal>
          )}
        </LockedFeature>
      </main>
    </div>
  );
}
