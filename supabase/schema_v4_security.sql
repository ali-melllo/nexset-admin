-- Volleyball Crew v4: Supabase Auth identity, strict RLS, roles, payments, bookings, audit log, rate limits.
-- Run AFTER schema.sql, schema_v2.sql and schema_v3.sql. Repeatable. Existing data is kept.
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- identity
alter table players add column if not exists user_id uuid unique references auth.users(id) on delete set null;
alter table players add column if not exists username text;
alter table players add column if not exists full_name text not null default '';
alter table players add column if not exists country text not null default '';
alter table players add column if not exists privacy jsonb not null default '{"stats":true,"teams":true,"bio":true,"city":true}';
create unique index if not exists players_username_key on players (lower(username)) where username is not null;
update players p set username = a.username from accounts a where a.player_id = p.id and p.username is null;

create table if not exists user_roles (user_id uuid not null references auth.users(id) on delete cascade, role text not null check (role in ('admin','organizer')), primary key (user_id, role));
create table if not exists audit_logs (id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid, action text not null, entity text not null, entity_id text, detail jsonb not null default '{}');
create table if not exists rate_limits (key text not null, at timestamptz not null default now());
create index if not exists rate_limits_key_at on rate_limits (key, at);

create or replace function me() returns text language sql stable security definer set search_path = public as $$ select id from players where user_id = auth.uid() $$;
create or replace function has_role(r text) returns boolean language sql stable security definer set search_path = public as $$
  select case r when 'player' then me() is not null when 'manager' then exists (select 1 from managers where player_id = me())
    else exists (select 1 from user_roles where user_id = auth.uid() and role = r) end $$;
create or replace function is_staff() returns boolean language sql stable security definer set search_path = public as $$ select has_role('admin') or has_role('organizer') $$;
create or replace function my_roles() returns text[] language sql stable security definer set search_path = public as $$
  select array_remove(array[case when has_role('player') then 'player' end, case when has_role('manager') then 'manager' end, case when has_role('organizer') then 'organizer' end, case when has_role('admin') then 'admin' end], null) $$;
create or replace function audit(a text, e text, eid text, d jsonb default '{}') returns void language sql security definer set search_path = public as $$
  insert into audit_logs (actor, action, entity, entity_id, detail) values (auth.uid(), a, e, eid, d) $$;
create or replace function rate_limit(p_key text, p_max int, p_seconds int) returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if random() < 0.02 then delete from rate_limits where at < now() - interval '1 day'; end if;
  select count(*) into n from rate_limits where key = p_key and at > now() - make_interval(secs => p_seconds);
  if n >= p_max then return false; end if;
  insert into rate_limits (key) values (p_key); return true;
end $$;
create or replace function legacy_login_check(p_username text, p_password text) returns text language sql security definer set search_path = public, extensions as $$
  select player_id from accounts where username = lower(trim(p_username)) and password_hash = crypt(coalesce(p_password, ''), password_hash) $$;

