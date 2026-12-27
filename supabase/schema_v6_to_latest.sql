-- Everything after schema_v5_games.sql (v6 to v13) in one script. Run it once in the SQL Editor; it is safe to run again.

-- ===== v6 =====
alter table spot_games drop constraint if exists spot_games_format_check;
alter table spot_games add constraint spot_games_format_check check (format in ('2v2','3v3','4v4','6v6'));
alter table spot_games drop constraint if exists spot_games_max_players_check;
alter table spot_games add constraint spot_games_max_players_check check (max_players between 4 and 30);
do $$ declare f record; begin
  for f in select oid from pg_proc where proname in ('create_game','game_needed') loop
    execute replace(replace(pg_get_functiondef(f.oid), '(''3v3'',''4v4'',''6v6'')', '(''2v2'',''3v3'',''4v4'',''6v6'')'), 'when ''3v3'' then 6', 'when ''2v2'' then 4 when ''3v3'' then 6');
  end loop;
end $$;

create table if not exists notifications (id uuid primary key default gen_random_uuid(), player_id text not null, title text not null, body text not null, url text not null, read boolean not null default false, created_at timestamptz not null default now());
alter table spots add column if not exists owner_id text;
create table if not exists court_payments (game_id uuid references spot_games on delete cascade, player_id text, step int not null check (step between 1 and 3), amount int not null, updated_at timestamptz default now(), primary key (game_id, player_id));
alter table notifications enable row level security;
alter table court_payments enable row level security;
drop policy if exists n_read on notifications; create policy n_read on notifications for select to authenticated using (player_id = me());
drop policy if exists n_upd on notifications; create policy n_upd on notifications for update to authenticated using (player_id = me());
drop policy if exists cp_read on court_payments; create policy cp_read on court_payments for select to authenticated using (player_id = me() or exists (select 1 from spot_games g join spots s on s.id = g.spot_id where g.id = game_id and s.owner_id = me()));
do $$ begin alter publication supabase_realtime add table notifications; exception when duplicate_object then null; end $$;

-- Host only
create or replace function invite_player(p_game uuid, p_player text) returns void language plpgsql security definer set search_path = public as $$
declare g spot_games%rowtype; u text := '/games/' || p_game;
begin
  select * into g from spot_games where id = p_game and created_by = me() and status in ('open','live');
  if not found then raise exception 'Only the host can invite.'; end if;
  if exists (select 1 from notifications where player_id = p_player and url = u) then raise exception 'Already invited.'; end if;
  insert into notifications (player_id, title, body, url) values (p_player, 'Court invite', 'You were invited to a ' || g.format || ' game.', u);
end $$;

-- Paid court owner only. 1 = arrived, 2 = money received, 3 = confirmed. One step at a time.
create or replace function court_pay_step(p_game uuid, p_player text) returns void language plpgsql security definer set search_path = public as $$
declare price int;
begin
  select s.price_toman into price from spot_games g join spots s on s.id = g.spot_id where g.id = p_game and s.owner_id = me() and s.price_toman > 0;
  if not found then raise exception 'Only the owner of this paid court can do this.'; end if;
  if not exists (select 1 from game_players where game_id = p_game and player_id = p_player) then raise exception 'Player has not joined.'; end if;
  insert into court_payments (game_id, player_id, step, amount) values (p_game, p_player, 1, price)
  on conflict (game_id, player_id) do update set step = least(court_payments.step + 1, 3), updated_at = now();
end $$;
-- Assign an owner: update spots set owner_id = '<player id>' where id = '<spot id>';

-- ===== v7 =====
alter table spots add column if not exists country text not null default 'Iran';
alter table spots add column if not exists images text[] not null default '{}';
-- spot_cards selects s.*, so it must be rebuilt to include the new columns
drop view if exists spot_cards;
create view spot_cards with (security_invoker = on) as
select s.*, case when s.price_toman > 0 then 'paid' else 'free' end as entry,
  (select count(*) from spot_games g where g.spot_id = s.id and g.status in ('open','live') and g.starts_at + make_interval(mins => g.duration_min) > now())::int as open_games,
  (select min(g.starts_at) from spot_games g where g.spot_id = s.id and g.status in ('open','live') and g.starts_at + make_interval(mins => g.duration_min) > now()) as next_game_at
from spots s;
revoke all on spot_cards from anon;
grant select on spot_cards to authenticated;
-- Add photos: update spots set images = array['https://...','https://...'] where id = '<spot id>';

