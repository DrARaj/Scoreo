-- =====================================================================
-- Pitch Poll — paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again later: it only adds what is missing (upgrades), never deletes data or resets the password.
-- >>> BEFORE RUNNING: change the host password on the line marked below <<<
--
-- Tables live in the private schema `app` (never exposed to the API).
-- Browsers can only call the `public` functions at the bottom.
-- =====================================================================

create schema if not exists app;
revoke all on schema app from public;

-- ---------- tables ----------------------------------------------------

create table if not exists app.event (
  id            int primary key default 1 check (id = 1),
  title         text not null default 'Public Health Innovation Challenge',
  subtitle      text not null default 'Shark Tank-style Innovation Challenge',
  logo_url      text,
  color_primary text not null default '#03314f',
  color_accent  text not null default '#c9965e',
  jury_weight   int  not null default 100 check (jury_weight between 0 and 100),
  criteria      jsonb not null default
    '[{"name":"Innovation","max":10},{"name":"Public-health impact","max":10},{"name":"Feasibility","max":10},{"name":"Scalability","max":10}]',
  current_team  int,
  sound         jsonb not null default '{"enabled": true, "volume": 0.8, "picks": {}}',
  screen        text not null default 'idle'
                check (screen in ('idle','pitch','voting','reveal','leaderboard','winners')),
  host_hash     text not null
);

create table if not exists app.teams (
  id         serial primary key,
  name       text not null,
  pitch      text not null default '',
  position   int  not null default 0,
  opened_at  timestamptz,
  closes_at  timestamptz,
  revealed   boolean not null default false
);

create table if not exists app.jurors (
  id       serial primary key,
  name     text not null,
  token    text not null unique default replace(gen_random_uuid()::text, '-', ''),
  position int  not null default 0
);

create table if not exists app.audience_votes (
  team_id    int  not null references app.teams(id) on delete restrict,
  device_id  uuid not null,
  score      smallint not null check (score between 0 and 10),
  created_at timestamptz not null default now(),
  primary key (team_id, device_id)
);

create table if not exists app.jury_scores (
  team_id    int not null references app.teams(id) on delete restrict,
  juror_id   int not null references app.jurors(id) on delete restrict,
  scores     jsonb not null,          -- [{"name":"Innovation","max":10,"score":8}, ...]
  total      numeric not null,
  max_total  numeric not null check (max_total > 0),
  created_at timestamptz not null default now(),
  primary key (team_id, juror_id)
);

-- Optional sound files the organisers upload themselves (e.g. a track their venue is licensed to play).
create table if not exists app.custom_sounds (
  moment text primary key,
  mime   text not null,
  b64    text not null
);

create table if not exists app.audit_log (
  id     bigserial primary key,
  at     timestamptz not null default now(),
  action text not null,
  detail text not null default ''
);

-- Finished sessions. Written before every "new event"; can never be changed or deleted.
create table if not exists app.archive (
  id       bigserial primary key,
  at       timestamptz not null default now(),
  label    text not null,
  votes    int not null,
  scores   int not null,
  snapshot jsonb not null      -- standings, every audience vote, every jury score, host log
);

alter table app.event          enable row level security;
alter table app.teams          enable row level security;
alter table app.jurors         enable row level security;
alter table app.audience_votes enable row level security;
alter table app.jury_scores    enable row level security;
alter table app.audit_log      enable row level security;
alter table app.archive        enable row level security;
alter table app.custom_sounds  enable row level security;

-- >>> CHANGE THIS PASSWORD <<<
insert into app.event (host_hash)
values (encode(sha256(convert_to('change-me', 'UTF8')), 'hex'))
on conflict (id) do nothing;  -- re-running this file never resets the password

-- upgrades for databases created by an older version of this file
alter table app.event add column if not exists sound jsonb not null default '{"enabled": true, "volume": 0.8, "picks": {}}';
update app.event set subtitle = 'Shark Tank-style Innovation Challenge'
 where subtitle = 'ACIES 2026 · 9th Annual Conclave · IIPH Gandhinagar';
-- 2026-10-16: the audience vote changed from Invest/Pass to a 0–10 score. A session holding Invest/Pass votes is
-- archived first (by the older functions, which still understand them), then the column is replaced.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'app' and table_name = 'audience_votes' and column_name = 'invest') then
    if exists (select 1 from app.audience_votes) or exists (select 1 from app.jury_scores)
       or exists (select 1 from app.teams where opened_at is not null) then
      perform app.new_session('Saved before the audience vote changed to a 0–10 score');
    end if;
    alter table app.audience_votes drop column invest;
    alter table app.audience_votes add column score smallint not null check (score between 0 and 10);
  end if;
