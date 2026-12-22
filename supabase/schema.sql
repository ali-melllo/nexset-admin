-- Volleyball Crew: run this whole file in Supabase > SQL Editor. Safe to re-run.
create extension if not exists pgcrypto with schema extensions;

create table if not exists players (
  id text primary key, name text not null, nick text not null default '', number int not null,
  role text not null default 'Flexible', color text not null default '#1f5fd1',
  games int not null default 0, wins int not null default 0, losses int not null default 0,
  mvps int not null default 0, streak int not null default 0
);
create table if not exists availability (
  day date not null, player_id text not null references players(id) on delete cascade,
  status text not null check (status in ('available','maybe','no')), primary key (day, player_id)
);
create table if not exists games (
  day date primary key, confirmed boolean not null default false,
  format text not null default '6v6' check (format in ('3v3','4v4','6v6')), created_by text
);
alter table games add column if not exists format text not null default '6v6';
alter table games add column if not exists created_by text;
drop table if exists settings;
-- Migration: older versions had a court_slots table without a "day" column (that caused: column court_slots.day does not exist).
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'court_slots')
     and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'court_slots' and column_name = 'day') then
    drop table court_slots;
  end if;
end $$;
create table if not exists court_slots (
  day date not null, slot text not null, player_id text not null references players(id) on delete cascade,
  primary key (day, slot), unique (day, player_id)
);
create table if not exists live_match (id text primary key, state jsonb not null, updated_at timestamptz not null default now());

-- Accounts: unique username + hashed password. RLS is on with NO policies, so the browser can never read this table directly.
create table if not exists accounts (
  username text primary key check (username ~ '^[a-z0-9_]{3,20}$'),
  password_hash text not null,
  player_id text not null unique references players(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table accounts enable row level security;

create or replace function signup_user(p_username text, p_password text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare u text := lower(trim(p_username)); pid text := gen_random_uuid()::text;
begin
  if u !~ '^[a-z0-9_]{3,20}$' then raise exception 'Username must be 3-20 letters, numbers or underscores.'; end if;
  if length(coalesce(p_password,'')) < 6 then raise exception 'Password must be at least 6 characters.'; end if;
  if exists (select 1 from accounts where username = u) then raise exception 'That username is already taken.'; end if;
  insert into players (id, name, number, color)
    values (pid, u, 1 + floor(random()*98)::int, (array['#1f5fd1','#f5b800','#16a34a','#db2777','#7c3aed','#0891b2','#ea580c','#475569'])[1 + floor(random()*8)::int]);
  insert into accounts (username, password_hash, player_id) values (u, crypt(p_password, gen_salt('bf')), pid);
  return json_build_object('id', pid, 'username', u);
exception when unique_violation then raise exception 'That username is already taken.';
end $$;

create or replace function login_user(p_username text, p_password text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare u text := lower(trim(p_username)); pid text; h text;
begin
  select player_id, password_hash into pid, h from accounts where username = u;
  if pid is null or h <> crypt(coalesce(p_password,''), h) then raise exception 'Wrong username or password.'; end if;
  return json_build_object('id', pid, 'username', u);
end $$;
grant execute on function signup_user(text, text), login_user(text, text) to anon, authenticated;

-- Live score lives in ONE database row (live_match id 'main'). This function updates it atomically (row lock),
-- so two people tapping at once never overwrite each other, and every device reads the same score.
create or replace function live_score(p_side text, p_delta int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s jsonb; a int; b int; t int; sets jsonb; wa int; wb int; stw int; win text; setn int;
begin
  insert into live_match (id, state) values ('main', '{"a":0,"b":0,"set":1,"sets":[],"setsToWin":2,"winner":null}') on conflict do nothing;
  select state into s from live_match where id = 'main' for update;
  if s->>'winner' is not null then return s; end if;
  a := (s->>'a')::int; b := (s->>'b')::int; stw := (s->>'setsToWin')::int; setn := (s->>'set')::int; sets := s->'sets';
  if p_side = 'A' then a := greatest(0, a + p_delta); else b := greatest(0, b + p_delta); end if;
  t := case when setn = stw * 2 - 1 then 15 else 25 end;
  if (a >= t or b >= t) and abs(a - b) >= 2 then
    sets := sets || jsonb_build_array(jsonb_build_object('a', a, 'b', b));
    select count(*) filter (where (e->>'a')::int > (e->>'b')::int), count(*) filter (where (e->>'b')::int > (e->>'a')::int)
      into wa, wb from jsonb_array_elements(sets) e;
    win := case when wa = stw then 'A' when wb = stw then 'B' else null end;
    s := jsonb_build_object('a', case when win is null then 0 else a end, 'b', case when win is null then 0 else b end,
      'set', case when win is null then setn + 1 else setn end, 'sets', sets, 'setsToWin', stw, 'winner', win);
  else
    s := s || jsonb_build_object('a', a, 'b', b);
  end if;
  update live_match set state = s, updated_at = now() where id = 'main';
  return s;
end $$;
grant execute on function live_score(text, int) to anon, authenticated;

-- Game data policies. The browser uses the public anon key, so these tables are open to it (private crew).
do $$ declare t text; begin
  foreach t in array array['players','availability','games','court_slots','live_match'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists crew_all on %I', t);
    execute format('create policy crew_all on %I for all to anon, authenticated using (true) with check (true)', t);
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;

insert into live_match (id,state) values ('main','{"a":0,"b":0,"set":1,"sets":[],"setsToWin":2,"winner":null}') on conflict do nothing;

-- Optional cleanup of players left from earlier versions (demo players or old Supabase Auth users that have no account):
-- delete from players where id not in (select player_id from accounts);
