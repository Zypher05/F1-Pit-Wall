-- Pit Wall: run this once in the Supabase SQL editor.
create table if not exists public.docs (
  path text primary key,                 -- e.g. s/2027, r/2027_03, w/2027_03, log/abc123
  col text not null,                     -- first part of the path: s, r, w or log
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists docs_col_idx on public.docs (col, updated_at desc);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.docs enable row level security;
alter table public.admins enable row level security;

-- everybody can read seasons (s), results (r) and weather (w)
drop policy if exists docs_read_public on public.docs;
create policy docs_read_public on public.docs for select using (col in ('s', 'r', 'w'));

-- only admins read the change log and write anything
drop policy if exists docs_read_log on public.docs;
create policy docs_read_log on public.docs for select
  using (col = 'log' and exists (select 1 from public.admins a where a.user_id = auth.uid()));

drop policy if exists docs_admin_write on public.docs;
create policy docs_admin_write on public.docs for all
  using (exists (select 1 from public.admins a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.admins a where a.user_id = auth.uid()));

-- a signed-in user can see whether they are an admin
drop policy if exists admins_self on public.admins;
create policy admins_self on public.admins for select using (user_id = auth.uid());

-- keep updated_at honest
create or replace function public.touch_docs() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before insert or update on public.docs for each row execute function public.touch_docs();

-- live updates for open pages
alter publication supabase_realtime add table public.docs;

-- AFTER you created your user (Authentication > Users > Add user), make it an admin:
-- insert into public.admins (user_id) select id from auth.users where email = 'YOUR-EMAIL-HERE';

-- table privileges (new Supabase projects do not grant these by default; row security above still decides who sees what)
grant usage on schema public to anon, authenticated, service_role;
grant select on public.docs to anon;
grant select, insert, update, delete on public.docs to authenticated;
grant select on public.admins to authenticated;
-- anon needs this too: the docs policies look inside admins, and Postgres checks every policy on a read (otherwise logged-out visitors get error 42501).
-- Row security on admins still shows anon zero rows.
grant select on public.admins to anon;
grant all on public.docs, public.admins to service_role;
