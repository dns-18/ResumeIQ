// DASHBOARD COPY-PASTE VERSION of supabase/functions/verify-payment/index.ts
//
// The Supabase dashboard function editor is single-file, so the shared
// helpers (normally in supabase/functions/_shared/subscription.ts) are
// inlined below. Same code, same behavior — if you deploy with the CLI
// instead, use supabase/functions/ and ignore this folder.
//
// How to use: in the dashboard, create a function named "verify-payment",
// paste this whole file into the editor, and click Deploy.

// Shared helpers for the ResumeIQ subscription Edge Functions.
//
// SECURITY BOUNDARY — everything in this file runs server-side only.
// Prices are decided here from PLANS, never from client input. Admin
// status comes from the ADMIN_EMAIL environment variable, never from a
// role supplied by the frontend. Razorpay secrets are read from
// Deno.env and never leave the server (only the public key id is ever
// returned to a client, in create-order).

import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.118.0";

// ---------------------------------------------------------------------------
// Plans and pricing
// ---------------------------------------------------------------------------

export const PLANS = {
  free: { usd: 0 },
  career_pro: { usd: 12 },
  interview_edge: { usd: 29 },
} as const;

export type PlanId = keyof typeof PLANS;

export const PLAN_NAMES: Record<PlanId, string> = {
  free: "Free Access",
  career_pro: "Career Pro",
  interview_edge: "Interview Edge",
};

// Higher rank = includes everything below it.
export const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  career_pro: 1,
  interview_edge: 2,
};

/** USD -> INR rate. Configurable via env; must be a finite number > 0. */
export function getUsdToInrRate(): number {
  const raw = Deno.env.get("USD_TO_INR_RATE") ?? "83";
  const rate = Number(raw);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("Invalid USD_TO_INR_RATE");
  }
  return rate;
}

/** Convert a USD price to integer paise at the given rate. */
export function toPaise(usd: number, rate: number): number {
  return Math.round(usd * rate * 100);
}

// ---------------------------------------------------------------------------
// Razorpay
// ---------------------------------------------------------------------------

/** Call the Razorpay REST API with server-side Basic auth. */
export async function razorpayFetch(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
): Promise<{ ok: boolean; status: number; data: any }> {
  const keyId = Deno.env.get("RAZORPAY_KEY_ID");
  const secret = Deno.env.get("RAZORPAY_KEY_SECRET");
  if (!keyId || !secret) {
    throw new Error("Razorpay credentials not configured");
  }
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Basic ${btoa(`${keyId}:${secret}`)}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(data),
  );
  return [...new Uint8Array(sig)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Verify Razorpay's checkout signature: HMAC-SHA256 of "orderId|paymentId". */
export async function verifyPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string,
): Promise<boolean> {
  const expected = await hmacHex(secret, `${orderId}|${paymentId}`);
  return constantTimeEqual(expected, signature);
}

/** Verify a webhook signature: HMAC-SHA256 of the raw request body. */
export async function verifyWebhookSignature(
  rawBody: string,
  signature: string,
  secret: string,
): Promise<boolean> {
  const expected = await hmacHex(secret, rawBody);
  return constantTimeEqual(expected, signature);
}

// ---------------------------------------------------------------------------
// Supabase (service role) and the caller
// ---------------------------------------------------------------------------