end $$;
-- 2026-10-16: the 'winners' screen (podium ceremony)
alter table app.event drop constraint if exists event_screen_check;
alter table app.event add constraint event_screen_check
  check (screen in ('idle','pitch','voting','reveal','leaderboard','winners'));
-- 2026-10-16: once the winners have been shown the event is over: the welcome screen thanks people instead of showing the QR
alter table app.event add column if not exists winners_shown boolean not null default false;
drop function if exists app.team_stats();
drop function if exists public.cast_vote(int, uuid, boolean);
-- 2026-10-22: each judge's designation and institution (host panel; the institution also shows on the reveal)
alter table app.jurors add column if not exists designation text;
alter table app.jurors add column if not exists institution text;
drop function if exists public.admin_save_juror(text, int, text);
-- Round 2: scored by the jury only (jury_weight 100). An existing database is moved to 100 once; the marker column
-- stops every later deploy from undoing a weight the host sets on purpose.
alter table app.event add column if not exists jury_only_r2 boolean default false;
update app.event set jury_weight = 100, jury_only_r2 = true where id = 1 and jury_only_r2 is not true;

-- ---------- votes are append-only --------------------------------------
-- Nobody (not even the host functions) can edit or delete a vote.
-- Only app.new_session (archives first, then wipes) sets the bypass flag.

create or replace function app.forbid_change() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  if coalesce(current_setting('app.allow_wipe', true), '') <> 'on' then
    raise exception 'votes are final and cannot be changed';
  end if;
  return old;
end $$;

drop trigger if exists audience_votes_final on app.audience_votes;
create trigger audience_votes_final before update or delete on app.audience_votes
  for each row execute function app.forbid_change();
drop trigger if exists jury_scores_final on app.jury_scores;
create trigger jury_scores_final before update or delete on app.jury_scores
  for each row execute function app.forbid_change();

create or replace function app.forbid_archive_change() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  raise exception 'archives are permanent and cannot be changed';
end $$;
drop trigger if exists archive_permanent on app.archive;
create trigger archive_permanent before update or delete on app.archive
  for each row execute function app.forbid_archive_change();

-- ---------- helpers (private) -----------------------------------------

create or replace function app.require_host(_pass text) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if not exists (select 1 from event
                 where host_hash = encode(sha256(convert_to(coalesce(_pass, ''), 'UTF8')), 'hex')) then
    raise exception 'wrong host password';
  end if;
end $$;

create or replace function app.log(_action text, _detail text default '') returns void
language sql security definer set search_path = app, pg_temp as $$
  insert into audit_log (action, detail) values (_action, coalesce(_detail, ''));
$$;

create or replace function app.team_label(_team int) returns text
language sql stable security definer set search_path = app, pg_temp as $$
  select coalesce((select name from teams where id = _team), '#' || _team);
$$;

-- Per-team numbers. Public output only exposes these for revealed teams.
create or replace function app.team_stats() returns table (
  team_id int, votes int, avg_score numeric, audience_pct numeric,
  jury_pct numeric, jurors_scored int, final numeric
)
language sql stable security definer set search_path = app, pg_temp as $$
  -- audience_pct = average 0–10 score × 10, so it sits on the same 0–100 scale as the jury
  with a as (
    select team_id, count(*)::int as n, avg(score) * 10 as pct
    from audience_votes group by team_id
  ), j as (
    select team_id, avg(total / max_total * 100) as jury_pct, count(*)::int as n
    from jury_scores group by team_id
  ), w as (select jury_weight from event)
  select t.id,
         coalesce(a.n, 0),
         round(coalesce(a.pct, 0) / 10, 2),
         round(coalesce(a.pct, 0), 1),
         round(coalesce(j.jury_pct, 0), 1),
         coalesce(j.n, 0),
         round(coalesce(j.jury_pct, 0) * w.jury_weight / 100.0
               + coalesce(a.pct, 0) * (100 - w.jury_weight) / 100.0, 2)
  from teams t cross join w
  left join a on a.team_id = t.id
  left join j on j.team_id = t.id;
$$;