-- ---------------------------------------------------------------- new tables / columns
alter table events add column if not exists awards jsonb not null default '[]';
alter table events add column if not exists sponsors jsonb not null default '[]';
alter table spots add column if not exists price_toman int not null default 0;
create table if not exists spot_bookings (
  id uuid primary key default gen_random_uuid(), spot_id text not null references spots(id) on delete cascade, player_id text not null references players(id) on delete cascade,
  day date not null, start_hour int not null check (start_hour between 6 and 23), hours int not null check (hours between 1 and 4), amount int not null default 0, ref text not null,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','awaiting','paid')), status text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists spot_bookings_lookup on spot_bookings (spot_id, day);
create index if not exists players_name_idx on players (lower(name));
create index if not exists teams_name_idx on teams (lower(name));
create index if not exists events_start_idx on events (starts_at);

-- ---------------------------------------------------------------- row level security: drop every old policy, then recreate strictly
do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop execute format('drop policy %I on %I', r.policyname, r.tablename); end loop;
  for r in select tablename from pg_tables where schemaname = 'public' loop execute format('alter table %I enable row level security', r.tablename); end loop;
end $$;
revoke all on all tables in schema public from anon;

create policy players_read on players for select to authenticated using (true);
create policy av_read on availability for select to authenticated using (true);
create policy av_write on availability for all to authenticated using (player_id = me()) with check (player_id = me());
create policy games_read on games for select to authenticated using (true);
create policy games_ins on games for insert to authenticated with check (created_by = me());
create policy games_upd on games for update to authenticated using (created_by = me() or confirmed = false or is_staff()) with check (created_by = me() or is_staff());
create policy games_del on games for delete to authenticated using (created_by = me() or is_staff());
create policy slots_read on court_slots for select to authenticated using (true);
create policy slots_write on court_slots for all to authenticated
  using (player_id = me() or exists (select 1 from games g where g.day = court_slots.day and (g.created_by = me() or is_staff())))
  with check (player_id = me() or exists (select 1 from games g where g.day = court_slots.day and (g.created_by = me() or is_staff())));
create policy gallery_read on gallery_images for select to authenticated using (true);
create policy gallery_del on gallery_images for delete to authenticated using (player_id = me() or is_staff());
create policy learn_own on learn_progress for all to authenticated using (player_id = me()) with check (player_id = me());
create policy regs_own on event_registrations for select to authenticated using (player_id = me() or is_staff());
create policy bookings_own on spot_bookings for select to authenticated using (player_id = me() or is_staff());
create policy managers_read on managers for select to authenticated using (true);
do $$ declare t text; begin
  foreach t in array array['teams','events','spots','tournaments','tournament_matches'] loop
    execute format('create policy %I on %I for select to authenticated using (true)', t || '_read', t);
    execute format('create policy %I on %I for all to authenticated using (is_staff()) with check (is_staff())', t || '_staff', t);
  end loop;
end $$;
-- no policies on: accounts, user_roles, audit_logs, rate_limits, manager_applications, push_subscriptions (server / functions only)

-- guard: a confirmed game keeps its type and creator
create or replace function games_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.confirmed and not is_staff() and (new.format <> old.format or new.created_by is distinct from old.created_by) then
    raise exception 'The game type and creator cannot be changed after confirming.';
  end if;
  return new;
end $$;
drop trigger if exists games_guard_t on games;
create trigger games_guard_t before update on games for each row execute function games_guard();

create or replace function audit_row() returns trigger language plpgsql security definer set search_path = public as $$
begin perform audit('db.' || lower(tg_op), tg_table_name, coalesce((to_jsonb(new)->>'id'), (to_jsonb(old)->>'id'))); return coalesce(new, old); end $$;
do $$ declare t text; begin
  foreach t in array array['events','teams','spots','tournaments','tournament_matches','user_roles'] loop
    execute format('drop trigger if exists audit_t on %I', t);
    execute format('create trigger audit_t after insert or update or delete on %I for each row execute function audit_row()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- functions (identity always comes from the session, never from the client)
drop function if exists join_event(text, text); drop function if exists cancel_registration(text, text); drop function if exists report_payment(text, text);
drop function if exists apply_manager(text, text, text, text, text, text, text, text, jsonb); drop function if exists my_manager_application(text);
drop function if exists report_manager_payment(text); drop function if exists save_push(text, text, text, text); drop function if exists signup_user(text, text); drop function if exists login_user(text, text);

create or replace function update_my_profile(p_nick text, p_bio text, p_city text, p_country text, p_full_name text, p_role text, p_number int, p_color text, p_privacy jsonb, p_clear_avatar boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare uid text := me();
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  if p_role not in ('Setter','Outside Hitter','Opposite','Middle Blocker','Libero','Flexible') then raise exception 'Invalid role.'; end if;
  if p_number not between 1 and 99 then raise exception 'Jersey number must be 1 to 99.'; end if;
  if p_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Invalid color.'; end if;
  if length(p_nick) > 20 or length(p_bio) > 140 or length(p_city) > 40 or length(p_country) > 56 or length(p_full_name) > 60 then raise exception 'One of the fields is too long.'; end if;
  if jsonb_typeof(p_privacy) <> 'object' then raise exception 'Invalid privacy settings.'; end if;
  update players set nick = trim(p_nick), bio = trim(p_bio), city = trim(p_city), country = trim(p_country), full_name = trim(p_full_name), role = p_role, number = p_number, color = p_color,
    privacy = jsonb_build_object('stats', coalesce((p_privacy->>'stats')::boolean, true), 'teams', coalesce((p_privacy->>'teams')::boolean, true), 'bio', coalesce((p_privacy->>'bio')::boolean, true), 'city', coalesce((p_privacy->>'city')::boolean, true)),
    avatar_url = case when p_clear_avatar then null else avatar_url end where id = uid;
end $$;

create or replace function join_event(p_event text) returns json language plpgsql security definer set search_path = public as $$
declare uid text := me(); e events%rowtype; cnt int; r event_registrations%rowtype;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  if not rate_limit('join:' || uid, 20, 3600) then raise exception 'Too many requests. Try again later.'; end if;
  select * into e from events where id = p_event;
  if not found then raise exception 'Event not found.'; end if;
  if e.status <> 'open' then raise exception 'Registration is closed.'; end if;
  perform pg_advisory_xact_lock(hashtext('event:' || p_event));
  select count(*) into cnt from event_registrations where event_id = p_event and status <> 'cancelled';
  if cnt >= e.capacity and not exists (select 1 from event_registrations where event_id = p_event and player_id = uid and status <> 'cancelled') then raise exception 'This event is full.'; end if;
  insert into event_registrations (event_id, player_id, amount, ref, status, payment_status)
    values (p_event, uid, e.fee_toman, 'VC-' || upper(substr(md5(random()::text || uid), 1, 6)), case when e.fee_toman = 0 then 'confirmed' else 'pending' end, case when e.fee_toman = 0 then 'paid' else 'unpaid' end)
  on conflict (event_id, player_id) do update set status = case when event_registrations.status = 'cancelled' then 'pending' else event_registrations.status end
  returning * into r;
  return row_to_json(r);
end $$;
create or replace function cancel_registration(p_event text) returns void language sql security definer set search_path = public as $$
  update event_registrations set status = 'cancelled' where event_id = p_event and player_id = me() and payment_status <> 'paid' $$;
create or replace function event_counts() returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('event_id', event_id, 'n', n)), '[]'::json) from (select event_id, count(*) n from event_registrations where status <> 'cancelled' group by event_id) t $$;
create or replace function event_participants(p_event text) returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', r.id, 'event_id', r.event_id, 'player_id', r.player_id, 'team_id', r.team_id, 'status', r.status,
    'payment_status', case when r.player_id = me() then r.payment_status when r.payment_status = 'paid' then 'paid' else 'unpaid' end,
    'amount', case when r.player_id = me() then r.amount else 0 end, 'ref', case when r.player_id = me() then r.ref else '' end)), '[]'::json)
  from event_registrations r where r.event_id = p_event and r.status <> 'cancelled' $$;