export function getSupabaseAdmin(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    throw new Error("Supabase service credentials not configured");
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Resolve the caller from the Authorization Bearer token. Returns null
 * when there is no token or it does not belong to a real user.
 */
export async function getAuthedUser(
  req: Request,
): Promise<{ id: string; email: string | null } | null> {
  const auth = req.headers.get("Authorization");
  if (!auth || !auth.toLowerCase().startsWith("bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
}

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------

export interface EffectiveSubscription {
  plan: PlanId;
  status: "active" | "expired" | "cancelled";
  expires_at: string | null;
  purchased_at: string | null;
  is_admin: boolean;
}

export interface OrderRow {
  id: string;
  user_id: string;
  razorpay_order_id: string;
  plan: PlanId;
  amount_paise: number;
  currency: string;
  status: "pending" | "paid" | "failed";
}

/**
 * The caller's effective subscription. Defaults to free/active when no
 * row exists (the signup trigger normally creates one). An active row
 * whose expiry has passed is reported as expired.
 *
 * Admin status comes ONLY from the ADMIN_EMAIL environment variable.
 * When the caller is the admin and their row does not yet say so, the
 * flag is mirrored into the row so the database-side resume-version
 * trigger can recognise them. The flag is only ever set to true here,
 * never back to false.
 */
export async function getEffectiveSubscription(
  admin: SupabaseClient,
  user: { id: string; email: string | null },
): Promise<EffectiveSubscription> {
  const { data } = await admin
    .from("subscriptions")
    .select("plan,status,expires_at,purchased_at,is_admin")
    .eq("user_id", user.id)
    .maybeSingle();

  const adminEmail = Deno.env.get("ADMIN_EMAIL");
  const isAdmin = !!adminEmail && !!user.email && user.email === adminEmail;

  if (isAdmin && data && !data.is_admin) {
    await admin
      .from("subscriptions")
      .update({ is_admin: true })
      .eq("user_id", user.id);
  }

  const plan = (data?.plan ?? "free") as PlanId;
  let status = (data?.status ?? "active") as EffectiveSubscription["status"];
  if (
    status === "active" &&
    data?.expires_at &&
    new Date(data.expires_at).getTime() <= Date.now()
  ) {
    status = "expired";
  }

  return {
    plan,
    status,
    expires_at: data?.expires_at ?? null,
    purchased_at: data?.purchased_at ?? null,
    is_admin: isAdmin,
  };
}

/**
 * Activate a paid plan for a user after a verified payment.
 *
 * Idempotent: the order row is flipped pending -> paid with a conditional
 * update, so if two activations race (checkout callback + webhook) only
 * one wins; the loser returns the existing subscription instead of
 * creating a duplicate. A paid order is never activated twice.
 */
export async function activateSubscription(
  admin: SupabaseClient,
  userId: string,
  plan: PlanId,
  order: OrderRow,
  paymentId?: string,
): Promise<EffectiveSubscription> {
  if (order.status === "paid") {
    const { data } = await admin
      .from("subscriptions")
      .select("plan,status,expires_at,purchased_at,is_admin")
      .eq("user_id", userId)
      .maybeSingle();
    return {
      plan: (data?.plan ?? plan) as PlanId,
      status: (data?.status ?? "active") as EffectiveSubscription["status"],
      expires_at: data?.expires_at ?? null,
      purchased_at: data?.purchased_at ?? null,
      is_admin: !!data?.is_admin,
    };
  }

  // Claim the order first. If another activation already claimed it, this
  // update touches zero rows and we fall through to the existing state.
  const { data: claimed } = await admin
    .from("orders")
    .update({ status: "paid", updated_at: new Date().toISOString() })
    .eq("razorpay_order_id", order.razorpay_order_id)
    .eq("status", "pending")
    .select("id");

  if (!claimed || claimed.length === 0) {
    // Another activation already claimed this order — return the
    // subscription it created instead of duplicating it.
    const { data } = await admin
      .from("subscriptions")
      .select("plan,status,expires_at,purchased_at,is_admin")
      .eq("user_id", userId)
      .maybeSingle();
    return {
      plan: (data?.plan ?? plan) as PlanId,
      status: (data?.status ?? "active") as EffectiveSubscription["status"],
      expires_at: data?.expires_at ?? null,
      purchased_at: data?.purchased_at ?? null,
      is_admin: !!data?.is_admin,
    };
  }

  const purchasedAt = new Date();
  const expiresAt = new Date(
    purchasedAt.getTime() + 30 * 24 * 60 * 60 * 1000,
  );

  const row: Record<string, unknown> = {
    user_id: userId,
    plan,
    status: "active",
    razorpay_order_id: order.razorpay_order_id,
    amount_paise: order.amount_paise,
    currency: order.currency,
    purchased_at: purchasedAt.toISOString(),
    expires_at: expiresAt.toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (paymentId) row.razorpay_payment_id = paymentId;

  const { error } = await admin
    .from("subscriptions")
    .upsert(row, { onConflict: "user_id" });
  if (error) throw error;

  return {
    plan,
    status: "active",
    expires_at: expiresAt.toISOString(),
    purchased_at: purchasedAt.toISOString(),
    is_admin: false,
  };
}

// ---------------------------------------------------------------------------
// HTTP helpers (CORS + JSON)
// ---------------------------------------------------------------------------

const ALLOWED_ORIGINS = [
  "https://resume-iq-dns.vercel.app",
  "http://localhost:5173",
];

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin)
      ? origin
      : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "Authorization, Content-Type, apikey",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  };
}

/** Answer CORS preflight requests. Returns null for non-OPTIONS requests. */
export function handleOptions(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  return null;
}

export function json(
  req: Request,
  body: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

// POST /functions/v1/verify-payment — verify a Razorpay checkout.
//
// SECURITY BOUNDARY: JWT required (verify_jwt = true). A subscription is
// activated ONLY when all three checks pass: (1) the Razorpay signature
// over "orderId|paymentId" verifies with the server secret, (2) the order
// belongs to the caller, and (3) Razorpay itself reports the payment as
// captured for exactly the order's amount in INR. Every failure path
// leaves the subscription untouched. Re-verifying an already-paid order
// returns the existing subscription (idempotent, no double activation).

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