-- Everything about the current session, for the archive (jury card links are deliberately left out).
create or replace function app.snapshot() returns jsonb
language sql stable security definer set search_path = app, pg_temp as $$
  select jsonb_build_object(
    'taken_at', now(),
    'event', (select jsonb_build_object('title', title, 'subtitle', subtitle, 'jury_weight', jury_weight, 'criteria', criteria) from event),
    'standings', coalesce((select jsonb_agg(jsonb_build_object('team', t.name, 'revealed', t.revealed,
        'votes', s.votes, 'avg_score', s.avg_score, 'audience_pct', s.audience_pct, 'jury_pct', s.jury_pct,
        'jurors_scored', s.jurors_scored, 'final', s.final) order by s.final desc, s.jury_pct desc)
      from teams t join team_stats() s on s.team_id = t.id), '[]'),
    'audience', coalesce((select jsonb_agg(jsonb_build_object('team', t.name, 'device', left(md5(v.device_id::text), 10),
        'score', v.score, 'at', v.created_at) order by v.created_at)
      from audience_votes v join teams t on t.id = v.team_id), '[]'),
    'jury', coalesce((select jsonb_agg(jsonb_build_object('team', t.name, 'juror', j.name, 'scores', s.scores,
        'total', s.total, 'max_total', s.max_total, 'at', s.created_at) order by s.created_at)
      from jury_scores s join teams t on t.id = s.team_id join jurors j on j.id = s.juror_id), '[]'),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', at, 'action', action, 'detail', detail) order by id)
      from audit_log), '[]'));
$$;

-- Archive the current session (if anything happened in it), then start a clean one.
-- Keeps teams, judges (and their card links), criteria, branding and the password.
create or replace function app.new_session(_label text) returns bigint
language plpgsql security definer set search_path = app, pg_temp as $$
declare aid bigint; nv int; nj int;
begin
  select count(*) into nv from audience_votes;
  select count(*) into nj from jury_scores;
  if nv > 0 or nj > 0 or exists (select 1 from teams where opened_at is not null) then
    insert into archive (label, votes, scores, snapshot) values (_label, nv, nj, snapshot()) returning id into aid;
  end if;
  perform set_config('app.allow_wipe', 'on', true);
  delete from audience_votes where true;
  delete from jury_scores where true;
  perform set_config('app.allow_wipe', 'off', true);
  update teams set opened_at = null, closes_at = null, revealed = false where true;
  update event set current_team = null, screen = 'idle', winners_shown = false where id = 1;
  delete from audit_log where true;  -- it is inside the archive
  perform log('new_session', case when aid is null then 'started (nothing to archive)'
    else 'previous session saved as archive #' || aid || ' (' || nv || ' audience votes, ' || nj || ' jury scores)' end);
  return aid;
end $$;

-- Replace this database's event with a copy made by public.admin_export. The laptop backup (local/server.mjs --mirror)
-- does this every few seconds while the online site runs, so it can take over with every team, judge card, vote and
-- score in place. Private: only the laptop server calls it, never a browser. Archives are left alone.
create or replace function app.import_state(_s jsonb) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform set_config('app.allow_wipe', 'on', true);
  delete from audience_votes where true;
  delete from jury_scores where true;
  perform set_config('app.allow_wipe', 'off', true);
  delete from teams where true; delete from jurors where true; delete from audit_log where true; delete from event where true;
  insert into event select * from jsonb_populate_record(null::event, _s -> 'event');
  insert into teams select * from jsonb_populate_recordset(null::teams, _s -> 'teams');
  insert into jurors select * from jsonb_populate_recordset(null::jurors, _s -> 'jurors');
  insert into audience_votes select * from jsonb_populate_recordset(null::audience_votes, _s -> 'votes');
  insert into jury_scores select * from jsonb_populate_recordset(null::jury_scores, _s -> 'scores');
  insert into audit_log select * from jsonb_populate_recordset(null::audit_log, _s -> 'log');
  -- new teams, judges and log lines added after a takeover continue after the copied ones
  perform setval(pg_get_serial_sequence('app.teams', 'id'), coalesce((select max(id) from teams), 0) + 1, false);
  perform setval(pg_get_serial_sequence('app.jurors', 'id'), coalesce((select max(id) from jurors), 0) + 1, false);
  perform setval(pg_get_serial_sequence('app.audit_log', 'id'), coalesce((select max(id) from audit_log), 0) + 1, false);
  if jsonb_typeof(_s -> 'sounds') = 'array' then
    delete from custom_sounds where true;
    insert into custom_sounds select * from jsonb_populate_recordset(null::custom_sounds, _s -> 'sounds');
  end if;
end $$;

revoke all on all functions in schema app from public;

