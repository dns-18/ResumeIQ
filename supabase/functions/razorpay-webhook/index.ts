// POST /functions/v1/razorpay-webhook — Razorpay server-to-server events.
//
// SECURITY BOUNDARY: no JWT (verify_jwt = false) because Razorpay calls
// this directly. Trust comes from the x-razorpay-signature header, which
// is an HMAC-SHA256 of the RAW request body using RAZORPAY_WEBHOOK_SECRET
// — so the body must be read as text before any JSON parsing. Processed
// event ids are recorded in webhook_events, so a retried delivery returns
// 200 immediately instead of activating twice. Unknown event types are
// acknowledged with 200 and ignored (never a 500).

import {
  verifyWebhookSignature,
  getSupabaseAdmin,
  activateSubscription,
  corsHeaders,
  json,
} from "../_shared/subscription.ts";

Deno.serve(async (req) => {
  const headers = corsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers });
  }

  const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
  if (!secret) {
    return json(req, { error: "Webhook not configured" }, 500);
  }

  // Read the raw body FIRST — the signature covers these exact bytes.
  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";
  const sigOk = await verifyWebhookSignature(rawBody, signature, secret);
  if (!sigOk) {
    return json(req, { error: "Invalid webhook signature" }, 400);
  }

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json(req, { error: "Invalid JSON" }, 400);
  }
  if (!event?.id || !event?.event) {
    return json(req, { error: "Malformed event" }, 400);
  }

  const admin = getSupabaseAdmin();

  // Idempotency: record the event before processing. A unique conflict
  // (23505) means Razorpay retried an event we already handled.
  const { error: evtErr } = await admin.from("webhook_events").insert({
    razorpay_event_id: event.id,
    event: event.event,
  });
  if (evtErr) {
    if ((evtErr as { code?: string }).code === "23505") {
      return json(req, { received: true, duplicate: true });
    }
    // Bookkeeping failed for another reason: return 500 so Razorpay
    // retries. Activation itself is idempotent, so a retry is safe.
    console.error("razorpay-webhook: could not record event", evtErr);
    return json(req, { error: "Could not record event" }, 500);
  }

  try {
    const type = event.event as string;

    if (type === "payment.captured" || type === "order.paid") {
      const razorpayOrderId =
        type === "payment.captured"
          ? event.payload?.payment?.entity?.order_id
          : event.payload?.order?.entity?.id;
      const paymentId = event.payload?.payment?.entity?.id;
      // order.paid payloads carry only the order entity, so paymentId may
      // be undefined here — activateSubscription omits the column then.
      if (razorpayOrderId) {
        const { data: order } = await admin
          .from("orders")
          .select("*")
          .eq("razorpay_order_id", razorpayOrderId)
          .maybeSingle();
        if (order && order.status !== "paid") {
          await activateSubscription(
            admin,
            order.user_id,
            order.plan,
            order,
            typeof paymentId === "string" ? paymentId : undefined,
          );
        }
      }
    } else if (type === "payment.failed") {
      const razorpayOrderId = event.payload?.payment?.entity?.order_id;
      if (razorpayOrderId) {
        await admin
          .from("orders")
          .update({ status: "failed", updated_at: new Date().toISOString() })
          .eq("razorpay_order_id", razorpayOrderId)
          .eq("status", "pending");
      }
    }
    // Unknown event types are acknowledged and ignored.
  } catch (e) {
    console.error("razorpay-webhook processing error", e);
    // The event is already recorded as processed, so return 200: the
    // checkout callback (verify-payment) can still activate the order,
    // and a 500 here would only cause a duplicate delivery.
    return json(req, { received: true, processing_error: true });
  }

  return json(req, { received: true });
});
