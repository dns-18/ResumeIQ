-- ResumeIQ: resumes + analyses tables.
--
-- HOW TO APPLY (the app cannot do this itself — no service-role key is ever
-- used by the app, and none should be pasted anywhere):
--   1. Open the Supabase dashboard for project resume-iq.
--   2. Go to the SQL Editor and paste this whole file.
--   3. Run it. It is idempotent — running it twice is safe.
-- Until this is applied, the app still analyzes resumes on-device and shows
-- the result for the current session, but history and dashboard metrics
-- stay in their empty state (never fabricated numbers).
--
-- DESIGN:
--   resumes  — one row per uploaded resume file (per user). The extracted
--              text is stored so an analysis can be re-run without the file.
--   analyses — one row per completed analysis. The (resume_id, content_hash)
--              unique index means re-analyzing identical content against
--              the identical job description + role returns the existing
--              row instead of creating a duplicate; changed content or a
--              changed job description creates a new row.
--   RLS      — every policy restricts rows to their owner
--              (user_id = auth.uid()). The app also filters by user_id in
--              every query (defense in depth).

create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  filename text not null,
  file_type text not null,
  file_size integer not null default 0,
  content_hash text not null,
  extracted_text text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes(id) on delete cascade,
  user_id uuid not null,
  target_role text,
  job_description text not null default '',
  content_hash text not null,
  overall_score integer not null check (overall_score between 0 and 100),
  category_scores jsonb not null default '{}'::jsonb,
  insights jsonb not null default '[]'::jsonb,
  missing_keywords jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.resumes enable row level security;
alter table public.analyses enable row level security;

-- Each authenticated user may only touch their own rows. (The "for all"
-- policy covers select, insert, update and delete; the using/with-check
-- expressions are identical on purpose.)
drop policy if exists "Users manage their own resumes" on public.resumes;
create policy "Users manage their own resumes" on public.resumes
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage their own analyses" on public.analyses;
create policy "Users manage their own analyses" on public.analyses
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- RLS policies alone do NOT grant access: the authenticated role also needs
-- table privileges, or every query fails with 42501 "permission denied"
-- and the app degrades to session-only analysis. (This was the live bug:
-- tables existed, policies existed, but no GRANT had ever been issued, so
-- signed-in users could not read or write their own rows.)
grant select, insert, update, delete on public.resumes to authenticated;
grant select, insert, update, delete on public.analyses to authenticated;

-- Identical re-analysis cannot create a duplicate record.
create unique index if not exists analyses_resume_content_hash_uidx
  on public.analyses (resume_id, content_hash);

create index if not exists resumes_user_created_idx
  on public.resumes (user_id, created_at desc);
create index if not exists analyses_user_created_idx
  on public.analyses (user_id, created_at desc);
create index if not exists analyses_resume_created_idx
  on public.analyses (resume_id, created_at desc);