-- =====================================================================
-- PUBLIC API (callable by browsers with the publishable/anon key)
-- =====================================================================

-- Audience/screen heartbeat: what is on now + server clock.
create or replace function public.get_state(_device uuid default null) returns jsonb
language sql stable security definer set search_path = app, pg_temp as $$
  select jsonb_build_object(
    'now', now(),
    'event', jsonb_build_object(
      'title', e.title, 'subtitle', e.subtitle, 'logo_url', e.logo_url,
      'color_primary', e.color_primary, 'color_accent', e.color_accent,
      'jury_weight', e.jury_weight, 'screen', e.screen, 'sound', e.sound, 'winners_shown', e.winners_shown,
      'custom_sounds', coalesce((select jsonb_agg(moment order by moment) from custom_sounds), '[]')),
    'team', case when t.id is null then null else jsonb_build_object(
      'id', t.id, 'name', t.name, 'pitch', t.pitch,
      'opened_at', t.opened_at, 'closes_at', t.closes_at, 'revealed', t.revealed,
      'open', t.opened_at is not null and now() < t.closes_at,
      'votes', (select count(*) from audience_votes v where v.team_id = t.id),
      -- the real average only once voting has closed: while it is open nobody (projector or phone) may see it.
      -- Every phone polls this about once a second while voting, so it stays cheap.
      'avg_score', case when t.opened_at is not null and now() >= t.closes_at
                   then (select round(coalesce(avg(score), 0), 2) from audience_votes v where v.team_id = t.id) end,
      'jury_done', (select count(*) from jury_scores s where s.team_id = t.id),
      'my_vote', (select v.score from audience_votes v
                  where v.team_id = t.id and v.device_id = _device)) end)
  from event e left join teams t on t.id = e.current_team;
$$;

-- One vote per device per team; only while that team's voting is open.
create or replace function public.cast_vote(_team int, _device uuid, _score int) returns text
language plpgsql security definer set search_path = app, pg_temp as $$
declare t teams;
begin
  if _device is null or _score is null or _score not between 0 and 10 then raise exception 'invalid vote'; end if;
  select * into t from teams where id = _team;
  if t.id is null or t.id is distinct from (select current_team from event)
     or t.opened_at is null or now() >= t.closes_at then
    raise exception 'voting is closed';
  end if;
  if (select jury_weight from event) = 100 then raise exception 'this round is scored by the jury only'; end if;
  insert into audience_votes (team_id, device_id, score) values (_team, _device, _score)
    on conflict do nothing;
  return case when found then 'ok' else 'already' end;
end $$;

-- Jury: who am I, what can I score.
create or replace function public.jury_get(_token text) returns jsonb
language plpgsql stable security definer set search_path = app, pg_temp as $$
declare j jurors;
begin
  select * into j from jurors where token = _token;
  if j.id is null then raise exception 'invalid jury link'; end if;
  return jsonb_build_object(
    'juror', j.name,
    'criteria', (select criteria from event),
    'current_team', (select current_team from event),
    'teams', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'pitch', t.pitch,
        'can_score', t.opened_at is not null and not t.revealed,
        'submitted', s.team_id is not null, 'total', s.total, 'max_total', s.max_total)
        order by t.position, t.id)
      from teams t left join jury_scores s on s.team_id = t.id and s.juror_id = j.id), '[]'));
end $$;

-- Jury: submit once per team, any time after the team's voting opened and before reveal.
create or replace function public.jury_submit(_token text, _team int, _scores jsonb) returns text
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  j jurors; t teams; crit jsonb; c jsonb; v numeric;
  tot numeric := 0; mx numeric := 0; res jsonb := '[]';
begin
  select * into j from jurors where token = _token;
  if j.id is null then raise exception 'invalid jury link'; end if;
  select * into t from teams where id = _team;
  if t.id is null or t.opened_at is null then raise exception 'this pitch has not started'; end if;
  if t.revealed then raise exception 'results already revealed — scoring closed'; end if;
  if exists (select 1 from jury_scores where team_id = _team and juror_id = j.id) then
    return 'already';
  end if;
  select criteria into crit from event;
  if jsonb_typeof(_scores) is distinct from 'array'
     or jsonb_array_length(_scores) <> jsonb_array_length(crit) then
    raise exception 'scores do not match the criteria';
  end if;
  for i in 0 .. jsonb_array_length(crit) - 1 loop
    c := crit -> i;
    begin
      v := (_scores ->> i)::numeric;
    exception when others then
      raise exception 'score for % is not a number', c ->> 'name';
    end;
    if v is null or v < 0 or v > (c ->> 'max')::numeric then
      raise exception 'score for % must be 0–%', c ->> 'name', c ->> 'max';
    end if;
    tot := tot + v;
    mx  := mx + (c ->> 'max')::numeric;
    res := res || jsonb_build_array(jsonb_build_object(
             'name', c ->> 'name', 'max', (c ->> 'max')::numeric, 'score', v));
  end loop;
  insert into jury_scores (team_id, juror_id, scores, total, max_total)
    values (_team, j.id, res, tot, mx);
  perform log('jury_submit', j.name || ' scored ' || t.name);
  return 'ok';
