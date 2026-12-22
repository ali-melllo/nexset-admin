-- Volleyball Crew v5: games at spots, join/leave, per-game court and live score, team roster links, leave team.
-- Run AFTER schema.sql, schema_v2.sql, schema_v3.sql and schema_v4_security.sql. Safe to re-run. Existing data is kept.

-- ---------------------------------------------------------------- spots: indoor / outdoor (entry is free when price_toman = 0)
alter table spots add column if not exists environment text not null default 'outdoor';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'spots_environment_chk') then
    alter table spots add constraint spots_environment_chk check (environment in ('indoor','outdoor'));
    update spots set environment = 'indoor' where surface ilike 'indoor%';
  end if;
end $$;

-- ---------------------------------------------------------------- games
create table if not exists spot_games (
  id uuid primary key default gen_random_uuid(),
  spot_id text not null references spots(id) on delete cascade,
  created_by text not null references players(id) on delete cascade,
  title text not null default '', notes text not null default '',
  starts_at timestamptz not null, duration_min int not null default 90 check (duration_min between 30 and 300),
  format text not null default '6v6' check (format in ('3v3','4v4','6v6')),
  max_players int not null default 12 check (max_players between 6 and 30),
  status text not null default 'open' check (status in ('open','live','finished','cancelled')),
  score jsonb not null default '{"a":0,"b":0,"set":1,"sets":[],"setsToWin":2,"winner":null}',
  created_at timestamptz not null default now()
);
create index if not exists spot_games_spot on spot_games (spot_id, starts_at);
create table if not exists game_players (
  game_id uuid not null references spot_games(id) on delete cascade, player_id text not null references players(id) on delete cascade,
  joined_at timestamptz not null default now(), primary key (game_id, player_id)
);
create table if not exists game_slots (
  game_id uuid not null references spot_games(id) on delete cascade, slot text not null, player_id text not null references players(id) on delete cascade,
  primary key (game_id, slot), unique (game_id, player_id)
);
do $$ declare t text; begin
  foreach t in array array['spot_games','game_players','game_slots'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using (true)', t || '_read', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke insert, update, delete on %I from authenticated', t); -- all writes go through the functions below
    begin execute format('alter publication supabase_realtime add table public.%I', t); exception when duplicate_object then null; end;
  end loop;
end $$;

