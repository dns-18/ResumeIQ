# ResumeIQ subscriptions — deployment guide

Server side of the Razorpay subscription system. The app is a React + Vite
SPA with no backend server; Supabase (Postgres + Auth + Edge Functions) is
the backend. **Nothing here is deployed yet** — follow the steps below.

## What lives here

| Path | What it does |
| --- | --- |
| `migrations/002_subscriptions_payments.sql` | `subscriptions`, `orders`, `webhook_events` tables, RLS, new-user free-plan trigger, resume version-cap trigger, backfill |
| `functions/_shared/subscription.ts` | Plans/prices, Razorpay client + HMAC verification, admin + subscription helpers, CORS/JSON helpers |
| `functions/create-order/index.ts` | `POST` — create a Razorpay order for a plan (JWT) |
| `functions/verify-payment/index.ts` | `POST` — verify a checkout and activate the plan (JWT) |
| `functions/razorpay-webhook/index.ts` | `POST` — Razorpay server-to-server events (no JWT, HMAC verified) |
| `functions/subscription-status/index.ts` | `GET` — caller's plan + the price catalog (JWT) |
| `functions/config.toml` | `verify_jwt` per function (webhook is public, the rest require a JWT) |

## 1. Apply the migration

In the Supabase dashboard for project `resume-iq` (ref
`muegcoqvexdxinfmzzpq`): SQL Editor → paste
`supabase/migrations/002_subscriptions_payments.sql` → Run. It is
idempotent, so running it twice is safe. This also backfills a free
subscription row for every existing user, and adds the resume version-cap
trigger (free plan: 1 resume version; paid plans: unlimited).

## 2. Link the project and deploy the functions

```bash
supabase login
supabase link --project-ref muegcoqvexdxinfmzzpq
supabase functions deploy create-order verify-payment razorpay-webhook subscription-status
```

## 3. Set the secrets

```bash
supabase secrets set \
  RAZORPAY_KEY_ID=... \
  RAZORPAY_KEY_SECRET=... \
  RAZORPAY_WEBHOOK_SECRET=... \
  ADMIN_EMAIL=... \
  USD_TO_INR_RATE=83
```

What each one is:

- `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` — from the Razorpay
  dashboard (Settings → API Keys). The secret never leaves the server;
  only the public key id is returned to the frontend by `create-order`.
- `RAZORPAY_WEBHOOK_SECRET` — from the Razorpay dashboard webhook
  settings (see step 4). Used to verify `x-razorpay-signature`.
- `ADMIN_EMAIL` — the admin's Supabase account email. Admin status is
  decided server-side by comparing this to the signed-in user's email;
  the frontend never supplies a role. The admin gets full access to
  every plan's features without paying.
- `USD_TO_INR_RATE` — USD → INR conversion rate used to price the $12
  and $29 plans in paise (default `83` when unset). Career Pro is
  $12 × rate, Interview Edge is $29 × rate; the checkout amount is
  always computed server-side in INR paise.

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge
Functions automatically by Supabase — do not set them yourself, and
never paste the service-role key into frontend code or chat.

## 4. Register the webhook in Razorpay

Razorpay dashboard → Settings → Webhooks → Add New Webhook:

```
https://muegcoqvexdxinfmzzpq.supabase.co/functions/v1/razorpay-webhook
```

Subscribe to `payment.captured`, `payment.failed`, and `order.paid`.
Copy the webhook secret it shows into `RAZORPAY_WEBHOOK_SECRET`
(step 3) and redeploy if you changed it afterwards — secrets are read
when a function instance starts.

## 5. Test mode (no real money)

Use Razorpay **test** API keys first. In test mode the checkout accepts
Razorpay's test cards (for example `4111 1111 1111 1111`, any future
expiry, any CVV) and no real money moves. Check the test payment in the
Razorpay dashboard, then confirm in the app that the plan activated and
`subscription-status` reports it. Switch to **live** keys only when the
test flow works end to end, and keep the webhook secret in sync with
whichever mode the keys belong to.

## How a purchase flows

1. Frontend calls `GET subscription-status` (JWT) for the current plan
   and the price catalog.
2. User picks Career Pro or Interview Edge → frontend calls
   `POST create-order { plan }` (JWT). The server computes the paise
   amount, creates the Razorpay order, and returns `order_id`,
   `amount_paise`, `currency: "INR"`, and the public `key_id`.
3. Razorpay Checkout opens with that order. On success the frontend
   calls `POST verify-payment` with the order id, payment id, and
   signature. The server verifies the signature, re-checks the payment
   with Razorpay (must be `captured` for exactly the order amount in
   INR), then activates the plan for 30 days.
4. Independently, Razorpay posts `payment.captured` to the webhook,
   which activates the same way if the checkout callback did not.
   Duplicate deliveries are ignored via `webhook_events`.

A subscription is never activated from a frontend success callback
alone, and a failed or forged payment cannot grant access.

## Honest limits

- **Until the functions are deployed and the secrets set, checkout
  does not work.** The frontend must show a setup message instead of a
  broken checkout when these endpoints are unreachable.
- Prices are USD list prices converted at `USD_TO_INR_RATE` at order
  time. If the rate changes, existing orders keep the amount they were
  created with; new orders use the new rate.
- Subscriptions last 30 days from purchase. There is no automatic
  renewal or Razorpay recurring subscription yet — a user re-purchases
  to extend. Cancelling is a status change only; refunds are handled
  in the Razorpay dashboard.
- The `is_admin` flag on the `subscriptions` row is a mirror for the
  database-side version-cap trigger. The Edge Functions treat
  `ADMIN_EMAIL` as the source of truth and only ever set the flag to
  true; if `ADMIN_EMAIL` is changed, update the row (or re-run the
  migration's backfill logic) to match.
- Deno is not installed in this workspace, so the functions were not
  type-checked or executed here. Run `supabase functions deploy` (step
  2) — a failed deploy reports the type error — and exercise the test
  flow in step 5 before going live.