end $$;

-- Public results: revealed teams in full; others only show vote counts. The host log is in admin_get.
create or replace function public.get_results() returns jsonb
language sql stable security definer set search_path = app, pg_temp as $$
  select jsonb_build_object(
    'now', now(),
    'event', (select jsonb_build_object('title', title, 'subtitle', subtitle, 'logo_url', logo_url,
              'color_primary', color_primary, 'color_accent', color_accent,
              'jury_weight', jury_weight, 'criteria', criteria, 'screen', screen,
              'current_team', current_team) from event),
    'jurors', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name)
                        order by position, id) from jurors), '[]'),
    'teams', coalesce((select jsonb_agg(
        jsonb_build_object('id', t.id, 'name', t.name, 'pitch', t.pitch, 'position', t.position,
          'revealed', t.revealed, 'opened', t.opened_at is not null,
          'votes', s.votes, 'jurors_scored', s.jurors_scored)
        || case when t.revealed then jsonb_build_object(
             'avg_score', s.avg_score, 'audience_pct', s.audience_pct,
             'jury_pct', s.jury_pct, 'final', s.final,
             'jury', coalesce((select jsonb_agg(jsonb_build_object(
                        'juror', ju.name, 'institution', ju.institution, 'total', js.total, 'max_total', js.max_total,
                        'scores', js.scores) order by ju.position, ju.id)
                      from jury_scores js join jurors ju on ju.id = js.juror_id
                      where js.team_id = t.id), '[]'))
           else '{}'::jsonb end
        order by t.position, t.id)
      from teams t join team_stats() s on s.team_id = t.id), '[]'));
$$;

-- Raw ballots of revealed teams, for CSV export (host only). Device ids are shortened hashes.
drop function if exists public.get_ballots();
create or replace function public.admin_get_ballots(_pass text) returns jsonb
language plpgsql stable security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  return jsonb_build_object(
    'audience', coalesce((select jsonb_agg(jsonb_build_object(
        'team', t.name, 'device', left(md5(v.device_id::text), 10),
        'score', v.score, 'at', v.created_at)
        order by t.position, t.id, v.created_at)
      from audience_votes v join teams t on t.id = v.team_id where t.revealed), '[]'),
    'jury', coalesce((select jsonb_agg(jsonb_build_object(
        'team', t.name, 'juror', j.name, 'scores', s.scores,
        'total', s.total, 'max_total', s.max_total, 'at', s.created_at)
        order by t.position, t.id, j.position, j.id)
      from jury_scores s join teams t on t.id = s.team_id join jurors j on j.id = s.juror_id
      where t.revealed), '[]'));
end $$;

-- ---------- host functions (password required) ------------------------

create or replace function public.admin_get(_pass text) returns jsonb
language plpgsql stable security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  return public.get_results() || jsonb_build_object(
    'jurors', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name,
                 'designation', designation, 'institution', institution,
                 'token', token, 'position', position) order by position, id) from jurors), '[]'),
    'team_rows', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
                 'pitch', t.pitch, 'position', t.position, 'opened_at', t.opened_at,
                 'closes_at', t.closes_at, 'revealed', t.revealed,
                 'votes', s.votes, 'jurors_scored', s.jurors_scored)
                 order by t.position, t.id)
                 from teams t join team_stats() s on s.team_id = t.id), '[]'),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', at, 'action', action, 'detail', detail)
                     order by id desc) from audit_log), '[]'));
end $$;

