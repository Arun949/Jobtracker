-- ════════════════════════════════════════════════════════════════
-- JobTrack — Schema Update 8 (Security fixes)
-- Run this once in: supabase.com → your project → SQL Editor → Run
--
-- Deploy the matching app code FIRST. Older versions of the app open
-- documents through public links, which stop working after this runs.
-- Safe to run more than once.
-- ════════════════════════════════════════════════════════════════

begin;

-- ── 1. Admin check that doesn't recurse ─────────────────────────
-- The old policies looked up public.profiles from inside a policy ON
-- public.profiles, so every read failed with "infinite recursion detected".
-- A security definer function does the lookup without re-triggering RLS.
create or replace function public.current_user_is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

revoke all on function public.current_user_is_admin() from public;
grant execute on function public.current_user_is_admin() to anon, authenticated;

drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
  on public.profiles for select
  using ( public.current_user_is_admin() );

drop policy if exists "Admins can read activity logs" on public.activity_logs;
create policy "Admins can read activity logs"
  on public.activity_logs for select
  using ( public.current_user_is_admin() );

-- ── 2. Users can no longer make themselves admin ────────────────
-- RLS decides which ROWS can be updated, not which COLUMNS, so users could
-- set is_admin on their own row. Only "name" stays editable.
-- To make someone an admin, use the Table Editor or SQL Editor.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (name) on public.profiles to authenticated;

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using ( auth.uid() = id )
  with check ( auth.uid() = id );

-- ── 3. Uploaded documents become private ────────────────────────
-- The app now opens files with short-lived signed links instead.
update storage.buckets set public = false where id = 'resumes';

drop policy if exists "Public Access to Resumes" on storage.objects;
drop policy if exists "Authenticated Users can Upload Resumes" on storage.objects;
drop policy if exists "Users can Update own Resumes" on storage.objects;
drop policy if exists "Users can view own resumes" on storage.objects;
drop policy if exists "Users can upload own resumes" on storage.objects;
drop policy if exists "Users can update own resumes" on storage.objects;

-- File names start with the uploader's user id: "<user id>-resume-....pdf"
create policy "Users can view own resumes"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'resumes'
    and ( owner = auth.uid() or name like auth.uid()::text || '-%' )
  );

create policy "Users can upload own resumes"
  on storage.objects for insert to authenticated
  with check ( bucket_id = 'resumes' and name like auth.uid()::text || '-%' );

create policy "Users can update own resumes"
  on storage.objects for update to authenticated
  using ( bucket_id = 'resumes' and owner = auth.uid() )
  with check ( bucket_id = 'resumes' and name like auth.uid()::text || '-%' );

commit;

-- ── 4. Check who is an admin ────────────────────────────────────
-- Anyone unexpected here should have is_admin set back to false.
select email, is_admin from public.profiles where is_admin = true;
