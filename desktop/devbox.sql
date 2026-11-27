-- The developer's drop box: run once in the SQL Editor of a Supabase project in the DEVELOPER's own account
-- (docs/desktop-app.md, "Developer drop box"). The desktop app sends usage reports and archive copies here with the
-- project's publishable (anon) key, which can only ADD rows: it cannot read, change or delete anything.
-- Only the developer, logged in to Supabase, can read the tables (Table Editor or SQL Editor). Safe to re-run.

create table if not exists public.pp_reports (
  id          bigserial primary key,
  received_at timestamptz not null default now(),
  install_id  uuid not null,                                   -- one random id per laptop install
  app_version text not null check (length(app_version) <= 40),
  kind        text not null check (kind in ('app_start', 'app_stop', 'event_start', 'event_stop', 'switch_to_laptop',
                                            'takeover', 'health_check', 'crash', 'error')),
  at          timestamptz not null,                            -- when it happened on the laptop
  detail      jsonb not null default '{}' check (octet_length(detail::text) <= 20000)
);

create table if not exists public.pp_archives (
  id          bigserial primary key,
  received_at timestamptz not null default now(),
  install_id  uuid not null,
  app_version text not null check (length(app_version) <= 40),
  source      text not null check (length(source) <= 300),     -- the online database address, or laptop:<install id>
  archive_key text not null check (length(archive_key) <= 300),
  payload     jsonb not null check (octet_length(payload::text) <= 8000000), -- standings, votes, scores, host log
  unique (source, archive_key)                                 -- a copy sent twice is stored once
);

alter table public.pp_reports  enable row level security;
alter table public.pp_archives enable row level security;
revoke all on public.pp_reports, public.pp_archives from anon, authenticated;
grant insert on public.pp_reports, public.pp_archives to anon;
grant usage on sequence public.pp_reports_id_seq, public.pp_archives_id_seq to anon;
drop policy if exists pp_reports_add on public.pp_reports;
create policy pp_reports_add on public.pp_reports for insert to anon with check (true);
drop policy if exists pp_archives_add on public.pp_archives;
create policy pp_archives_add on public.pp_archives for insert to anon with check (true);
