-- =============================================
-- JobTrack — Email agent (v9)
-- Run once in Supabase → SQL Editor, after schema_v8_security_fixes.sql.
-- Safe to run again. It only adds new tables; your jobs are not touched.
-- =============================================

begin;

-- 1. Who may use the agent. Every email read costs Claude credit, so it is
--    invite-only, with a monthly limit per person. Admins are always allowed.
create table if not exists public.email_agent_access (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  monthly_limit integer not null default 500 check (monthly_limit between 0 and 5000),
  created_at    timestamptz not null default now()
);
alter table public.email_agent_access enable row level security;

drop policy if exists "Users can see own agent access" on public.email_agent_access;
create policy "Users can see own agent access" on public.email_agent_access
  for select to authenticated using ( auth.uid() = user_id );
drop policy if exists "Admins manage agent access" on public.email_agent_access;
create policy "Admins manage agent access" on public.email_agent_access
  for all to authenticated
  using ( public.current_user_is_admin() ) with check ( public.current_user_is_admin() );

-- 2. Gmail connections. Only the server function can touch this table:
--    there are no policies, and browser roles have no rights on it at all.
create table if not exists public.gmail_connections (
  user_id         uuid primary key references auth.users(id) on delete cascade,
  gmail_address   text not null,
  refresh_token   text not null,           -- encrypted by the server function
  needs_reconnect boolean not null default false,
  last_synced_at  timestamptz,
  created_at      timestamptz not null default now()
);
alter table public.gmail_connections enable row level security;

-- 3. Which emails were already read, so none is read (or paid for) twice.
--    Holds Gmail's message id only, never any content. Server only.
create table if not exists public.email_agent_seen (
  user_id    uuid not null references auth.users(id) on delete cascade,
  gmail_id   text not null,
  state      text not null default 'reading' check (state in ('reading','retry','done')),
  attempts   integer not null default 1,
  claimed_at timestamptz not null default now(),
  primary key (user_id, gmail_id)
);
alter table public.email_agent_seen enable row level security;
create index if not exists email_agent_seen_month on public.email_agent_seen (user_id, claimed_at);

-- 4. What the agent found, waiting for the user to accept or ignore.
create table if not exists public.email_suggestions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  gmail_id    text not null,
  company     text not null,
  role        text,
  location    text,
  status      text check (status in ('applied','interview','offer','rejected')),
  deadline    date,
  note        text,
  job_link    text,
  subject     text,
  sender      text,
  received_at timestamptz not null,
  state       text not null default 'pending' check (state in ('pending','accepted','ignored')),
  created_at  timestamptz not null default now(),
  unique (user_id, gmail_id)
);
alter table public.email_suggestions enable row level security;
create index if not exists email_suggestions_pending on public.email_suggestions (user_id, state);

drop policy if exists "Users can see own suggestions" on public.email_suggestions;
create policy "Users can see own suggestions" on public.email_suggestions
  for select to authenticated using ( auth.uid() = user_id );
drop policy if exists "Users can decide own suggestions" on public.email_suggestions;
create policy "Users can decide own suggestions" on public.email_suggestions
  for update to authenticated using ( auth.uid() = user_id ) with check ( auth.uid() = user_id );

-- 5. Browser rights: the least each screen needs.
revoke all on public.email_agent_access, public.gmail_connections,
              public.email_agent_seen, public.email_suggestions from anon, authenticated;
grant select, insert, update, delete on public.email_agent_access to authenticated; -- rows limited by the policies above
grant select on public.email_suggestions to authenticated;
grant update (state) on public.email_suggestions to authenticated;
grant all on public.email_agent_access, public.gmail_connections,
             public.email_agent_seen, public.email_suggestions to service_role;

-- 6. Reserve the next emails to read. Done in the database, one caller at a time
--    per user, so two open tabs can't read the same email or pass the limit.
create or replace function public.claim_emails(p_user uuid, p_ids text[], p_batch integer, p_limit integer)
returns jsonb   -- { claimed: [{id, attempts}], waiting: unread emails left,
                --   elsewhere: being read by another tab right now, used: read this month }
language plpgsql
security definer
set search_path = ''
as $$
declare
  used    integer;
  open_ids  text[];
  elsewhere integer;
  claimed jsonb;
  n       integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 9));

  select count(*) into used from public.email_agent_seen
   where user_id = p_user and state <> 'retry' and claimed_at >= date_trunc('month', now());

  select coalesce(array_agg(w.gmail_id order by w.ord), '{}') into open_ids
    from unnest(p_ids) with ordinality as w(gmail_id, ord)
    left join public.email_agent_seen s on s.user_id = p_user and s.gmail_id = w.gmail_id
   where s.gmail_id is null
      or s.state = 'retry'
      or (s.state = 'reading' and s.claimed_at < now() - interval '5 minutes');  -- an earlier sync was cut off

  select count(*) into elsewhere from public.email_agent_seen s
   where s.user_id = p_user and s.gmail_id = any(p_ids)
     and s.state = 'reading' and s.claimed_at >= now() - interval '5 minutes';

  n := greatest(0, least(p_batch, p_limit - used, cardinality(open_ids)));

  with taken as (
    insert into public.email_agent_seen as seen (user_id, gmail_id)
    select p_user, x from unnest(open_ids[1:n]) as x
    on conflict (user_id, gmail_id) do update
       set state = 'reading', attempts = seen.attempts + 1, claimed_at = now()
    returning seen.gmail_id, seen.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', gmail_id, 'attempts', attempts)), '[]'::jsonb)
    into claimed from taken;

  return jsonb_build_object('claimed', claimed, 'waiting', cardinality(open_ids) - n,
                            'elsewhere', elsewhere, 'used', used + n);
end;
$$;
revoke all on function public.claim_emails(uuid, text[], integer, integer) from public, anon, authenticated;
grant execute on function public.claim_emails(uuid, text[], integer, integer) to service_role;

commit;

-- Check: should list the four new tables, all with row security on.
select relname as table_name, relrowsecurity as row_security
  from pg_class
 where relnamespace = 'public'::regnamespace
   and relname in ('email_agent_access','gmail_connections','email_agent_seen','email_suggestions');