-- ---------------------------------------------------------------- read models (security_invoker: the caller's row level security applies)
drop view if exists game_cards;
create view game_cards with (security_invoker = on) as
select g.id, g.spot_id, g.created_by, g.title, g.notes, g.starts_at, g.duration_min, g.format, g.max_players, g.status, g.score, g.created_at,
  (g.starts_at + make_interval(mins => g.duration_min)) as ends_at,
  (g.status in ('open','live') and g.starts_at + make_interval(mins => g.duration_min) > now()) as is_active,
  s.name as spot_name, s.area as spot_area, s.description as spot_description, s.lat, s.lng, s.image_url, s.environment, s.surface, s.price_toman, s.rating, s.hours, s.courts, s.features,
  case when s.price_toman > 0 then 'paid' else 'free' end as entry,
  (select count(*) from game_players gp where gp.game_id = g.id)::int as players_count,
  exists (select 1 from game_players gp where gp.game_id = g.id and gp.player_id = me()) as joined,
  (select p.name from players p where p.id = g.created_by) as host_name
from spot_games g join spots s on s.id = g.spot_id;
drop view if exists spot_cards;
create view spot_cards with (security_invoker = on) as
select s.*, case when s.price_toman > 0 then 'paid' else 'free' end as entry,
  (select count(*) from spot_games g where g.spot_id = s.id and g.status in ('open','live') and g.starts_at + make_interval(mins => g.duration_min) > now())::int as open_games,
  (select min(g.starts_at) from spot_games g where g.spot_id = s.id and g.status in ('open','live') and g.starts_at + make_interval(mins => g.duration_min) > now()) as next_game_at
from spots s;
revoke all on game_cards, spot_cards from anon;
grant select on game_cards, spot_cards to authenticated;

-- ---------------------------------------------------------------- game functions (identity always comes from the session)
create or replace function game_needed(p_format text) returns int language sql immutable as $$ select case p_format when '3v3' then 6 when '4v4' then 8 else 12 end $$;

create or replace function create_game(p_spot text, p_starts timestamptz, p_format text, p_max int, p_title text, p_notes text, p_duration int default 90) returns json
language plpgsql security definer set search_path = public as $$
declare uid text := me(); g spot_games%rowtype;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  if not rate_limit('creategame:' || uid, 10, 3600) then raise exception 'You created too many games. Try again later.'; end if;
  if not exists (select 1 from spots where id = p_spot) then raise exception 'Choose a spot.'; end if;
  if p_format not in ('3v3','4v4','6v6') then raise exception 'Invalid game type.'; end if;
  if p_starts is null or p_starts < now() - interval '30 minutes' then raise exception 'Pick a start time in the future.'; end if;
  if p_starts > now() + interval '60 days' then raise exception 'Games can be created up to 60 days ahead.'; end if;
  if p_max is null or p_max < game_needed(p_format) or p_max > 30 then raise exception 'Max players must be % to 30 for this game type.', game_needed(p_format); end if;
  if p_duration is null or p_duration not between 30 and 300 then raise exception 'Duration must be 30 to 300 minutes.'; end if;
  if length(coalesce(p_title, '')) > 60 or length(coalesce(p_notes, '')) > 300 then raise exception 'Title or notes are too long.'; end if;
  insert into spot_games (spot_id, created_by, title, notes, starts_at, duration_min, format, max_players)
    values (p_spot, uid, trim(coalesce(p_title, '')), trim(coalesce(p_notes, '')), p_starts, p_duration, p_format, p_max) returning * into g;
  insert into game_players (game_id, player_id) values (g.id, uid);
  return row_to_json(g);
end $$;

create or replace function join_game(p_game uuid) returns void language plpgsql security definer set search_path = public as $$
declare uid text := me(); g spot_games%rowtype;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  select * into g from spot_games where id = p_game for update;
  if not found then raise exception 'Game not found.'; end if;
  if g.status in ('finished','cancelled') then raise exception 'This game is closed.'; end if;
  if exists (select 1 from game_players where game_id = p_game and player_id = uid) then return; end if;
  if (select count(*) from game_players where game_id = p_game) >= g.max_players then raise exception 'This game is full.'; end if;
  insert into game_players (game_id, player_id) values (p_game, uid);
end $$;

-- Leaving frees your court position. If the host leaves, the next player who joined becomes host; if nobody is left the game is cancelled.
create or replace function leave_game(p_game uuid) returns void language plpgsql security definer set search_path = public as $$
declare uid text := me(); g spot_games%rowtype; nxt text;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  select * into g from spot_games where id = p_game for update;
  if not found then raise exception 'Game not found.'; end if;
  if g.status = 'finished' then raise exception 'This game is finished.'; end if;
  delete from game_slots where game_id = p_game and player_id = uid;
  delete from game_players where game_id = p_game and player_id = uid;
  if g.created_by = uid then
    select player_id into nxt from game_players where game_id = p_game order by joined_at limit 1;
    if nxt is null then update spot_games set status = 'cancelled' where id = p_game;
    else update spot_games set created_by = nxt where id = p_game; end if;
  end if;
end $$;

create or replace function cancel_game(p_game uuid) returns void language plpgsql security definer set search_path = public as $$
declare g spot_games%rowtype;
begin
  select * into g from spot_games where id = p_game for update;
  if not found then raise exception 'Game not found.'; end if;
  if not (g.created_by = me() or is_staff()) then raise exception 'Only the host can cancel this game.'; end if;
  delete from game_slots where game_id = p_game;
  update spot_games set status = 'cancelled' where id = p_game;
end $$;

create or replace function set_game_status(p_game uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare g spot_games%rowtype;
begin
  if p_status not in ('open','live','finished') then raise exception 'Invalid status.'; end if;
  select * into g from spot_games where id = p_game for update;
  if not found then raise exception 'Game not found.'; end if;
  if not (g.created_by = me() or is_staff()) then raise exception 'Only the host can do this.'; end if;
  if g.status = 'cancelled' then raise exception 'This game was cancelled.'; end if;
  update spot_games set status = p_status where id = p_game;
end $$;

-- Take a court position. p_player is null for yourself; the host (or staff) may place any player who joined.
create or replace function game_place(p_game uuid, p_slot text, p_player text default null) returns void language plpgsql security definer set search_path = public as $$
declare uid text := me(); g spot_games%rowtype; tgt text; host boolean;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  select * into g from spot_games where id = p_game for update;
  if not found then raise exception 'Game not found.'; end if;
  if g.status in ('finished','cancelled') then raise exception 'This game is closed.'; end if;
  host := g.created_by = uid or is_staff();
  tgt := coalesce(p_player, uid);
  if tgt <> uid and not host then raise exception 'Only the host can move other players.'; end if;
  if p_slot !~ '^[AB][1-6]$' or substr(p_slot, 2)::int > (game_needed(g.format) / 2) then raise exception 'Invalid position.'; end if;
  if not exists (select 1 from game_players where game_id = p_game and player_id = tgt) then
    if tgt <> uid then raise exception 'That player has not joined this game.'; end if;
    if (select count(*) from game_players where game_id = p_game) >= g.max_players then raise exception 'This game is full.'; end if;
    insert into game_players (game_id, player_id) values (p_game, tgt);
  end if;
  if exists (select 1 from game_slots where game_id = p_game and slot = p_slot and player_id <> tgt) then
    if not host then raise exception 'That position is taken.'; end if;
    delete from game_slots where game_id = p_game and slot = p_slot;
  end if;
  delete from game_slots where game_id = p_game and player_id = tgt;
  insert into game_slots (game_id, slot, player_id) values (p_game, p_slot, tgt);
end $$;

create or replace function game_free_slot(p_game uuid, p_slot text) returns void language plpgsql security definer set search_path = public as $$
declare g spot_games%rowtype; owner text;
begin
  select * into g from spot_games where id = p_game for update;
  if not found then raise exception 'Game not found.'; end if;
  select player_id into owner from game_slots where game_id = p_game and slot = p_slot;
  if owner is null then return; end if;
  if not (owner = me() or g.created_by = me() or is_staff()) then raise exception 'Only the host can free this position.'; end if;
  delete from game_slots where game_id = p_game and slot = p_slot;
end $$;

-- Host only: replace the whole court (random teams, clear). Only players who joined are accepted.
create or replace function game_set_court(p_game uuid, p_map jsonb) returns void language plpgsql security definer set search_path = public as $$
declare g spot_games%rowtype;
begin
  select * into g from spot_games where id = p_game for update;
  if not found then raise exception 'Game not found.'; end if;
  if not (g.created_by = me() or is_staff()) then raise exception 'Only the host can arrange teams.'; end if;
  if g.status in ('finished','cancelled') then raise exception 'This game is closed.'; end if;
  delete from game_slots where game_id = p_game;
  insert into game_slots (game_id, slot, player_id)
    select p_game, k, v from jsonb_each_text(coalesce(p_map, '{}'::jsonb)) as t(k, v)
    where k ~ '^[AB][1-6]$' and substr(k, 2)::int <= (game_needed(g.format) / 2) and exists (select 1 from game_players gp where gp.game_id = p_game and gp.player_id = v);
end $$;

-- Live score of ONE game, kept in spot_games.score. Row lock = two scorers never overwrite each other. 25 points (15 in a deciding set), win by 2, best of 3.
create or replace function game_score(p_game uuid, p_side text, p_delta int) returns jsonb language plpgsql security definer set search_path = public as $$
declare g spot_games%rowtype; s jsonb; a int; b int; t int; sets jsonb; wa int; wb int; stw int; win text; setn int;
begin
  select * into g from spot_games where id = p_game for update;
  if not found then raise exception 'Game not found.'; end if;
  if not (g.created_by = me() or is_staff()) then raise exception 'Only the host can keep the score.'; end if;
  if g.status in ('finished','cancelled') then raise exception 'This game is closed.'; end if;
  if p_side not in ('A','B') or p_delta not in (-1, 1) then raise exception 'Invalid score change.'; end if;
  s := g.score;
  if s->>'winner' is not null then return s; end if;
  a := (s->>'a')::int; b := (s->>'b')::int; stw := (s->>'setsToWin')::int; setn := (s->>'set')::int; sets := s->'sets';
  if p_side = 'A' then a := greatest(0, a + p_delta); else b := greatest(0, b + p_delta); end if;
  t := case when setn = stw * 2 - 1 then 15 else 25 end;
  if (a >= t or b >= t) and abs(a - b) >= 2 then
    sets := sets || jsonb_build_array(jsonb_build_object('a', a, 'b', b));
    select count(*) filter (where (e->>'a')::int > (e->>'b')::int), count(*) filter (where (e->>'b')::int > (e->>'a')::int) into wa, wb from jsonb_array_elements(sets) e;
    win := case when wa = stw then 'A' when wb = stw then 'B' else null end;
    s := jsonb_build_object('a', case when win is null then 0 else a end, 'b', case when win is null then 0 else b end, 'set', case when win is null then setn + 1 else setn end, 'sets', sets, 'setsToWin', stw, 'winner', win);
  else s := s || jsonb_build_object('a', a, 'b', b); end if;
  update spot_games set score = s, status = case when win is not null then 'finished' when g.status = 'open' then 'live' else g.status end where id = p_game;
  return s;
end $$;

create or replace function game_reset_score(p_game uuid) returns void language plpgsql security definer set search_path = public as $$
declare g spot_games%rowtype;
begin
  select * into g from spot_games where id = p_game for update;
  if not found then raise exception 'Game not found.'; end if;
  if not (g.created_by = me() or is_staff()) then raise exception 'Only the host can reset the score.'; end if;
  if g.status = 'cancelled' then raise exception 'This game was cancelled.'; end if;
  update spot_games set score = '{"a":0,"b":0,"set":1,"sets":[],"setsToWin":2,"winner":null}', status = case when g.status = 'finished' then 'live' else g.status end where id = p_game;
end $$;

-- ---------------------------------------------------------------- team setup: players picked from profiles keep their link
create or replace function apply_manager(p_manager_name text, p_phone text, p_city text, p_team_name text, p_tag text, p_color text, p_about text, p_members jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare uid text := me(); r manager_applications%rowtype; mem jsonb;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  if not rate_limit('apply:' || uid, 5, 3600) then raise exception 'Too many requests. Try again later.'; end if;
  if length(trim(p_manager_name)) < 3 then raise exception 'Enter the manager name.'; end if;
  if p_phone !~ '^\+?[0-9 ()-]{8,16}$' then raise exception 'Enter a valid phone number.'; end if;
  if length(trim(p_team_name)) < 3 then raise exception 'Enter a team name.'; end if;
  if upper(p_tag) !~ '^[A-Z]{2,3}$' then raise exception 'The team tag must be 2 or 3 letters.'; end if;
  if p_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Invalid color.'; end if;
  if jsonb_typeof(p_members) <> 'array' or jsonb_array_length(p_members) < 6 or jsonb_array_length(p_members) > 14 then raise exception 'A team needs 6 to 14 players.'; end if;
  if exists (select 1 from managers where player_id = uid) then raise exception 'You are already a team manager.'; end if;
  if (select count(*) from jsonb_array_elements(p_members) m where m->>'player_id' is not null) <> (select count(distinct m->>'player_id') from jsonb_array_elements(p_members) m where m->>'player_id' is not null) then raise exception 'The same player was added twice.'; end if;
  -- profile players: name and id come from the database, never from the client. Manual players: just a name.
  select jsonb_agg(case when p.id is not null then jsonb_build_object('name', p.name, 'role', coalesce(nullif(m->>'role', ''), p.role), 'player_id', p.id)
    else jsonb_build_object('name', left(trim(m->>'name'), 40), 'role', coalesce(nullif(m->>'role', ''), 'Flexible')) end)
    into mem from jsonb_array_elements(p_members) m left join players p on p.id = m->>'player_id';
  insert into manager_applications (player_id, manager_name, phone, city, team_name, tag, color, about, members, ref)
    values (uid, trim(p_manager_name), trim(p_phone), trim(p_city), trim(p_team_name), upper(p_tag), p_color, left(coalesce(p_about, ''), 140), mem, 'TM-' || upper(substr(md5(random()::text || uid), 1, 6)))
  returning * into r;
  return row_to_json(r);
exception when unique_violation then raise exception 'You already have an application waiting for approval.';
end $$;

create or replace function approve_manager(p_app uuid) returns text language plpgsql security definer set search_path = public as $$
declare a manager_applications%rowtype; tid text;
begin
  select * into a from manager_applications where id = p_app and status = 'pending';
  if not found then raise exception 'No pending application with that id.'; end if;
  tid := coalesce(nullif(regexp_replace(lower(a.team_name), '[^a-z0-9]+', '-', 'g'), ''), 'team') || '-' || substr(md5(a.id::text), 1, 4);
  insert into teams (id, name, tag, color, city, about, founded, manager_player_id, roster)
    values (tid, a.team_name, a.tag, a.color, a.city, a.about, extract(year from now())::int, a.player_id,
      (select jsonb_agg(jsonb_build_object('name', m->>'name', 'role', coalesce(m->>'role', 'Flexible'), 'number', i) || case when m->>'player_id' is not null then jsonb_build_object('player_id', m->>'player_id') else '{}'::jsonb end) from jsonb_array_elements(a.members) with ordinality as t(m, i)));
  insert into managers (player_id, team_id) values (a.player_id, tid) on conflict (player_id) do update set team_id = excluded.team_id;
  update manager_applications set status = 'approved', payment_status = 'paid', team_id = tid where id = p_app;
  return tid;
end $$;

-- A player linked to a roster can leave it any time. The manager cannot leave (an organizer must transfer or close the team).
create or replace function leave_team(p_team text) returns void language plpgsql security definer set search_path = public as $$
declare uid text := me(); t teams%rowtype;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  select * into t from teams where id = p_team for update;
  if not found then raise exception 'Team not found.'; end if;
  if t.manager_player_id = uid then raise exception 'The team manager cannot leave. Ask the organizers to transfer or close the team.'; end if;
  if not exists (select 1 from jsonb_array_elements(t.roster) r where r->>'player_id' = uid) then raise exception 'You are not on this team''s roster.'; end if;
  update teams set roster = coalesce((select jsonb_agg(r) from jsonb_array_elements(t.roster) r where r->>'player_id' is distinct from uid), '[]'::jsonb) where id = p_team;
end $$;