create or replace function book_spot(p_spot text, p_day date, p_start int, p_hours int) returns json language plpgsql security definer set search_path = public as $$
declare uid text := me(); s spots%rowtype; r spot_bookings%rowtype; amt int;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  if not rate_limit('book:' || uid, 15, 3600) then raise exception 'Too many requests. Try again later.'; end if;
  if p_day < current_date or p_day > current_date + 60 then raise exception 'Choose a date within the next 60 days.'; end if;
  if p_hours not between 1 and 4 or p_start < 6 or p_start + p_hours > 24 then raise exception 'Choose a valid time (06:00 to 24:00, 1 to 4 hours).'; end if;
  select * into s from spots where id = p_spot;
  if not found then raise exception 'Spot not found.'; end if;
  perform pg_advisory_xact_lock(hashtext('spot:' || p_spot || p_day::text));
  if exists (select 1 from spot_bookings where spot_id = p_spot and day = p_day and status <> 'cancelled' and p_start < start_hour + hours and start_hour < p_start + p_hours) then raise exception 'That time is already booked.'; end if;
  amt := s.price_toman * p_hours;
  insert into spot_bookings (spot_id, player_id, day, start_hour, hours, amount, ref, payment_status, status)
    values (p_spot, uid, p_day, p_start, p_hours, amt, 'BK-' || upper(substr(md5(random()::text || uid), 1, 6)), case when amt = 0 then 'paid' else 'unpaid' end, case when amt = 0 then 'confirmed' else 'pending' end) returning * into r;
  return row_to_json(r);
