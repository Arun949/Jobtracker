-- =============================================
-- JobTrack — Everyone's own Claude key (v10)
-- Run once in Supabase → SQL Editor, after schema_v9_email_agent.sql,
-- and BEFORE deploying the email-agent function that goes with it.
-- Safe to run again. It only adds one table; nothing else is touched.
-- =============================================

begin;

-- Each person's own Claude API key, encrypted by the server function.
-- Server only: there are no policies, and browser roles have no rights at all,
-- so not even the owner of a key can read it back.
create table if not exists public.claude_keys (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  encrypted_key text not null,
  hint          text not null,             -- the last four characters, to recognise it by
  created_at    timestamptz not null default now()
);
alter table public.claude_keys enable row level security;
revoke all on public.claude_keys from anon, authenticated;
grant all on public.claude_keys to service_role;

commit;

-- Check: should show claude_keys with row security on (true).
select relname as table_name, relrowsecurity as row_security
  from pg_class
 where relnamespace = 'public'::regnamespace and relname = 'claude_keys';