create or replace function public.admin_set_event(
  _pass text, _title text, _subtitle text, _logo_url text,
  _color_primary text, _color_accent text, _jury_weight int, _criteria jsonb
) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare c jsonb;
begin
  perform require_host(_pass);
  if jsonb_typeof(_criteria) is distinct from 'array' or jsonb_array_length(_criteria) = 0 then
    raise exception 'add at least one criterion';
  end if;
  for c in select * from jsonb_array_elements(_criteria) loop
    if btrim(coalesce(c ->> 'name', '')) = ''
       or coalesce(c ->> 'max', '') !~ '^\d+(\.\d+)?$' or (c ->> 'max')::numeric <= 0 then
      raise exception 'each criterion needs a name and a max above 0';
    end if;
  end loop;
  if _jury_weight is null or _jury_weight not between 0 and 100 then
    raise exception 'jury weight must be 0–100';
  end if;
  if (select criteria from event) is distinct from _criteria then
    perform log(case when exists (select 1 from jury_scores)
                     then 'criteria_changed_after_scoring' else 'criteria_changed' end,
                _criteria::text);
  end if;
  if (select jury_weight from event) <> _jury_weight then
    perform log('jury_weight', (select jury_weight from event) || '% → ' || _jury_weight || '%');
  end if;
  update event set
    title = coalesce(nullif(btrim(_title), ''), title),
    subtitle = coalesce(_subtitle, ''),
    logo_url = nullif(btrim(coalesce(_logo_url, '')), ''),
    color_primary = coalesce(nullif(btrim(_color_primary), ''), color_primary),
    color_accent = coalesce(nullif(btrim(_color_accent), ''), color_accent),
    jury_weight = _jury_weight,
    criteria = _criteria where id = 1;
end $$;

create or replace function public.admin_change_password(_pass text, _new text) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  if length(coalesce(_new, '')) < 8 then raise exception 'new password needs 8+ characters'; end if;
  update event set host_hash = encode(sha256(convert_to(_new, 'UTF8')), 'hex') where id = 1;
  perform log('password_changed');
end $$;

create or replace function public.admin_save_team(_pass text, _id int, _name text, _pitch text, _position int)
returns int
language plpgsql security definer set search_path = app, pg_temp as $$
declare new_id int;
begin
  perform require_host(_pass);
  if btrim(coalesce(_name, '')) = '' then raise exception 'team name required'; end if;
  if _id is null then
    insert into teams (name, pitch, position)
      values (btrim(_name), coalesce(_pitch, ''),
              coalesce(_position, (select coalesce(max(position), 0) + 1 from teams)))
      returning id into new_id;
    perform log('team_added', btrim(_name));
    return new_id;
  end if;
  if (select name from teams where id = _id) is distinct from btrim(_name) then
    perform log('team_renamed', team_label(_id) || ' → ' || btrim(_name));
  end if;
  update teams set name = btrim(_name), pitch = coalesce(_pitch, ''),
                   position = coalesce(_position, position)
   where id = _id;
  return _id;
end $$;

create or replace function public.admin_delete_team(_pass text, _id int) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  if exists (select 1 from audience_votes where team_id = _id)
     or exists (select 1 from jury_scores where team_id = _id) then
    raise exception 'this team already has votes and cannot be deleted';
  end if;
  perform log('team_deleted', team_label(_id));
  update event set current_team = null where current_team = _id;
  delete from teams where id = _id;
end $$;

create or replace function public.admin_save_juror(_pass text, _id int, _name text,
  _designation text default null, _institution text default null) returns int
language plpgsql security definer set search_path = app, pg_temp as $$
declare new_id int;
begin
  perform require_host(_pass);
  if btrim(coalesce(_name, '')) = '' then raise exception 'juror name required'; end if;
  if _id is null then
    insert into jurors (name, designation, institution, position)
      values (btrim(_name), nullif(btrim(_designation), ''), nullif(btrim(_institution), ''),
              (select coalesce(max(position), 0) + 1 from jurors))
      returning id into new_id;
    perform log('juror_added', btrim(_name));
    return new_id;
  end if;
  if (select name from jurors where id = _id) is distinct from btrim(_name) then
    perform log('juror_renamed', coalesce((select name from jurors where id = _id), '#' || _id) || ' → ' || btrim(_name));
  end if;
  update jurors set name = btrim(_name), designation = nullif(btrim(_designation), ''),
                    institution = nullif(btrim(_institution), '') where id = _id;
  return _id;
end $$;

create or replace function public.admin_delete_juror(_pass text, _id int) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  if exists (select 1 from jury_scores where juror_id = _id) then
    raise exception 'this juror has already scored and cannot be removed';
  end if;
  perform log('juror_removed', (select name from jurors where id = _id));
  delete from jurors where id = _id;
end $$;