end $$;
create or replace function cancel_booking(p_id uuid) returns void language sql security definer set search_path = public as $$
  update spot_bookings set status = 'cancelled' where id = p_id and player_id = me() and payment_status <> 'paid' $$;
create or replace function my_bookings() returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', b.id, 'spot', s.name, 'spot_id', b.spot_id, 'day', b.day, 'start_hour', b.start_hour, 'hours', b.hours, 'amount', b.amount, 'ref', b.ref, 'payment_status', b.payment_status, 'status', b.status) order by b.day desc), '[]'::json)
  from spot_bookings b join spots s on s.id = b.spot_id where b.player_id = me() and b.status <> 'cancelled' $$;

create or replace function apply_manager(p_manager_name text, p_phone text, p_city text, p_team_name text, p_tag text, p_color text, p_about text, p_members jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare uid text := me(); r manager_applications%rowtype;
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
  insert into manager_applications (player_id, manager_name, phone, city, team_name, tag, color, about, members, ref)
    values (uid, trim(p_manager_name), trim(p_phone), trim(p_city), trim(p_team_name), upper(p_tag), p_color, left(coalesce(p_about, ''), 140), p_members, 'TM-' || upper(substr(md5(random()::text || uid), 1, 6)))
  returning * into r;
  return row_to_json(r);
exception when unique_violation then raise exception 'You already have an application waiting for approval.';
end $$;
create or replace function my_manager_application() returns json language sql stable security definer set search_path = public as $$
  select row_to_json(a) from manager_applications a where a.player_id = me() order by a.created_at desc limit 1 $$;
create or replace function save_push(p_endpoint text, p_p256dh text, p_auth text) returns void language plpgsql security definer set search_path = public as $$
begin
  if me() is null then raise exception 'Not signed in.'; end if;
  insert into push_subscriptions (endpoint, player_id, p256dh, auth) values (p_endpoint, me(), p_p256dh, p_auth)
  on conflict (endpoint) do update set player_id = me(), p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
create or replace function drop_push(p_endpoint text) returns void language sql security definer set search_path = public as $$ delete from push_subscriptions where endpoint = p_endpoint and player_id = me() $$;

-- manager approval is internal: it runs only from confirm_payment (admin)
create or replace function approve_manager(p_app uuid) returns text language plpgsql security definer set search_path = public as $$
declare a manager_applications%rowtype; tid text;
begin
  select * into a from manager_applications where id = p_app and status = 'pending';
  if not found then raise exception 'No pending application with that id.'; end if;
  tid := coalesce(nullif(regexp_replace(lower(a.team_name), '[^a-z0-9]+', '-', 'g'), ''), 'team') || '-' || substr(md5(a.id::text), 1, 4);
  insert into teams (id, name, tag, color, city, about, founded, manager_player_id, roster)
    values (tid, a.team_name, a.tag, a.color, a.city, a.about, extract(year from now())::int, a.player_id,
      (select jsonb_agg(jsonb_build_object('name', m->>'name', 'role', coalesce(m->>'role', 'Flexible'), 'number', i)) from jsonb_array_elements(a.members) with ordinality as t(m, i)));
  insert into managers (player_id, team_id) values (a.player_id, tid) on conflict (player_id) do update set team_id = excluded.team_id;
  update manager_applications set status = 'approved', payment_status = 'paid', team_id = tid where id = p_app;
  return tid;
end $$;

-- payments: one reporting function for players, one confirmation function for staff. Nobody can confirm their own payment.
create or replace function report_payment(p_kind text, p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare uid text := me(); n int;
begin
  if uid is null then raise exception 'Not signed in.'; end if;
  if not rate_limit('pay:' || uid, 20, 3600) then raise exception 'Too many requests. Try again later.'; end if;
  if p_kind = 'event' then update event_registrations set payment_status = 'awaiting' where id = p_id and player_id = uid and payment_status = 'unpaid' and status <> 'cancelled' and amount > 0;
  elsif p_kind = 'booking' then update spot_bookings set payment_status = 'awaiting' where id = p_id and player_id = uid and payment_status = 'unpaid' and status <> 'cancelled' and amount > 0;
  elsif p_kind = 'manager' then update manager_applications set payment_status = 'awaiting' where id = p_id and player_id = uid and payment_status = 'unpaid' and status = 'pending';
  else raise exception 'Unknown payment type.'; end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'There is no unpaid item to report.'; end if;
  perform audit('payment.reported', p_kind, p_id::text);
end $$;

create or replace function confirm_payment(p_kind text, p_id uuid, p_approve boolean) returns void language plpgsql security definer set search_path = public as $$
declare owner text; n int := 1;
begin
  if not is_staff() then raise exception 'Not allowed.'; end if;
  if p_kind = 'manager' and not has_role('admin') then raise exception 'Only admins can confirm manager payments.'; end if;
  if p_kind = 'event' then select player_id into owner from event_registrations where id = p_id;
  elsif p_kind = 'booking' then select player_id into owner from spot_bookings where id = p_id;
  elsif p_kind = 'manager' then select player_id into owner from manager_applications where id = p_id;
  else raise exception 'Unknown payment type.'; end if;
  if owner is null then raise exception 'Payment not found.'; end if;
  if owner = me() then raise exception 'You cannot confirm your own payment.'; end if;
  if p_kind = 'event' then
    update event_registrations set payment_status = case when p_approve then 'paid' else 'unpaid' end, status = case when p_approve then 'confirmed' else status end where id = p_id and payment_status = 'awaiting';
    get diagnostics n = row_count;
  elsif p_kind = 'booking' then
    update spot_bookings set payment_status = case when p_approve then 'paid' else 'unpaid' end, status = case when p_approve then 'confirmed' else status end where id = p_id and payment_status = 'awaiting';
    get diagnostics n = row_count;
  elsif p_approve then
    if not exists (select 1 from manager_applications where id = p_id and payment_status = 'awaiting' and status = 'pending') then raise exception 'That payment is not waiting for confirmation.'; end if;
    perform approve_manager(p_id);
  else update manager_applications set payment_status = 'unpaid' where id = p_id and payment_status = 'awaiting'; get diagnostics n = row_count;
  end if;
  if n = 0 then raise exception 'That payment is not waiting for confirmation.'; end if;
  perform audit(case when p_approve then 'payment.confirmed' else 'payment.rejected' end, p_kind, p_id::text, jsonb_build_object('owner', owner));
end $$;

create or replace function admin_pending_payments() returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Not allowed.'; end if;
  return (select coalesce(json_agg(x order by x.created_at), '[]'::json) from (
    select 'event'::text kind, r.id, p.name player, e.title subject, r.amount, r.ref, r.created_at from event_registrations r join players p on p.id = r.player_id join events e on e.id = r.event_id where r.payment_status = 'awaiting' and r.status <> 'cancelled'
    union all select 'booking', b.id, p.name, s.name || ' · ' || b.day || ' ' || b.start_hour || ':00 (' || b.hours || 'h)', b.amount, b.ref, b.created_at from spot_bookings b join players p on p.id = b.player_id join spots s on s.id = b.spot_id where b.payment_status = 'awaiting' and b.status <> 'cancelled'
    union all select 'manager', a.id, p.name, a.team_name, a.amount, a.ref, a.created_at from manager_applications a join players p on p.id = a.player_id where a.payment_status = 'awaiting' and a.status = 'pending' and has_role('admin')) x);
end $$;
create or replace function admin_audit(p_limit int default 50) returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Not allowed.'; end if;
  return (select coalesce(json_agg(l), '[]'::json) from (select at, action, entity, entity_id, detail from audit_logs order by id desc limit least(p_limit, 200)) l);
end $$;

create or replace function public_profile(p_username text) returns json language plpgsql stable security definer set search_path = public as $$
declare p players%rowtype; pr jsonb;
begin
  select * into p from players where lower(username) = lower(p_username);
  if not found then return null; end if;
  pr := p.privacy;
  return json_build_object('username', p.username, 'name', coalesce(nullif(p.full_name, ''), p.name), 'avatar_url', p.avatar_url, 'color', p.color, 'number', p.number, 'role', p.role, 'nick', p.nick,
    'bio', case when (pr->>'bio')::boolean then p.bio end, 'city', case when (pr->>'city')::boolean then p.city end, 'country', case when (pr->>'city')::boolean then p.country end,
    'stats', case when (pr->>'stats')::boolean then json_build_object('games', p.games, 'wins', p.wins, 'losses', p.losses, 'mvps', p.mvps, 'streak', p.streak) end,
    'teams', case when (pr->>'teams')::boolean then (select coalesce(json_agg(json_build_object('id', t.id, 'name', t.name, 'tag', t.tag, 'color', t.color)), '[]'::json) from teams t where t.manager_player_id = p.id) end,
    'is_manager', exists (select 1 from managers m where m.player_id = p.id));
end $$;

-- ---------------------------------------------------------------- function privileges: nothing is callable unless listed here
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function me(), has_role(text), is_staff(), my_roles(), games_guard() to authenticated;
grant execute on function update_my_profile(text,text,text,text,text,text,int,text,jsonb,boolean), join_event(text), cancel_registration(text), event_counts(), event_participants(text),
  book_spot(text,date,int,int), cancel_booking(uuid), my_bookings(), apply_manager(text,text,text,text,text,text,text,jsonb), my_manager_application(), save_push(text,text,text), drop_push(text),
  report_payment(text,uuid), confirm_payment(text,uuid,boolean), admin_pending_payments(), admin_audit(int) to authenticated;
grant execute on function public_profile(text) to anon, authenticated;
grant execute on function rate_limit(text,int,int), audit(text,text,text,jsonb), legacy_login_check(text,text) to service_role;

-- ---------------------------------------------------------------- demo data for the new columns
update events set awards = '[{"title":"Champions","desc":"Trophy, medals and the winners'' cash prize"},{"title":"Tournament MVP","desc":"Golden ball trophy"},{"title":"Best Libero","desc":"Defensive player of the day"},{"title":"Fair Play","desc":"Team with the best sportsmanship"}]'::jsonb,
  sponsors = '[{"name":"Court & Co","tier":"Title sponsor"},{"name":"Vanak Sports","tier":"Official kit"},{"name":"Blue Wave Cafe","tier":"Refreshments"},{"name":"Spike Physio","tier":"Medical partner"}]'::jsonb
  where id = 'tehran-open-2027' and awards = '[]'::jsonb;
update spots set price_toman = 150000 where id = 'azadi-hall' and price_toman = 0;
update spots set price_toman = 120000 where id = 'gharb-arena' and price_toman = 0;

-- Make yourself the admin (run once, after you have signed up in the app; replace the username):
--   insert into user_roles (user_id, role) select user_id, 'admin' from players where username = 'YOUR_USERNAME' on conflict do nothing;
-- Organizers: same statement with role 'organizer'.
