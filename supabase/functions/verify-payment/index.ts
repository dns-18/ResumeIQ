// POST /functions/v1/verify-payment — verify a Razorpay checkout.
//
// SECURITY BOUNDARY: JWT required (verify_jwt = true). A subscription is
// activated ONLY when all three checks pass: (1) the Razorpay signature
// over "orderId|paymentId" verifies with the server secret, (2) the order
// belongs to the caller, and (3) Razorpay itself reports the payment as
// captured for exactly the order's amount in INR. Every failure path
// leaves the subscription untouched. Re-verifying an already-paid order
// returns the existing subscription (idempotent, no double activation).

import {
  verifyPaymentSignature,
  razorpayFetch,
  getSupabaseAdmin,
  getAuthedUser,
  getEffectiveSubscription,
  activateSubscription,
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
    const razorpay_order_id = body?.razorpay_order_id as string | undefined;
    const razorpay_payment_id = body?.razorpay_payment_id as string | undefined;
    const razorpay_signature = body?.razorpay_signature as string | undefined;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return json(req, { error: "Missing payment details" }, 400);
    }

    // 1. Signature first: without the server secret this cannot be forged.
    const secret = Deno.env.get("RAZORPAY_KEY_SECRET");
    if (!secret) {
      return json(req, { error: "Payment verification unavailable" }, 500);
    }
    const sigOk = await verifyPaymentSignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      secret,
    );
    if (!sigOk) {
      return json(req, { error: "Invalid payment signature" }, 400);
    }

    // 2. The order must exist and belong to the caller.
    const { data: order, error: orderErr } = await admin
      .from("orders")
      .select("*")
      .eq("razorpay_order_id", razorpay_order_id)
      .maybeSingle();
    if (orderErr || !order || order.user_id !== user.id) {
      return json(req, { error: "Order not found" }, 404);
    }

    // Idempotent: already paid means an earlier verification (or the
    // webhook) already activated this order.
    if (order.status === "paid") {
      const eff = await getEffectiveSubscription(admin, user);
      return json(req, {
        verified: true,
        plan: eff.plan,
        status: eff.status,
        expires_at: eff.expires_at,
      });
    }

    // 3. Confirm the payment directly with Razorpay — never trust the
    // client-side checkout callback alone.
    const pay = await razorpayFetch(`/payments/${razorpay_payment_id}`, "GET");
    if (!pay.ok || !pay.data) {
      return json(
        req,
        { error: "Could not verify the payment with the provider" },
        502,
      );
    }
    const p = pay.data;
    if (p.status !== "captured") {
      return json(
        req,
        { error: "Payment was not captured", payment_status: p.status },
        402,
      );
    }
    if (p.amount !== order.amount_paise || p.currency !== "INR") {
      return json(
        req,
        { error: "Payment amount does not match the order" },
        400,
      );
    }
    if (p.order_id && p.order_id !== razorpay_order_id) {
      return json(
        req,
        { error: "Payment does not belong to this order" },
        400,
      );
    }

    const sub = await activateSubscription(
      admin,
      user.id,
      order.plan,
      order,
      razorpay_payment_id,
    );
    return json(req, {
      verified: true,
      plan: sub.plan,
      status: sub.status,
      expires_at: sub.expires_at,
    });
  } catch (e) {
    console.error("verify-payment error", e);
    return json(req, { error: "Internal server error" }, 500);
  }
});
