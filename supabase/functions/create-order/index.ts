// POST /functions/v1/create-order — create a Razorpay order for a plan.
//
// SECURITY BOUNDARY: JWT required (verify_jwt = true). The price is
// computed server-side from PLANS and the USD_TO_INR_RATE env var — the
// client sends only the plan id, never an amount. Admins are rejected
// (they already have full access), and a user who already holds the same
// or a higher active plan gets a 409 instead of a second order.

import {
  PLANS,
  PLAN_RANK,
  type PlanId,
  getUsdToInrRate,
  toPaise,
  razorpayFetch,
  getSupabaseAdmin,
  getAuthedUser,
  getEffectiveSubscription,
  handleOptions,
  json,
} from "../_shared/subscription.ts";

Deno.serve(async (req) => {
  const opt = handleOptions(req);
  if (opt) return opt;
  if (req.method !== "POST") {
    return json(req, { error: "Method not allowed" }, 405);
  }

  try {
    const user = await getAuthedUser(req);
    if (!user) return json(req, { error: "Unauthorized" }, 401);
    const admin = getSupabaseAdmin();

    const body = await req.json().catch(() => null);
    const plan = body?.plan as string | undefined;
    if (!plan || !(plan in PLANS) || plan === "free") {
      return json(req, { error: "Invalid plan" }, 400);
    }
    const planId = plan as PlanId;

    const eff = await getEffectiveSubscription(admin, user);
    if (eff.is_admin) {
      return json(
        req,
        { error: "Admins already have full access and do not need a subscription" },
        403,
      );
    }
    if (eff.status === "active" && PLAN_RANK[eff.plan] >= PLAN_RANK[planId]) {
      return json(
        req,
        {
          error: "You already have an active subscription for this plan or a higher one",
          current_plan: eff.plan,
        },
        409,
      );
    }

    // Price is decided here. The client never sends an amount.
    const rate = getUsdToInrRate();
    const usd = PLANS[planId].usd;
    const amountPaise = toPaise(usd, rate);

    const receipt = `riq_${user.id.slice(0, 8)}_${Date.now()}`;
    const rz = await razorpayFetch("/orders", "POST", {
      amount: amountPaise,
      currency: "INR",
      receipt,
      notes: { user_id: user.id, plan: planId },
    });
    if (!rz.ok || !rz.data?.id) {
      // Generic message on purpose: never leak provider details or secrets.
      return json(
        req,
        { error: "Payment provider unavailable. Please try again later." },
        502,
      );
    }

    const { error: dbErr } = await admin.from("orders").insert({
      user_id: user.id,
      razorpay_order_id: rz.data.id,
      plan: planId,
      amount_paise: amountPaise,
      currency: "INR",
      status: "pending",
    });
    if (dbErr) {
      console.error("create-order: could not record order", dbErr);
      return json(
        req,
        { error: "Could not record the order. Please try again." },
        500,
      );
    }

    return json(req, {
      order_id: rz.data.id,
      amount_paise: amountPaise,
      currency: "INR",
      // The public key id is safe to expose; the secret never leaves the server.
      key_id: Deno.env.get("RAZORPAY_KEY_ID"),
      plan: planId,
      usd,
    });
  } catch (e) {
    console.error("create-order error", e);
    return json(req, { error: "Internal server error" }, 500);
  }
});
