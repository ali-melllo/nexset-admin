-- Volleyball Crew v2 (phase 1): profiles, events, teams, tournaments. Run AFTER schema.sql. Safe to re-run.
alter table players add column if not exists avatar_url text;
alter table players add column if not exists bio text not null default '';
alter table players add column if not exists city text not null default 'Tehran';

create table if not exists teams (
  id text primary key, name text not null, tag text not null, color text not null default '#1f5fd1', city text not null default 'Tehran',
  about text not null default '', founded int, wins int not null default 0, losses int not null default 0, titles int not null default 0,
  rating int not null default 1000, sets_for int not null default 0, sets_against int not null default 0,
  manager_player_id text references players(id) on delete set null, roster jsonb not null default '[]', created_at timestamptz not null default now()
);
create table if not exists events (
  id text primary key, title text not null, subtitle text not null default '', description text not null default '',
  starts_at timestamptz not null, ends_at timestamptz, venue text not null, address text not null default '', lat double precision, lng double precision,
  format text not null default '6v6', capacity int not null default 16, fee_toman int not null default 0,
  status text not null default 'open' check (status in ('open','closed','done')), organizer text not null default '',
  rules jsonb not null default '[]', schedule jsonb not null default '[]', prizes jsonb not null default '[]', created_at timestamptz not null default now()
);
create table if not exists event_registrations (
  id uuid primary key default gen_random_uuid(), event_id text not null references events(id) on delete cascade,
  player_id text not null references players(id) on delete cascade, team_id text references teams(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','awaiting','paid')),
  amount int not null default 0, ref text not null, created_at timestamptz not null default now(), unique (event_id, player_id)
);
create table if not exists tournaments (id text primary key, event_id text references events(id) on delete set null, name text not null, status text not null default 'live');
create table if not exists tournament_matches (
  id text primary key, tournament_id text not null references tournaments(id) on delete cascade, round int not null, slot int not null,
  team_a text references teams(id) on delete set null, team_b text references teams(id) on delete set null, score_a int, score_b int
);

-- Players can read everything. Registrations can only be changed through the functions below, so nobody can mark themselves "paid".
do $$ declare t text; begin
  foreach t in array array['teams','events','event_registrations','tournaments','tournament_matches'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists crew_read on %I', t);
    execute format('create policy crew_read on %I for select to anon, authenticated using (true)', t);
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;

create or replace function join_event(p_event text, p_player text) returns json language plpgsql security definer set search_path = public as $$
declare e events%rowtype; cnt int; r event_registrations%rowtype;
begin
  select * into e from events where id = p_event;
  if not found then raise exception 'Event not found.'; end if;
  if e.status <> 'open' then raise exception 'Registration is closed.'; end if;
  select count(*) into cnt from event_registrations where event_id = p_event and status <> 'cancelled';
  if cnt >= e.capacity and not exists (select 1 from event_registrations where event_id = p_event and player_id = p_player and status <> 'cancelled') then
    raise exception 'This event is full.'; end if;
  insert into event_registrations (event_id, player_id, amount, ref)
    values (p_event, p_player, e.fee_toman, 'VC-' || upper(substr(md5(random()::text || p_player), 1, 6)))
  on conflict (event_id, player_id) do update set status = case when event_registrations.status = 'cancelled' then 'pending' else event_registrations.status end
  returning * into r;
  return row_to_json(r);
end $$;
create or replace function cancel_registration(p_event text, p_player text) returns void language sql security definer set search_path = public as $$
  update event_registrations set status = 'cancelled' where event_id = p_event and player_id = p_player and payment_status <> 'paid';
$$;
create or replace function report_payment(p_event text, p_player text) returns void language sql security definer set search_path = public as $$
  update event_registrations set payment_status = 'awaiting' where event_id = p_event and player_id = p_player and payment_status = 'unpaid' and status <> 'cancelled';
$$;
grant execute on function join_event(text, text), cancel_registration(text, text), report_payment(text, text) to anon, authenticated;

-- Demo data -------------------------------------------------------------------------------------------------------
insert into events (id, title, subtitle, description, starts_at, ends_at, venue, address, lat, lng, format, capacity, fee_toman, organizer, rules, schedule, prizes) values
('tehran-open-2027', 'Tehran Volleyball Crew Open 2027', 'One-day 6v6 tournament under the lights',
 'Eight crews, one court and one long night of volleyball. Group games in the morning, knockout rounds in the afternoon and the final under floodlights. Bring your team, your friends and your best serve.',
 '2027-06-13T09:00:00+03:30', '2027-06-13T21:00:00+03:30', 'Crew Arena', 'Vanak Square, Tehran', 35.7575, 51.4097, '6v6', 64, 250000, 'Volleyball Crew',
 '["Teams of 6 to 8 players, 6 on court.","Matches are best of 3 sets to 25 (15 in the deciding set), win by 2.","Arrive 30 minutes before your first match.","Indoor shoes only. Fair play and respect for referees.","Entry is confirmed after the organizers receive payment."]',
 '[{"time":"09:00","label":"Check-in and warm-up"},{"time":"10:00","label":"Group stage"},{"time":"14:00","label":"Lunch break"},{"time":"15:00","label":"Quarter-finals"},{"time":"17:30","label":"Semi-finals"},{"time":"20:00","label":"Final and awards"}]',
 '[{"place":"1st","prize":"Trophy + 20,000,000 Toman"},{"place":"2nd","prize":"Medals + 10,000,000 Toman"},{"place":"3rd","prize":"Medals + 5,000,000 Toman"}]')
on conflict (id) do nothing;

insert into teams (id, name, tag, color, city, about, founded, wins, losses, titles, rating, sets_for, sets_against) values
('blue-wave','Blue Wave','BW','#1f5fd1','Tehran','Fast transitions and a famously loud bench.',2019,31,9,3,1420,112,61),
('golden-spikes','Golden Spikes','GS','#f5b800','Tehran','Power hitters who live above the net.',2018,27,13,2,1360,104,72),
('night-owls','Night Owls','NO','#7c3aed','Karaj','Only play after sunset. Rarely lose in the fifth set.',2020,22,15,1,1290,94,80),
('tehran-titans','Tehran Titans','TT','#dc2626','Tehran','Defense first: the wall of the league.',2017,26,12,2,1340,101,70),
('vanak-vipers','Vanak Vipers','VV','#16a34a','Tehran','Young, quick and always hungry.',2022,16,18,0,1190,78,88),
('sunrise-setters','Sunrise Setters','SS','#ea580c','Shemiran','Morning crew with the best setters in town.',2021,18,16,0,1210,82,84),
('iron-block','Iron Block','IB','#475569','Tehran','Big blockers and big personalities.',2016,15,19,1,1170,74,90),
('court-kings','Court Kings','CK','#0891b2','Karaj','Sharp serves and showtime rallies.',2023,13,20,0,1140,70,92)
on conflict (id) do nothing;

do $$ declare r record; begin
  for r in select * from (values
    ('blue-wave','Ali R.,Sina M.,Kian T.,Arman S.,Parsa N.,Dara K.,Nima F.'), ('golden-spikes','Reza H.,Omid L.,Babak Z.,Farid A.,Sami V.,Navid J.,Taha B.'),
    ('night-owls','Hamed P.,Milad G.,Saeed Q.,Peyman D.,Ehsan W.,Kaveh N.'), ('tehran-titans','Amir Y.,Mehdi C.,Shahin R.,Pouya E.,Yashar M.,Arash O.,Behrad K.'),
    ('vanak-vipers','Iman T.,Reza D.,Siavash L.,Mani H.,Alireza S.,Bardia A.'), ('sunrise-setters','Hossein F.,Kourosh B.,Nader P.,Sorush M.,Majid E.,Danial R.'),
    ('iron-block','Masoud G.,Vahid K.,Rouzbeh T.,Ramin S.,Jalal H.,Yousef N.'), ('court-kings','Payam V.,Soheil A.,Ashkan L.,Tirdad Z.,Mohsen B.,Elyas C.')
  ) as v(id, names) loop
    update teams set roster = (select jsonb_agg(jsonb_build_object('name', n, 'role', (array['Setter','Outside Hitter','Opposite','Middle Blocker','Libero','Outside Hitter','Middle Blocker'])[i], 'number', i * 3 + 1))
      from unnest(string_to_array(r.names, ',')) with ordinality as t(n, i)) where id = r.id and roster = '[]'::jsonb;
  end loop;
end $$;

insert into tournaments (id, event_id, name, status) values ('spring-cup-2026', null, 'Spring Cup 2026', 'done'), ('tehran-open-2027-bracket', 'tehran-open-2027', 'Tehran Open 2027', 'upcoming') on conflict (id) do nothing;
insert into tournament_matches (id, tournament_id, round, slot, team_a, team_b, score_a, score_b) values
('sc-1-1','spring-cup-2026',1,1,'blue-wave','court-kings',3,1), ('sc-1-2','spring-cup-2026',1,2,'golden-spikes','iron-block',3,0),
('sc-1-3','spring-cup-2026',1,3,'night-owls','sunrise-setters',3,2), ('sc-1-4','spring-cup-2026',1,4,'tehran-titans','vanak-vipers',3,1),
('sc-2-1','spring-cup-2026',2,1,'blue-wave','golden-spikes',3,2), ('sc-2-2','spring-cup-2026',2,2,'tehran-titans','night-owls',3,1),
('sc-3-1','spring-cup-2026',3,1,'blue-wave','tehran-titans',3,1),
('to-1-1','tehran-open-2027-bracket',1,1,'blue-wave','court-kings',null,null), ('to-1-2','tehran-open-2027-bracket',1,2,'golden-spikes','iron-block',null,null),
('to-1-3','tehran-open-2027-bracket',1,3,'night-owls','sunrise-setters',null,null), ('to-1-4','tehran-open-2027-bracket',1,4,'tehran-titans','vanak-vipers',null,null),
('to-2-1','tehran-open-2027-bracket',2,1,null,null,null,null), ('to-2-2','tehran-open-2027-bracket',2,2,null,null,null,null), ('to-3-1','tehran-open-2027-bracket',3,1,null,null,null,null)
on conflict (id) do nothing;