-- What the projector shows. _team optional (sets the "current" pitch).
create or replace function public.admin_set_screen(_pass text, _screen text, _team int default null) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  if _team is not null and not exists (select 1 from teams where id = _team) then
    raise exception 'no such team';
  end if;
  -- moving to another team closes any voting still open
  if _team is not null and _team is distinct from (select current_team from event) then
    update teams set closes_at = now() where closes_at > now();
  end if;
  update event set screen = _screen, current_team = coalesce(_team, current_team),
                   winners_shown = winners_shown or _screen = 'winners' where id = 1;
  perform log('screen', _screen || coalesce(' · ' || team_label(_team), ''));
end $$;

-- Open (or re-open, before reveal) voting for a team for _seconds.
create or replace function public.admin_open_voting(_pass text, _team int, _seconds int) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare t teams;
begin
  perform require_host(_pass);
  select * into t from teams where id = _team;
  if t.id is null then raise exception 'no such team'; end if;
  if t.revealed then raise exception 'results already revealed — voting cannot reopen'; end if;
  if coalesce(_seconds, 0) not between 5 and 900 then raise exception 'timer must be 5–900 s'; end if;
  update teams set closes_at = now() where id <> _team and closes_at > now();
  update teams set opened_at = coalesce(opened_at, now()),
                   closes_at = now() + make_interval(secs => _seconds)
   where id = _team;
  update event set current_team = _team, screen = 'voting' where id = 1;
  perform log(case when t.opened_at is null then 'voting_opened' else 'voting_reopened' end,
              t.name || ' · ' || _seconds || ' s');
end $$;

create or replace function public.admin_extend(_pass text, _seconds int) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare t teams;
begin
  perform require_host(_pass);
  select * into t from teams where id = (select current_team from event);
  if t.id is null or t.opened_at is null then raise exception 'voting has not started'; end if;
  if t.revealed then raise exception 'results already revealed'; end if;
  if coalesce(_seconds, 0) not between 5 and 600 then raise exception 'extend by 5–600 s'; end if;
  update teams set closes_at = greatest(closes_at, now()) + make_interval(secs => _seconds)
   where id = t.id;
  update event set screen = 'voting' where id = 1;
  perform log('voting_extended', t.name || ' +' || _seconds || ' s');
end $$;

create or replace function public.admin_close_now(_pass text) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare t teams;
begin
  perform require_host(_pass);
  select * into t from teams where id = (select current_team from event);
  if t.id is null or t.closes_at is null or t.closes_at <= now() then return; end if;
  update teams set closes_at = now() where id = t.id;
  perform log('voting_closed_early', t.name);
end $$;

-- Lock and show results for the current team. Ends jury scoring for it.
create or replace function public.admin_reveal(_pass text) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare t teams;
begin
  perform require_host(_pass);
  select * into t from teams where id = (select current_team from event);
  if t.id is null or t.opened_at is null then raise exception 'voting has not started'; end if;
  if now() < t.closes_at then raise exception 'close voting before revealing'; end if;
  if not t.revealed then
    update teams set revealed = true where id = t.id;
    perform log('revealed', t.name || ' · ' ||
      (select votes || ' votes, average ' || avg_score || '/10 · jury ' || jury_pct || '% (' || jurors_scored ||
              ' judges) · final ' || final from team_stats() where team_id = t.id));
  end if;
  update event set screen = 'reveal' where id = 1;
end $$;

-- "Start new event": archives the current session (permanently), then clears votes, scores and the log.
create or replace function public.admin_reset_all(_pass text, _confirm text) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  if _confirm is distinct from 'RESET' then raise exception 'type RESET to confirm'; end if;
  perform new_session('Host started a new event');
end $$;

create or replace function public.admin_list_archives(_pass text) returns jsonb
language plpgsql stable security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', at, 'label', label, 'votes', votes, 'scores', scores,
    'title', snapshot -> 'event' ->> 'title') order by id desc) from archive), '[]');
end $$;

create or replace function public.admin_get_archive(_pass text, _id bigint) returns jsonb
language plpgsql stable security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  return (select snapshot || jsonb_build_object('id', id, 'archived_at', at, 'label', label) from archive where id = _id);
end $$;

