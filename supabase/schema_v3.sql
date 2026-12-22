-- Volleyball Crew v3: spots, gallery, learning, team managers, push. Run AFTER schema.sql and schema_v2.sql. Safe to re-run.
create table if not exists spots (
  id text primary key, name text not null, area text not null default '', description text not null default '', lat double precision not null, lng double precision not null,
  image_url text, courts int not null default 1, surface text not null default 'Hard court', hours text not null default '', price text not null default 'Free',
  rating numeric(2,1) not null default 4.5, features jsonb not null default '[]'
);
create table if not exists gallery_images (
  id uuid primary key default gen_random_uuid(), url text not null, caption text not null default '', game text not null default '',
  player_id text references players(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists learn_progress (
  player_id text not null references players(id) on delete cascade, item_id text not null, done jsonb not null default '[]', updated_at timestamptz not null default now(), primary key (player_id, item_id)
);
create table if not exists managers (player_id text primary key references players(id) on delete cascade, team_id text references teams(id) on delete set null, since timestamptz not null default now());
create table if not exists manager_applications (
  id uuid primary key default gen_random_uuid(), player_id text not null references players(id) on delete cascade, manager_name text not null, phone text not null, city text not null,
  team_name text not null, tag text not null, color text not null default '#1f5fd1', about text not null default '', members jsonb not null, amount int not null default 500000, ref text not null,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','awaiting','paid')), status text not null default 'pending' check (status in ('pending','approved','rejected')),
  team_id text, created_at timestamptz not null default now()
);
create unique index if not exists manager_app_one_open on manager_applications (player_id) where status = 'pending';
create table if not exists push_subscriptions (endpoint text primary key, player_id text references players(id) on delete cascade, p256dh text not null, auth text not null, created_at timestamptz not null default now());

-- Access: spots and managers are read-only from the app. Gallery and learning progress are open to the crew.
-- manager_applications (phone numbers) and push_subscriptions have NO policies: the browser can only reach them through the functions below.
do $$ declare t text; begin
  foreach t in array array['spots','gallery_images','learn_progress','managers','manager_applications','push_subscriptions'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
  foreach t in array array['spots','managers'] loop
    execute format('drop policy if exists crew_read on %I', t);
    execute format('create policy crew_read on %I for select to anon, authenticated using (true)', t);
  end loop;
  foreach t in array array['gallery_images','learn_progress'] loop
    execute format('drop policy if exists crew_all on %I', t);
    execute format('create policy crew_all on %I for all to anon, authenticated using (true) with check (true)', t);
    begin execute format('alter publication supabase_realtime add table public.%I', t); exception when duplicate_object then null; end;
  end loop;
end $$;

create or replace function apply_manager(p_player text, p_manager_name text, p_phone text, p_city text, p_team_name text, p_tag text, p_color text, p_about text, p_members jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare r manager_applications%rowtype;
begin
  if length(trim(p_manager_name)) < 3 then raise exception 'Enter the manager name.'; end if;
  if p_phone !~ '^\+?[0-9 ()-]{8,16}$' then raise exception 'Enter a valid phone number.'; end if;
  if length(trim(p_team_name)) < 3 then raise exception 'Enter a team name.'; end if;
  if upper(p_tag) !~ '^[A-Z]{2,3}$' then raise exception 'The team tag must be 2 or 3 letters.'; end if;
  if jsonb_typeof(p_members) <> 'array' or jsonb_array_length(p_members) < 6 or jsonb_array_length(p_members) > 14 then raise exception 'A team needs 6 to 14 players.'; end if;
  if exists (select 1 from managers where player_id = p_player) then raise exception 'You are already a team manager.'; end if;
  insert into manager_applications (player_id, manager_name, phone, city, team_name, tag, color, about, members, ref)
    values (p_player, trim(p_manager_name), trim(p_phone), trim(p_city), trim(p_team_name), upper(p_tag), p_color, left(coalesce(p_about, ''), 140), p_members, 'TM-' || upper(substr(md5(random()::text || p_player), 1, 6)))
  returning * into r;
  return row_to_json(r);
exception when unique_violation then raise exception 'You already have an application waiting for approval.';
end $$;

create or replace function my_manager_application(p_player text) returns json language sql security definer set search_path = public as $$
  select row_to_json(a) from manager_applications a where a.player_id = p_player order by a.created_at desc limit 1;
$$;
create or replace function report_manager_payment(p_player text) returns void language sql security definer set search_path = public as $$
  update manager_applications set payment_status = 'awaiting' where player_id = p_player and status = 'pending' and payment_status = 'unpaid';
$$;
create or replace function save_push(p_player text, p_endpoint text, p_p256dh text, p_auth text) returns void language sql security definer set search_path = public as $$
  insert into push_subscriptions (endpoint, player_id, p256dh, auth) values (p_endpoint, p_player, p_p256dh, p_auth)
  on conflict (endpoint) do update set player_id = excluded.player_id, p256dh = excluded.p256dh, auth = excluded.auth;
$$;
create or replace function drop_push(p_endpoint text) returns void language sql security definer set search_path = public as $$ delete from push_subscriptions where endpoint = p_endpoint; $$;
grant execute on function apply_manager(text,text,text,text,text,text,text,text,jsonb), my_manager_application(text), report_manager_payment(text), save_push(text,text,text,text), drop_push(text) to anon, authenticated;

-- OWNER ONLY (run in the SQL Editor, not callable from the app): approves an application after you received the payment.
--   select approve_manager('<application id>');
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
revoke all on function approve_manager(uuid) from public, anon, authenticated;

-- Demo data (edit freely: these are example spots, not verified venues) -------------------------------------------------------------
insert into spots (id, name, area, description, lat, lng, courts, surface, hours, price, rating, features) values
('vanak-sunset','Vanak Sunset Court','Vanak','Open-air hard court beside the square. Best at golden hour, busy on Fridays.',35.7575,51.4097,2,'Hard court','16:00 - 23:00','Free',4.6,'["Floodlights","Water","Parking"]'),
('mellat-sand','Mellat Park Sand Court','Mellat Park','Soft sand court under the trees. Great for 3v3 and warm-ups.',35.7590,51.4020,1,'Sand','08:00 - 21:00','Free',4.4,'["Shade","Water","Cafe nearby"]'),
('chitgar-lake','Chitgar Lakeside Courts','Chitgar','Three courts with a view of the lake. A favorite for weekend tournaments.',35.7465,51.1968,3,'Hard court','07:00 - 22:00','Free',4.7,'["Floodlights","Parking","Cafe nearby","Showers"]'),
('abo-atash','Ab-o-Atash Park Court','Abo Atash','Quiet court inside the park. Good for relaxed evening games.',35.7552,51.3556,1,'Hard court','09:00 - 22:00','Free',4.3,'["Floodlights","Water"]'),
('laleh-court','Laleh Park Court','Laleh Park','Central and easy to reach by metro. Lines are freshly painted.',35.7058,51.3897,1,'Hard court','08:00 - 21:00','Free',4.2,'["Metro nearby","Water"]'),
('pardisan-hill','Pardisan Hillside Court','Pardisan','Wide court on the hill with open sky. Windy, so serve low.',35.7455,51.4583,2,'Hard court','08:00 - 22:00','Free',4.5,'["Floodlights","Parking"]'),
('azadi-hall','Azadi Complex Hall','Azadi','Indoor hall with proper nets and wooden floor. Booking recommended.',35.7261,51.2631,4,'Indoor wood','10:00 - 23:00','150,000 Toman / hour',4.8,'["Indoor","Changing rooms","Showers","Parking"]'),
('gharb-arena','Gharb Indoor Arena','Shahrak-e Gharb','Modern indoor arena with spectator seats. Used for league nights.',35.7640,51.3660,2,'Indoor wood','12:00 - 24:00','120,000 Toman / hour',4.6,'["Indoor","Spectator seats","Cafe nearby"]')
on conflict (id) do nothing;
insert into gallery_images (url, caption, game) select * from (values
 ('art:g1','Night final under the lights','Spring Cup 2026'), ('art:g2','Warm-up at Vanak','Friday game'), ('art:g3','Blue Wave celebrates','Spring Cup 2026'),
 ('art:g4','Block party at the net','Crew night'), ('art:g5','Sunset sets','Mellat Park'), ('art:g6','The whole crew','Season opener')) v(url, caption, game)
where not exists (select 1 from gallery_images);
