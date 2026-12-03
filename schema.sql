-- Vienna bucket list — Supabase schema
-- Paste this whole file into the Supabase SQL Editor and press Run.
-- Safe to re-run: every statement is guarded, so running it again after an
-- update adds what's new and leaves your existing rows alone.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

-- The kinds of thing an activity can be. The page reads this table instead of
-- a hard-coded list, so anyone can add a kind or fix a label without a deploy.
--
-- `slug` is the stable identity: activities.category stores the slug, and
-- renaming a kind only touches `label`, so nothing has to be re-pointed.
create table if not exists categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40),
  label       text not null check (char_length(trim(label)) between 1 and 40),
  created_at  timestamptz not null default now()
);

-- Two kinds that read the same are a nuisance to tell apart in the filter, so
-- labels are unique case-insensitively.
create unique index if not exists categories_label_idx on categories (lower(trim(label)));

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

create table if not exists comments (
  id           uuid primary key default gen_random_uuid(),
  activity_id  uuid not null references activities(id) on delete cascade,
  person       text not null check (char_length(trim(person)) between 1 and 40),
  body         text not null check (char_length(trim(body)) between 1 and 600),
  created_at   timestamptz not null default now()
);

create index if not exists interests_activity_idx on interests (activity_id);
create index if not exists comments_activity_idx  on comments  (activity_id, created_at);

-- ---------------------------------------------------------------------
-- The starting kinds
--
-- Only inserted if they aren't there, and the labels are never overwritten —
-- so if someone renames "Something else" in the app, re-running this file
-- won't undo it.
-- ---------------------------------------------------------------------

insert into categories (slug, label) values
  ('kaffeehaus', 'Kaffeehaus'),
  ('essen',      'Food'),
  ('heuriger',   'Heuriger & wine'),
  ('museum',     'Museum & gallery'),
  ('konzert',    'Music & opera'),
  ('nightlife',  'Nightlife'),
  ('draussen',   'Outdoors'),
  ('ausflug',    'Day trip'),
  ('markt',      'Markets & shops'),
  ('sonstiges',  'Something else')
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- Row-level security
--
-- The site has no login, so everything runs as the `anon` role. These
-- policies deliberately let anon read and write — that is what makes the
-- page work for your friends without accounts. Keep the list to things
-- you don't mind being world-readable by anyone who has the URL.
-- ---------------------------------------------------------------------

alter table categories enable row level security;
alter table activities enable row level security;
alter table interests  enable row level security;
alter table comments   enable row level security;

drop policy if exists categories_read   on categories;
drop policy if exists categories_insert on categories;
drop policy if exists categories_update on categories;

create policy categories_read   on categories for select to anon using (true);
create policy categories_insert on categories for insert to anon with check (true);
-- Update is what lets people fix a label from the page. It is not scoped to
-- whoever created the kind — without logins there is nothing to scope it to,
-- so anyone with the link can rename any kind. That's the same bargain as the
-- rest of the list. Note there is deliberately NO delete policy: a kind that
-- vanished would leave its activities showing a bare slug, so kinds are
-- renamed, never removed. Remove one in the Supabase table editor if you must,
-- and re-point its activities first.
create policy categories_update on categories for update to anon using (true) with check (true);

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

drop policy if exists comments_read   on comments;
drop policy if exists comments_insert on comments;

create policy comments_read   on comments for select to anon using (true);
create policy comments_insert on comments for insert to anon with check (true);
-- As with activities, no delete policy and no Delete button: a comment stands
-- once posted. With no logins, a delete policy would let anyone delete anyone
-- else's comment, which is a worse trade than living with a typo.

-- ---------------------------------------------------------------------
-- Table privileges
--
-- The policies above decide which ROWS the anon role may touch. Postgres
-- still needs a grant saying it may touch the TABLE at all, and new
-- projects don't hand that out by default. Without these, every request
-- comes back "permission denied for table activities".
-- ---------------------------------------------------------------------

grant usage on schema public to anon;
grant select, insert, update   on public.categories to anon;
grant select, insert           on public.activities to anon;
grant select, insert, delete   on public.interests  to anon;
grant select, insert           on public.comments   to anon;

-- ---------------------------------------------------------------------
-- Live updates: push changes to everyone with the page open
-- (guarded so the whole file can be re-run safely)
-- ---------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['categories', 'activities', 'interests', 'comments'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
