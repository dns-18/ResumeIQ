// GET /functions/v1/subscription-status — the caller's plan and the catalog.
//
// SECURITY BOUNDARY: JWT required (verify_jwt = true). Prices in the
// catalog are computed server-side from PLANS and the USD_TO_INR_RATE
// env var, so the frontend never hardcodes amounts. Admin status comes
// from the ADMIN_EMAIL env var via getEffectiveSubscription.

import {
  PLANS,
  PLAN_NAMES,
  type PlanId,
  getUsdToInrRate,
  toPaise,
  getSupabaseAdmin,
  getAuthedUser,
  getEffectiveSubscription,
  handleOptions,
  json,
} from "../_shared/subscription.ts";

Deno.serve(async (req) => {
  const opt = handleOptions(req);
  if (opt) return opt;
  if (req.method !== "GET") {
    return json(req, { error: "Method not allowed" }, 405);
  }

  try {
    const user = await getAuthedUser(req);
    if (!user) return json(req, { error: "Unauthorized" }, 401);
    const admin = getSupabaseAdmin();

    const eff = await getEffectiveSubscription(admin, user);
    const rate = getUsdToInrRate();
    const catalog = (Object.keys(PLANS) as PlanId[]).map((id) => ({
      id,
      name: PLAN_NAMES[id],
      usd: PLANS[id].usd,
      amount_paise: toPaise(PLANS[id].usd, rate),
      currency: "INR",
    }));

    return json(req, {
      plan: eff.plan,
      status: eff.status,
      expires_at: eff.expires_at,
      purchased_at: eff.purchased_at,
      is_admin: eff.is_admin,
      catalog,
    });
  } catch (e) {
    console.error("subscription-status error", e);
    return json(req, { error: "Internal server error" }, 500);
  }
});