-- Full copy of the running event for the laptop backup (see app.import_state): teams, judges with their card codes,
-- every vote and score, the log and the password hash. Custom sound files (up to megabytes) only when asked: the copy
-- carries their signature, and the laptop fetches them again only when it changes.
create or replace function public.admin_export(_pass text, _sounds boolean default false) returns jsonb
language plpgsql stable security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  return jsonb_build_object(
    'event', (select to_jsonb(e) from event e),
    'teams', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from teams t), '[]'),
    'jurors', coalesce((select jsonb_agg(to_jsonb(j) order by j.id) from jurors j), '[]'),
    'votes', coalesce((select jsonb_agg(to_jsonb(v) order by v.team_id, v.device_id) from audience_votes v), '[]'),
    'scores', coalesce((select jsonb_agg(to_jsonb(s) order by s.team_id, s.juror_id) from jury_scores s), '[]'),
    'log', coalesce((select jsonb_agg(to_jsonb(l) order by l.id) from audit_log l), '[]'),
    'sounds_sig', coalesce((select md5(string_agg(moment || mime || md5(b64), ',' order by moment)) from custom_sounds), ''),
    'sounds', case when _sounds then coalesce((select jsonb_agg(to_jsonb(c) order by c.moment) from custom_sounds c), '[]') end);
end $$;

-- ---------- sound ------------------------------------------------------
create or replace function public.admin_set_sound(_pass text, _sound jsonb) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare v numeric; k text; c text;
begin
  perform require_host(_pass);
  if jsonb_typeof(_sound -> 'enabled') is distinct from 'boolean' then raise exception 'sound.enabled must be true or false'; end if;
  v := (_sound ->> 'volume')::numeric;
  if v is null or v < 0 or v > 1 then raise exception 'sound volume must be 0–1'; end if;
  if jsonb_typeof(coalesce(_sound -> 'picks', '{}')) is distinct from 'object' then raise exception 'sound.picks must be an object'; end if;
  for k, c in select key, value from jsonb_each_text(coalesce(_sound -> 'picks', '{}')) loop
    if c not in ('gen', 'rec', 'custom', 'off') then raise exception 'sound for % must be gen, rec, custom or off', k; end if;
  end loop;
  update event set sound = jsonb_build_object('enabled', _sound -> 'enabled', 'volume', v, 'picks', coalesce(_sound -> 'picks', '{}')) where id = 1;
end $$;

-- Upload (or with _b64 = null, remove) a custom sound for one moment. Max ~3 MB of audio.
create or replace function public.admin_set_custom_sound(_pass text, _moment text, _mime text, _b64 text) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform require_host(_pass);
  if coalesce(_moment, '') !~ '^[a-zA-Z]{1,30}$' then raise exception 'invalid moment'; end if;
  if _b64 is null then
    delete from custom_sounds where moment = _moment;
    perform log('custom_sound_removed', _moment);
    return;
  end if;
  if coalesce(_mime, '') !~ '^audio/[a-z0-9.+-]+$' then raise exception 'only audio files can be uploaded'; end if;
  if length(_b64) > 4200000 then raise exception 'sound file too large (max about 3 MB)'; end if;
  insert into custom_sounds (moment, mime, b64) values (_moment, _mime, _b64)
    on conflict (moment) do update set mime = excluded.mime, b64 = excluded.b64;
  perform log('custom_sound_uploaded', _moment);
end $$;

create or replace function public.get_custom_sound(_moment text) returns jsonb
language sql stable security definer set search_path = app, pg_temp as $$
  select jsonb_build_object('mime', mime, 'b64', b64) from custom_sounds where moment = _moment;
$$;

-- ---------- permissions ----------------------------------------------
-- Browsers call these with the publishable key (role anon). Nobody signs in, so the signed-in role gets nothing
-- (Supabase grants it new functions by default, hence the explicit revoke).
revoke all on all functions in schema public from public;
revoke all on all functions in schema public from authenticated;
grant execute on function
  public.get_state(uuid), public.cast_vote(int, uuid, int),
  public.jury_get(text), public.jury_submit(text, int, jsonb),
  public.get_results(), public.admin_get_ballots(text),
  public.admin_get(text), public.admin_set_event(text, text, text, text, text, text, int, jsonb),
  public.admin_change_password(text, text),
  public.admin_save_team(text, int, text, text, int), public.admin_delete_team(text, int),
  public.admin_save_juror(text, int, text, text, text), public.admin_delete_juror(text, int),
  public.admin_set_screen(text, text, int), public.admin_open_voting(text, int, int),
  public.admin_extend(text, int), public.admin_close_now(text), public.admin_reveal(text),
  public.admin_reset_all(text, text), public.admin_list_archives(text), public.admin_get_archive(text, bigint),
  public.admin_export(text, boolean),
  public.admin_set_sound(text, jsonb), public.admin_set_custom_sound(text, text, text, text), public.get_custom_sound(text)
to anon;
