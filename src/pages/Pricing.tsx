// Pricing — the real subscription page. Plans, exact INR amounts from the
// server catalog, the user's current plan, and Razorpay checkout. Nothing
// here activates access on its own: checkout only opens after the server
// creates the order, and access only changes after the server verifies the
// payment.

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Lock, Crown, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Reveal } from "@/components/app/Reveal";
import { SectionCard } from "@/components/app/SectionCard";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/usePageTitle";
import {
  PLAN_NAMES,
  formatInr,
  useSubscription,
  type PlanId,
} from "@/lib/subscription";
import { startCheckout } from "@/lib/razorpay-checkout";

const PLAN_FEATURES: Record<PlanId, { included: string[]; locked: string[] }> = {
  free: {
    included: [
      "Voice Resume Building",
      "Basic Resume Drafts",
      "Basic resume creation",
      "Essential resume-building tools",
    ],
    locked: [
      "Advanced Rewrites",
      "ATS Tuning",
      "Multi-Version Resume Workflows",
      "Recruiter Simulation",
      "Benchmark Insights",
      "Guided Interview Preparation",
    ],
  },
  career_pro: {
    included: [
      "Everything in Free Access",
      "Advanced Rewrites",
      "ATS Tuning",
      "Multi-Version Resume Workflows",
    ],
    locked: ["Recruiter Simulation", "Benchmark Insights", "Guided Interview Preparation"],
  },
  interview_edge: {
    included: [
      "Everything in Career Pro",
      "Recruiter Simulation",
      "Benchmark Insights",
      "Guided Interview Preparation",
    ],
    locked: [],
  },
};

const PLAN_ORDER: PlanId[] = ["free", "career_pro", "interview_edge"];

export default function Pricing() {
  usePageTitle("Pricing · ResumeIQ");
  const navigate = useNavigate();
  const { sub, loading, refresh } = useSubscription();
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const upgrade = async (plan: PlanId) => {
    if (!sub.billingReady) {
      setMessage({
        kind: "err",
        text: "Payments are not set up yet — the subscription service is not deployed. See the setup guide in the repository.",
      });
      return;
    }
    setBusyPlan(plan);
    setMessage(null);
    const outcome = await startCheckout(plan);
    setBusyPlan(null);
    if (outcome.kind === "success") {
      refresh();
      setMessage({ kind: "ok", text: `Payment verified — welcome to ${PLAN_NAMES[plan]}. Your plan is now active.` });
    } else if (outcome.kind === "cancelled") {
      setMessage({ kind: "err", text: "Checkout was closed before payment. Your plan did not change." });
    } else {
      setMessage({ kind: "err", text: outcome.message });
    }
  };

  return (
    <div className="min-h-screen text-foreground">
      <main className="mx-auto max-w-6xl px-4 pt-8 pb-28 md:py-8 space-y-6">
        <Reveal>
          <PageHeader
            eyebrow="Billing"
            icon={<Crown className="h-8 w-8 text-white" />}
            title="Plans & pricing"
            description="Start free, upgrade when your search gets serious. Payments are processed by Razorpay in INR — the amount shown is exactly what you are charged."
          />
        </Reveal>

        {/* Current plan */}
        <Reveal delay={0.05}>
          <SectionCard>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm">
                <span className="text-white/50">Your plan: </span>
                <strong>{PLAN_NAMES[sub.plan]}</strong>
                {sub.isAdmin && (
                  <span className="ml-2 rounded-full bg-white/10 px-2 py-0.5 text-xs">Admin — all features unlocked</span>
                )}
                {sub.expiresAt && (
                  <span className="ml-2 text-white/50">
                    · renews {new Date(sub.expiresAt).toLocaleDateString()}
                  </span>
                )}
                {loading && <span className="ml-2 text-white/50">Loading…</span>}
              </div>
              {!sub.billingReady && (
                <p className="text-sm text-amber-400">
                  Billing is not set up yet — the subscription service did not answer.
                </p>
              )}
            </div>
            {message && (
              <p
                className={`mt-3 rounded-lg p-3 text-sm ${
                  message.kind === "ok" ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"
                }`}
              >
                {message.text}
              </p>
            )}
          </SectionCard>
        </Reveal>

        <div className="grid gap-4 md:grid-cols-3">
          {PLAN_ORDER.map((planId, i) => {
            const entry = sub.catalog.find((c) => c.id === planId);
            const isCurrent = sub.plan === planId && !sub.isAdmin;
            const isRecommended = planId === "career_pro";
            const usd = entry?.usd ?? (planId === "career_pro" ? 12 : planId === "interview_edge" ? 29 : 0);
            return (
              <Reveal key={planId} delay={0.05 * i}>
                <article
                  className={`liquid-glass rounded-[28px] p-6 flex flex-col h-full ${
                    isRecommended ? "ring-1 ring-white/40" : ""
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-semibold">{PLAN_NAMES[planId]}</h3>
                    {isRecommended && (
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-black">
                        Recommended
                      </span>
                    )}
                  </div>
                  <p className="mt-6 text-4xl font-semibold">
                    {usd === 0 ? "Free" : `$${usd}`}
                    {usd > 0 && <span className="text-base font-normal text-white/50"> /month</span>}
                  </p>
                  {entry && usd > 0 && (
                    <p className="mt-1 text-sm text-white/60">Charged as {formatInr(entry.amountPaise)} INR</p>
                  )}
                  {(!entry && usd > 0) && (
                    <p className="mt-1 text-sm text-white/60">INR amount is shown at checkout</p>
                  )}
                  <ul className="mt-6 space-y-2 text-sm flex-1">
                    {PLAN_FEATURES[planId].included.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-white/80" /> {f}
                      </li>
                    ))}
                    {PLAN_FEATURES[planId].locked.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-white/40">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0" /> {f}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-8">
                    {sub.isAdmin ? (
                      <Button className="w-full" disabled>
                        <ShieldCheck className="mr-2 h-4 w-4" /> Admin access — unlocked
                      </Button>
                    ) : isCurrent ? (
                      <Button className="w-full" disabled>
                        Current plan
                      </Button>
                    ) : planId === "free" ? (
                      <Button className="w-full" variant="outline" onClick={() => navigate("/dashboard")}>
                        Get started free
                      </Button>
                    ) : (
                      <Button
                        className="w-full"
                        onClick={() => void upgrade(planId)}
                        disabled={busyPlan !== null || !sub.billingReady}
                      >
                        {busyPlan === planId ? "Opening checkout…" : `Upgrade to ${PLAN_NAMES[planId]}`}
                      </Button>
                    )}
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>

        <Reveal delay={0.1}>
          <SectionCard>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Subscriptions are monthly and renew automatically until cancelled. A payment only
              activates a plan after Razorpay confirms it and our server verifies the payment
              signature — a checkout that is closed, fails, or cannot be verified never grants
              access. Prices are advertised in USD and charged in INR at the configured
              conversion rate; the exact INR amount is shown above and at checkout.
            </p>
          </SectionCard>
        </Reveal>
      </main>
    </div>
  );
}
