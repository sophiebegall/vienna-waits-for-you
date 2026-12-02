-- Vienna bucket list — Supabase schema
-- Paste this whole file into the Supabase SQL Editor and press Run.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table if not exists activities (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(trim(title)) between 1 and 160),
  note        text check (char_length(note) <= 600),
  category    text not null default 'sonstiges',
  added_by    text not null check (char_length(trim(added_by)) between 1 and 40),
  created_at  timestamptz not null default now()
);

create table if not exists interests (
  id           uuid primary key default gen_random_uuid(),
  activity_id  uuid not null references activities(id) on delete cascade,
  person       text not null check (char_length(trim(person)) between 1 and 40),
  created_at   timestamptz not null default now(),
  unique (activity_id, person)
);

create index if not exists interests_activity_idx on interests (activity_id);

-- ---------------------------------------------------------------------
-- Row-level security
--
-- The site has no login, so everything runs as the `anon` role. These
-- policies deliberately let anon read and write — that is what makes the
-- page work for your friends without accounts. Keep the list to things
-- you don't mind being world-readable by anyone who has the URL.
-- ---------------------------------------------------------------------

alter table activities enable row level security;
alter table interests  enable row level security;

drop policy if exists activities_read   on activities;
drop policy if exists activities_insert on activities;
drop policy if exists activities_delete on activities;

create policy activities_read   on activities for select to anon using (true);
create policy activities_insert on activities for insert to anon with check (true);
-- Deliberately NO delete policy on activities: entries are permanent once
-- added, and the page shows no Remove button to match. Tidy up mistakes in
-- the Supabase table editor. If you'd rather people could remove their own
-- typos, add this back and restore the button in app.js:
--   create policy activities_delete on activities for delete to anon using (true);

drop policy if exists interests_read   on interests;
drop policy if exists interests_insert on interests;
drop policy if exists interests_delete on interests;

create policy interests_read   on interests for select to anon using (true);
create policy interests_insert on interests for insert to anon with check (true);
create policy interests_delete on interests for delete to anon using (true);

-- ---------------------------------------------------------------------
-- Table privileges
--
-- The policies above decide which ROWS the anon role may touch. Postgres
-- still needs a grant saying it may touch the TABLE at all, and new
-- projects don't hand that out by default. Without these, every request
-- comes back "permission denied for table activities".
-- ---------------------------------------------------------------------

grant usage on schema public to anon;
grant select, insert         on public.activities to anon;
grant select, insert, delete on public.interests  to anon;

-- ---------------------------------------------------------------------
-- Live updates: push changes to everyone with the page open
-- (guarded so the whole file can be re-run safely)
-- ---------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'activities'
  ) then
    alter publication supabase_realtime add table activities;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'interests'
  ) then
    alter publication supabase_realtime add table interests;
  end if;
end $$;
