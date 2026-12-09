// Locked-feature UI: what a user without access sees, and the upgrade prompt
// that opens when they try a premium feature. Nothing here grants access —
// it only explains the lock and routes the user to /pricing or checkout.

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, Sparkles, Crown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SectionCard } from "@/components/app/SectionCard";
import {
  FEATURE_LABELS,
  PLAN_NAMES,
  canAccess,
  formatInr,
  useSubscription,
  type FeatureId,
  type PlanId,
  type SubscriptionState,
} from "@/lib/subscription";
import { startCheckout } from "@/lib/razorpay-checkout";

export function UpgradePrompt({
  feature,
  open,
  onClose,
}: {
  feature: FeatureId;
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { sub, refresh } = useSubscription();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = FEATURE_LABELS[feature];
  const requiredPlan = meta.plan;
  const entry = sub.catalog.find((c) => c.id === requiredPlan);

  const upgradeNow = async () => {
    if (!sub.billingReady) {
      setError(
        "Payments are not set up yet — the subscription service is not deployed. Ask the administrator to deploy it.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    const outcome = await startCheckout(requiredPlan);
    setBusy(false);
    if (outcome.kind === "success") {
      refresh();
      onClose();
      navigate("/pricing");
    } else if (outcome.kind === "cancelled") {
      setError("Checkout was closed before payment. Your plan did not change.");
    } else {
      setError(outcome.message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Crown className="h-5 w-5" /> {meta.label} is a {PLAN_NAMES[requiredPlan]} feature
          </DialogTitle>
          <DialogDescription>{meta.blurb}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm text-muted-foreground">
          <p>
            Your current plan is <strong className="text-foreground">{PLAN_NAMES[sub.plan]}</strong>
            {sub.isAdmin ? " (admin — all features unlocked)" : ""}. Upgrade to{" "}
            <strong className="text-foreground">{PLAN_NAMES[requiredPlan]}</strong> to use {meta.label}
            {entry ? (
              <>
                {" "}for <strong className="text-foreground">${entry.usd}/month</strong> (
                {formatInr(entry.amountPaise)} charged in INR).
              </>
            ) : (
              "."
            )}
          </p>
          {error && <p className="rounded-lg bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
          <div className="flex gap-2">
            <Button onClick={() => void upgradeNow()} disabled={busy || sub.isAdmin}>
              {busy ? "Opening checkout…" : `Upgrade to ${PLAN_NAMES[requiredPlan]}`}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                onClose();
                navigate("/pricing");
              }}
            >
              See all plans
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Renders `children` when the user can access the feature, otherwise a
 *  locked card with an upgrade prompt. */
export function LockedFeature({
  feature,
  sub,
  children,
  title,
}: {
  feature: FeatureId;
  sub: SubscriptionState;
  children: React.ReactNode;
  title?: string;
}) {
  const [promptOpen, setPromptOpen] = useState(false);
  if (canAccess(feature, sub)) return <>{children}</>;
  const meta = FEATURE_LABELS[feature];
  return (
    <>
      <SectionCard>
        <div className="flex flex-col items-start gap-4 p-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Lock className="h-4 w-4 text-white/60" />
            {title ?? meta.label} — {PLAN_NAMES[meta.plan]} feature
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {meta.blurb} Your current plan is {PLAN_NAMES[sub.plan]}. Upgrade to{" "}
            {PLAN_NAMES[meta.plan]} to unlock it — your resumes and history stay as they are.
          </p>
          {!sub.billingReady && (
            <p className="text-sm text-amber-400">
              Payments are not set up yet — the subscription service is not deployed.
            </p>
          )}
          <Button onClick={() => setPromptOpen(true)}>
            <Sparkles className="mr-2 h-4 w-4" /> Upgrade to {PLAN_NAMES[meta.plan]}
          </Button>
        </div>
      </SectionCard>
      <UpgradePrompt feature={feature} open={promptOpen} onClose={() => setPromptOpen(false)} />
    </>
  );
}