-- ===== v8 =====
create table if not exists stories (id uuid primary key default gen_random_uuid(), player_id text not null, url text not null, created_at timestamptz not null default now());
alter table stories enable row level security;
drop policy if exists stories_read on stories;
create policy stories_read on stories for select to authenticated using (created_at > now() - interval '24 hours');
drop policy if exists stories_delete on stories;
create policy stories_delete on stories for delete to authenticated using (player_id = me() or is_staff());

-- ===== v9 =====
drop policy if exists n_del on notifications;
create policy n_del on notifications for delete to authenticated using (player_id = me());

create or replace function public_courts(p_username text) returns table (id text, name text, price_toman int) language sql stable security definer set search_path = public as $$
  select s.id::text, s.name, s.price_toman::int from spots s join accounts a on a.player_id = s.owner_id where a.username = lower(p_username) $$;
grant execute on function public_courts(text) to anon, authenticated;

-- ===== v10 =====
alter table events add column if not exists courts jsonb not null default '[]';
alter table events add column if not exists country text not null default 'Iran';
grant insert on events to authenticated;
drop policy if exists events_staff_insert on events;
create policy events_staff_insert on events for insert to authenticated with check (is_staff());

-- ===== v11 =====
grant select, delete on notifications to authenticated;
grant update (read) on notifications to authenticated;
grant select on court_payments to authenticated;
grant select, delete on stories to authenticated;
grant select, insert on notifications, stories to service_role;

