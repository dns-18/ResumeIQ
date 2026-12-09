# Dashboard copy-paste versions

The Supabase dashboard's function editor is single-file, so these are the 4
Edge Functions with the shared helpers inlined. Same code and behavior as
`supabase/functions/` — use these only if you deploy from the dashboard
website instead of the CLI.

- `create-order.ts` → create a function named `create-order`, paste, Deploy.
- `verify-payment.ts` → function named `verify-payment`.
- `razorpay-webhook.ts` → function named `razorpay-webhook`.
- `subscription-status.ts` → function named `subscription-status`.

After deploying all four, set the secrets (Edge Functions → Secrets):
`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`,
`ADMIN_EMAIL`, `USD_TO_INR_RATE`.

If you deploy with the CLI instead (`supabase functions deploy ...`),
use `supabase/functions/` and ignore this folder.
