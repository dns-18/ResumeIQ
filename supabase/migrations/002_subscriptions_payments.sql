-- ResumeIQ: subscriptions, orders, webhook_events (migration 002).
--
-- WHAT THIS ADDS
--   subscriptions   — one row per user: their current plan, status, and the
--                      payment/order that granted it. A row is created
--                      automatically for every new auth user (free plan).
--   orders          — one row per Razorpay order created by create-order.
--                      The order is the source of truth for what was paid;
--                      a subscription is only activated after a verified
--                      payment (verify-payment or the Razorpay webhook).
--   webhook_events  — Razorpay event ids already processed, so a retried
--                      webhook can never activate a subscription twice.
--
-- SECURITY BOUNDARY
--   RLS is on for all three tables. Authenticated users may only SELECT
--   their own rows from subscriptions and orders. There are deliberately
--   NO insert/update/delete policies for authenticated users: writes happen
--   only through the service role inside the Edge Functions, after the
--   server has verified the payment with Razorpay. A client can never
--   grant itself a plan by writing to these tables directly.
--   webhook_events has no policies for authenticated users at all.
--
-- HOW TO APPLY (run in the Supabase SQL Editor, project resume-iq).
--   This file is idempotent — running it twice is safe. The trigger on
--   auth.users requires the SQL Editor (postgres role); it cannot be
--   created by the app.

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free'
    check (plan in ('free', 'career_pro', 'interview_edge')),
  status text not null default 'active'
    check (status in ('active', 'expired', 'cancelled')),
  razorpay_payment_id text,
  razorpay_order_id text,
  amount_paise integer,
  currency text not null default 'INR',
  purchased_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  -- Mirror of the ADMIN_EMAIL check, kept in the database so the
  -- resume-version trigger (which cannot read environment variables)
  -- can recognise the admin. The Edge Functions treat the ADMIN_EMAIL
  -- environment variable as the source of truth and only ever set this
  -- flag to true, never to false.
  is_admin boolean not null default false
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  razorpay_order_id text unique not null,
  plan text not null
    check (plan in ('free', 'career_pro', 'interview_edge')),
  amount_paise integer not null,
  currency text not null default 'INR',
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.webhook_events (
  razorpay_event_id text primary key,
  event text not null,
  received_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;
alter table public.orders enable row level security;
alter table public.webhook_events enable row level security;

-- Read-only for the owner. No write policies: only the service role
-- (Edge Functions) may insert or update these rows.
drop policy if exists "Users read their own subscription" on public.subscriptions;
create policy "Users read their own subscription" on public.subscriptions
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users read their own orders" on public.orders;
create policy "Users read their own orders" on public.orders
  for select
  using (auth.uid() = user_id);

-- webhook_events: no policies for authenticated users. Service role only.
-- (PostgREST still needs table privileges for the roles that may read;
--  the service role bypasses RLS, so no grant to anon/authenticated is
--  needed or given here.)
grant select on public.subscriptions, public.orders to authenticated;

-- Keep updated_at honest on every update.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists subscriptions_set_updated_at on public.subscriptions;
create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- Every new auth user starts on the free plan. Runs as the function owner
-- (security definer) so it can write past RLS.
create or replace function public.handle_new_user_subscription()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.subscriptions (user_id, plan, status)
  values (new.id, 'free', 'active')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_subscription on auth.users;
create trigger on_auth_user_created_subscription
  after insert on auth.users
  for each row execute function public.handle_new_user_subscription();

-- Backfill: users who registered before this migration get a free row.
insert into public.subscriptions (user_id, plan, status)
select id, 'free', 'active' from auth.users
on conflict (user_id) do nothing;

-- Free plan: 1 resume version. Paid plans: unlimited versions.
-- Enforced in the database (not the frontend) so no client can bypass it.
-- Fail open when no subscription row exists (setup incomplete): the first
-- resume must never be blocked by a missing row.
create or replace function public.enforce_resume_version_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  sub record;
  cnt integer;
begin
  select plan, status, expires_at, is_admin into sub
  from public.subscriptions
  where user_id = new.user_id;

  if not found then
    return new;
  end if;

  if sub.is_admin then
    return new;
  end if;

  if sub.plan in ('career_pro', 'interview_edge')
    and sub.status = 'active'
    and (sub.expires_at is null or sub.expires_at > now()) then
    return new;
  end if;

  select count(*) into cnt
  from public.resumes
  where user_id = new.user_id;

  if cnt >= 1 then
    raise exception 'RESUME_VERSION_LIMIT: Free plan allows 1 resume version. Upgrade to Career Pro for unlimited versions.';
  end if;

  return new;
end;
$$;

drop trigger if exists resumes_version_limit on public.resumes;
create trigger resumes_version_limit
  before insert on public.resumes
  for each row execute function public.enforce_resume_version_limit();