-- ===== v12 =====
create table if not exists event_court_scores (event_id text not null references events(id) on delete cascade, court text not null, a int not null default 0 check (a >= 0), b int not null default 0 check (b >= 0), primary key (event_id, court));
alter table event_court_scores enable row level security;
grant select, insert, update on event_court_scores to authenticated;
drop policy if exists ecs_read on event_court_scores;
create policy ecs_read on event_court_scores for select to authenticated using (true);
drop policy if exists ecs_write on event_court_scores;
create policy ecs_write on event_court_scores for all to authenticated using (is_staff()) with check (is_staff());
-- Atomic +1 / -1 so two staff members tapping at once do not overwrite each other.
create or replace function court_point(p_event text, p_court text, p_side text, p_delta int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can change the score.'; end if;
  if p_side not in ('a','b') or p_delta not in (1,-1) then raise exception 'Invalid score change.'; end if;
  insert into event_court_scores (event_id, court) values (p_event, p_court) on conflict do nothing;
  update event_court_scores set a = greatest(a + case when p_side = 'a' then p_delta else 0 end, 0), b = greatest(b + case when p_side = 'b' then p_delta else 0 end, 0) where event_id = p_event and court = p_court;
end $$;
do $$ begin alter publication supabase_realtime add table event_court_scores; exception when duplicate_object then null; end $$;

-- ===== v13 =====
alter table event_registrations add column if not exists court text;
create or replace function assign_court(p_registration uuid, p_court text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can assign courts.'; end if;
  update event_registrations r set court = nullif(p_court, '') from events e
  where r.id = p_registration and e.id = r.event_id and r.status = 'confirmed'
    and (nullif(p_court, '') is null or exists (select 1 from jsonb_array_elements(e.courts) c where c->>'name' = p_court));
  if not found then raise exception 'Only a confirmed player can be put on a court of this event.'; end if;
end $$;

-- ===== v14: court capacity and more notifications =====
alter table spots add column if not exists courts int not null default 1 check (courts >= 1);
-- How many courts of a spot are taken in a time range (games plus bookings).
create or replace function courts_taken(p_spot text, p_from timestamptz, p_to timestamptz) returns int language sql stable security definer set search_path = public as $$
  select (select count(*) from spot_games g where g.spot_id = p_spot and g.status in ('open','live') and g.starts_at < p_to and g.starts_at + make_interval(mins => g.duration_min) > p_from)::int
       + (select count(*) from spot_bookings b where b.spot_id = p_spot and b.status <> 'cancelled' and (b.day + make_interval(hours => b.start_hour)) at time zone 'Asia/Tehran' < p_to and (b.day + make_interval(hours => b.start_hour + b.hours)) at time zone 'Asia/Tehran' > p_from)::int $$;
create or replace function guard_court() returns trigger language plpgsql security definer set search_path = public as $$
declare f timestamptz; t timestamptz;
begin
  if tg_table_name = 'spot_games' then f := new.starts_at; t := f + make_interval(mins => new.duration_min);
  else f := (new.day + make_interval(hours => new.start_hour)) at time zone 'Asia/Tehran'; t := f + make_interval(hours => new.hours); end if;
  perform pg_advisory_xact_lock(hashtext('courts:' || new.spot_id));
  if courts_taken(new.spot_id, f, t) >= (select courts from spots where id = new.spot_id) then raise exception 'No free court at that time.'; end if;
  return new;
end $$;
drop trigger if exists court_guard on spot_games; create trigger court_guard before insert on spot_games for each row execute function guard_court();
drop trigger if exists court_guard on spot_bookings; create trigger court_guard before insert on spot_bookings for each row execute function guard_court();
create or replace function full_hours(p_spot text, p_day date) returns setof int language sql stable security definer set search_path = public as $$
  select h from generate_series(6,23) h where courts_taken(p_spot, (p_day + make_interval(hours => h)) at time zone 'Asia/Tehran', (p_day + make_interval(hours => h + 1)) at time zone 'Asia/Tehran') >= (select courts from spots where id = p_spot) $$;
grant execute on function full_hours(text,date) to authenticated;

create or replace function notify_events() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'game_players' then
    insert into notifications (player_id,title,body,url) select created_by, 'New player', 'A player joined your game.', '/games/' || id from spot_games where id = new.game_id and created_by <> new.player_id;
  elsif tg_table_name = 'spot_games' then
    if new.status = 'cancelled' and old.status <> 'cancelled' then insert into notifications (player_id,title,body,url) select player_id, 'Game cancelled', 'A game you joined was cancelled.', '/games/' || new.id from game_players where game_id = new.id and player_id <> new.created_by; end if;
  elsif tg_table_name = 'spot_bookings' then
    insert into notifications (player_id,title,body,url) select owner_id, 'New booking', 'Your court was booked for ' || new.day || ' at ' || new.start_hour || ':00.', '/spots/' || id from spots where id = new.spot_id and owner_id is not null;
  elsif tg_table_name = 'court_payments' then
    if new.step = 3 and old.step < 3 then insert into notifications (player_id,title,body,url) values (new.player_id, 'Payment confirmed', 'The court owner confirmed your payment.', '/games/' || new.game_id); end if;
  elsif new.status = 'confirmed' and old.status <> 'confirmed' then
    insert into notifications (player_id,title,body,url) values (new.player_id, 'Event confirmed', 'Your event registration is confirmed.', '/events/' || new.event_id);
  end if;
  return new;
end $$;
drop trigger if exists n_ev on game_players; create trigger n_ev after insert on game_players for each row execute function notify_events();
drop trigger if exists n_ev on spot_games; create trigger n_ev after update on spot_games for each row execute function notify_events();
drop trigger if exists n_ev on spot_bookings; create trigger n_ev after insert on spot_bookings for each row execute function notify_events();
drop trigger if exists n_ev on court_payments; create trigger n_ev after update on court_payments for each row execute function notify_events();
drop trigger if exists n_ev on event_registrations; create trigger n_ev after update on event_registrations for each row execute function notify_events();
-- Set courts per spot: update spots set courts = 2 where id = '<spot id>';

-- ===== v15: fully booked days, and invites cleared once used =====
create or replace function full_days(p_spot text, p_from date, p_to date) returns setof date language sql stable security definer set search_path = public as $$
  select d::date from generate_series(p_from, least(p_to, p_from + 90), interval '1 day') d where (select count(*) from full_hours(p_spot, d::date)) >= 18 $$;
grant execute on function full_days(text,date,date) to authenticated;
create or replace function clear_invites() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'game_players' then delete from notifications where title = 'Court invite' and player_id = new.player_id and url = '/games/' || new.game_id;
  elsif new.status in ('cancelled','done','finished') then delete from notifications where title = 'Court invite' and url = '/games/' || new.id; end if;
  return new;
end $$;
drop trigger if exists n_clear on game_players; create trigger n_clear after insert on game_players for each row execute function clear_invites();
drop trigger if exists n_clear on spot_games; create trigger n_clear after update on spot_games for each row execute function clear_invites();
delete from notifications n using game_players p where n.title = 'Court invite' and n.player_id = p.player_id and n.url = '/games/' || p.game_id;
