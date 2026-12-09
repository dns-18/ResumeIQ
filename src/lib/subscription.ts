// Subscription model — the single source of truth for plan access.
//
// Plans are verified SERVER-SIDE by the `subscription-status` Edge Function,
// which reads the user's subscription row and the ADMIN_EMAIL env var. The
// frontend never decides admin status or plan from its own state: this hook
// only reports what the server returned. When the Edge Functions are not
// deployed (or Supabase is unconfigured) the hook reports a Free plan with
// billingReady=false, and premium actions show a setup message instead of
// pretending a payment happened.
//
// Plan ranks: free (0) < career_pro (1) < interview_edge (2). Admin bypasses
// every check. A paid plan only counts while its status is active and (when
// set) its expires_at is in the future.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "./supabase";

export type PlanId = "free" | "career_pro" | "interview_edge";

export type SubscriptionStatus = "active" | "expired" | "cancelled";

export type FeatureId =
  | "voice_resume"
  | "basic_drafts"
  | "advanced_rewrites"
  | "ats_tuning"
  | "multi_version"
  | "recruiter_sim"
  | "benchmark"
  | "interview_prep";

export interface PlanCatalogEntry {
  id: PlanId;
  name: string;
  /** Advertised price in USD. */
  usd: number;
  /** What Razorpay actually charges, in the smallest currency unit (paise). */
  amountPaise: number;
  currency: "INR";
}

export interface SubscriptionState {
  plan: PlanId;
  status: SubscriptionStatus;
  isAdmin: boolean;
  expiresAt: string | null;
  purchasedAt: string | null;
  /** Server-computed catalog with exact INR amounts. Empty when billing is down. */
  catalog: PlanCatalogEntry[];
  /** False when the subscription service is unreachable — nothing is verified. */
  billingReady: boolean;
  error: string | null;
}

export const PLAN_NAMES: Record<PlanId, string> = {
  free: "Free Access",
  career_pro: "Career Pro",
  interview_edge: "Interview Edge",
};

export const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  career_pro: 1,
  interview_edge: 2,
};

/** Minimum plan that unlocks each feature. Admin bypasses all of these. */
export const FEATURE_MIN_PLAN: Record<FeatureId, PlanId> = {
  voice_resume: "free",
  basic_drafts: "free",
  advanced_rewrites: "career_pro",
  ats_tuning: "career_pro",
  multi_version: "career_pro",
  recruiter_sim: "interview_edge",
  benchmark: "interview_edge",
  interview_prep: "interview_edge",
};

export const FEATURE_LABELS: Record<FeatureId, { label: string; plan: PlanId; blurb: string }> = {
  voice_resume: { label: "Voice Resume Building", plan: "free", blurb: "Speak your story and turn it into a resume draft." },
  basic_drafts: { label: "Basic Resume Drafts", plan: "free", blurb: "Create and edit basic resumes." },
  advanced_rewrites: { label: "Advanced Rewrites", plan: "career_pro", blurb: "Rewrite bullet points with stronger verbs, clarity, and measurable impact." },
  ats_tuning: { label: "ATS Tuning", plan: "career_pro", blurb: "Score your resume against a job description and fix what the parsers miss." },
  multi_version: { label: "Multi-Version Workflows", plan: "career_pro", blurb: "Keep multiple resume versions for different roles." },
  recruiter_sim: { label: "Recruiter Simulation", plan: "interview_edge", blurb: "Practice role-specific interviews and get scored feedback." },
  benchmark: { label: "Benchmark Insights", plan: "interview_edge", blurb: "Compare your resume against the role's real requirements." },
  interview_prep: { label: "Guided Interview Prep", plan: "interview_edge", blurb: "A role-based prep plan with questions and progress tracking." },
};

/** How many distinct resume versions a plan may keep. */
export const VERSION_LIMITS: Record<PlanId, number> = {
  free: 1,
  career_pro: Number.POSITIVE_INFINITY,
  interview_edge: Number.POSITIVE_INFINITY,
};

export const FREE_STATE: SubscriptionState = {
  plan: "free",
  status: "active",
  isAdmin: false,
  expiresAt: null,
  purchasedAt: null,
  catalog: [],
  billingReady: false,
  error: null,
};

/** Pure entitlement check — no network, no trust in client state beyond the
 *  server-verified subscription passed in. */
export function canAccess(feature: FeatureId, sub: SubscriptionState): boolean {
  if (sub.isAdmin) return true;
  if (sub.plan === "free") return FEATURE_MIN_PLAN[feature] === "free";
  if (sub.status !== "active") return FEATURE_MIN_PLAN[feature] === "free";
  if (sub.expiresAt && new Date(sub.expiresAt).getTime() <= Date.now()) {
    return FEATURE_MIN_PLAN[feature] === "free";
  }
  return PLAN_RANK[sub.plan] >= PLAN_RANK[FEATURE_MIN_PLAN[feature]];
}

export function versionLimitFor(sub: SubscriptionState): number {
  if (sub.isAdmin) return Number.POSITIVE_INFINITY;
  if (sub.plan === "free") return VERSION_LIMITS.free;
  if (sub.status !== "active") return VERSION_LIMITS.free;
  if (sub.expiresAt && new Date(sub.expiresAt).getTime() <= Date.now()) {
    return VERSION_LIMITS.free;
  }
  return Number.POSITIVE_INFINITY;
}

async function fetchSubscription(): Promise<SubscriptionState> {
  if (!supabase) return { ...FREE_STATE, error: "Supabase is not configured for this build." };
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return { ...FREE_STATE, billingReady: false };
  const { data, error } = await supabase.functions.invoke("subscription-status", {
    method: "GET",
  });
  if (error || !data) {
    return {
      ...FREE_STATE,
      billingReady: false,
      error:
        "Billing is not set up yet — the subscription service did not answer. Premium features stay locked until it is deployed.",
    };
  }
  const plan = (data.plan as PlanId) ?? "free";
  return {
    plan: PLAN_NAMES[plan] ? plan : "free",
    status: (data.status as SubscriptionStatus) ?? "active",
    isAdmin: Boolean(data.is_admin),
    expiresAt: (data.expires_at as string | null) ?? null,
    purchasedAt: (data.purchased_at as string | null) ?? null,
    catalog: Array.isArray(data.catalog) ? (data.catalog as PlanCatalogEntry[]) : [],
    billingReady: true,
    error: null,
  };
}

/** Server-verified subscription for the signed-in user. Safe to call on any
 *  page — it reads the session from the Supabase client, not AuthContext. */
export function useSubscription() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["subscription"],
    queryFn: fetchSubscription,
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  return {
    sub: query.data ?? FREE_STATE,
    loading: query.isPending,
    error: query.error ? "Could not load your subscription." : (query.data?.error ?? null),
    refresh: () => void queryClient.invalidateQueries({ queryKey: ["subscription"] }),
  };
}

/** Format an INR paise amount the way Razorpay shows it (₹1,234.00). */
export function formatInr(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(paise / 100);
}
