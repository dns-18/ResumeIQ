// Razorpay checkout — browser side of the payment flow.
//
// The money flow is deliberately server-first:
//   1. `create-order` (Edge Function) computes the INR amount from the plan
//      and creates the Razorpay order — the client never chooses an amount.
//   2. Razorpay Checkout (checkout.js) collects the payment.
//   3. `verify-payment` (Edge Function) checks the HMAC signature AND
//      fetches the payment from Razorpay before anything is activated.
// A frontend "success" callback alone never grants access: the subscription
// only changes when the server says the payment verified.

import { supabase } from "./supabase";
import type { PlanId } from "./subscription";

export type CheckoutOutcome =
  | { kind: "success"; plan: PlanId }
  | { kind: "cancelled" }
  | { kind: "failed"; message: string }
  | { kind: "unavailable"; message: string };

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

let checkoutScriptPromise: Promise<void> | null = null;

function loadCheckoutJs(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("No window."));
  if (window.Razorpay) return Promise.resolve();
  if (!checkoutScriptPromise) {
    checkoutScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        checkoutScriptPromise = null;
        reject(new Error("Could not load the Razorpay checkout. Check your connection and try again."));
      };
      document.body.appendChild(script);
    });
  }
  return checkoutScriptPromise;
}

interface OrderResponse {
  order_id: string;
  amount_paise: number;
  currency: string;
  key_id: string;
  plan: PlanId;
  usd: number;
}

/** Start a real Razorpay checkout for a paid plan. Resolves only after the
 *  server has verified the payment (success) or the user aborts/fails. */
export async function startCheckout(plan: PlanId): Promise<CheckoutOutcome> {
  if (plan === "free") return { kind: "failed", message: "Free Access needs no payment." };
  if (!supabase) {
    return { kind: "unavailable", message: "Supabase is not configured for this build." };
  }
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return { kind: "unavailable", message: "Sign in to upgrade your plan." };

  // 1. Server-created order (amount is computed server-side from the plan).
  const { data: order, error: orderError } = await supabase.functions.invoke("create-order", {
    body: { plan },
  });
  if (orderError || !order) {
    const message =
      (order as { message?: string } | null)?.message ??
      "The payment service did not answer. It may not be deployed yet — see the setup guide.";
    return { kind: "unavailable", message };
  }
  const o = order as OrderResponse;
  if (!o.order_id || !o.key_id || !o.amount_paise) {
    return { kind: "unavailable", message: "The payment service returned an incomplete order." };
  }

  // 2. Razorpay Checkout.
  try {
    await loadCheckoutJs();
  } catch (e) {
    return { kind: "failed", message: e instanceof Error ? e.message : "Could not load checkout." };
  }
  if (!window.Razorpay) {
    return { kind: "failed", message: "Razorpay checkout did not load. Try again." };
  }

  return new Promise<CheckoutOutcome>((resolve) => {
    const rz = new window.Razorpay!({
      key: o.key_id,
      amount: o.amount_paise,
      currency: o.currency,
      order_id: o.order_id,
      name: "ResumeIQ",
      description: `ResumeIQ ${plan === "career_pro" ? "Career Pro" : "Interview Edge"} — monthly subscription`,
      prefill: {
        name: (user.user_metadata?.display_name as string | undefined) ?? "",
        email: user.email ?? "",
      },
      theme: { color: "#18181b" },
      modal: {
        ondismiss: () => resolve({ kind: "cancelled" }),
      },
      handler: (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        // 3. Server verification — the only step that can activate access.
        void (async () => {
          const { data, error } = await supabase.functions.invoke("verify-payment", {
            body: {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            },
          });
          if (error || !data || (data as { verified?: boolean }).verified !== true) {
            resolve({
              kind: "failed",
              message:
                "The payment could not be verified. If money was taken, it will be refunded by Razorpay — contact support with the payment ID.",
            });
            return;
          }
          resolve({ kind: "success", plan });
        })();
      },
    });
    rz.open();
  });
}
