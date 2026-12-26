-- The optional account: a copy of somebody's progress, so that it is not lost with their browser.
--
-- What it keeps: for each day of the last two weeks, five numbers; for each pet, its time and its form; and
-- the achievements. No tasks, no profiles, no websites. The e-mail is in auth.users, a table of Supabase's
-- own sign-in, which is also who sends the code and knows who is asking (auth.uid()).
--
-- How two browsers share one account: each one has a drawer of its own, and only ever writes the whole of
-- that drawer. What a person has is the sum of the drawers. So nothing is counted twice, even when an answer
-- gets lost and the browser sends the same again, and two browsers can never overwrite each other.
--
-- How it is locked: as the leaderboard. The tables are in a schema that the API does not show, and the only
-- doors are the three functions at the end, which only work on the rows of who is signed in.

create schema progress;
revoke all on schema progress from public;

create table progress.people (
  user_id uuid primary key references auth.users on delete cascade,
  -- Only the day: it is there to delete accounts that nobody uses.
  seen_on date not null default current_date
);
create index on progress.people (seen_on);

-- The drawers. One is not of any browser (progress.past()): what is left of the ones that were put away.
create table progress.devices (
  user_id uuid not null references progress.people on delete cascade,
  id uuid not null,
  seen_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table progress.days (
  user_id uuid not null,
  device uuid not null,
  day date not null,
  focused_ms bigint not null check (focused_ms >= 0),
  sessions int not null check (sessions >= 0),
  goals int not null check (goals >= 0),
  nudges int not null check (nudges >= 0),
  comebacks int not null check (comebacks >= 0),
  primary key (user_id, device, day),
  foreign key (user_id, device) references progress.devices on delete cascade
);
create index on progress.days (day);

create table progress.pets (
  user_id uuid not null,
  device uuid not null,
  pet text not null check (pet ~ '^[a-z0-9-]{1,40}$'),
  ms bigint not null check (ms >= 0),
  form smallint not null check (form between 1 and 3),
  primary key (user_id, device, pet),
  foreign key (user_id, device) references progress.devices on delete cascade
);

-- The achievements: what they count, and which ones are won.
create table progress.feats (
  user_id uuid not null,
  device uuid not null,
  ms bigint not null check (ms >= 0),
  sessions int not null check (sessions >= 0),
  days int not null check (days >= 0),
  longest bigint not null check (longest >= 0),
  calm int not null check (calm >= 0),
  won text[] not null check (cardinality(won) <= 100),
  primary key (user_id, device),
  foreign key (user_id, device) references progress.devices on delete cascade
);

-- A second lock: with this on and no policies, the tables give nothing even if somebody grants them by mistake.
alter table progress.people enable row level security;
alter table progress.devices enable row level security;
alter table progress.days enable row level security;
alter table progress.pets enable row level security;
alter table progress.feats enable row level security;

-- ---------- Inside: only the doors below use these ----------

create function progress.past() returns uuid
language sql immutable set search_path = '' as $$ select '00000000-0000-0000-0000-000000000000'::uuid $$;

/* A whole number out of what a browser sent: never less than 0, nor absurd. */
create function progress.num(sent jsonb, most bigint) returns bigint
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(sent) = 'number' then least(greatest(trunc(sent::numeric), 0), most)::bigint else 0 end;
$$;

create function progress.both(a text[], b text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct w order by w), '{}') from unnest(a || b) w;
$$;

/* What is past its time goes. It runs when somebody's browser connects for the first time in a day: there is no clock. */
create function progress.tidy() returns void
language sql volatile set search_path = '' as $$
  delete from progress.days where day < current_date - 15;
  -- Somebody wrote an e-mail and never the code. It may not even be theirs.
  delete from auth.users where email_confirmed_at is null and created_at < now() - interval '1 day';
  -- Two years without connecting.
  delete from auth.users u where created_at < now() - interval '730 days'
    and not exists (select from progress.people p where p.user_id = u.id and p.seen_on > current_date - 730);
  -- Supabase's own notes of who signed in, with the e-mail and the address.
  delete from auth.audit_log_entries where created_at < now() - interval '30 days';
$$;

/* Puts a drawer away: what it had goes to the common one. */
create function progress.put_away(who uuid, which uuid) returns void
language sql volatile set search_path = '' as $$
  insert into progress.devices (user_id, id) values (who, progress.past()) on conflict do nothing;
  insert into progress.days as d
    select who, progress.past(), day, focused_ms, sessions, goals, nudges, comebacks from progress.days where user_id = who and device = which
    on conflict (user_id, device, day) do update set focused_ms = d.focused_ms + excluded.focused_ms, sessions = d.sessions + excluded.sessions,
      goals = d.goals + excluded.goals, nudges = d.nudges + excluded.nudges, comebacks = d.comebacks + excluded.comebacks;
  insert into progress.pets as p
    select who, progress.past(), pet, ms, form from progress.pets where user_id = who and device = which
    on conflict (user_id, device, pet) do update set ms = p.ms + excluded.ms, form = greatest(p.form, excluded.form);
  insert into progress.feats as f
    select who, progress.past(), ms, sessions, days, longest, calm, won from progress.feats where user_id = who and device = which
    on conflict (user_id, device) do update set ms = f.ms + excluded.ms, sessions = f.sessions + excluded.sessions, days = f.days + excluded.days,
      longest = greatest(f.longest, excluded.longest), calm = f.calm + excluded.calm, won = progress.both(f.won, excluded.won);
  delete from progress.devices where user_id = who and id = which;
$$;

/* "Delete my diary": every number of every browser. The forms of the pets and what was won stay, as in the browser. */
create function progress.wipe(who uuid) returns void
language sql volatile set search_path = '' as $$
  insert into progress.devices (user_id, id) values (who, progress.past()) on conflict do nothing;
  insert into progress.pets as p
    select who, progress.past(), pet, 0, max(form) from progress.pets where user_id = who group by pet
    on conflict (user_id, device, pet) do update set ms = 0, form = excluded.form;
  insert into progress.feats as f
    select who, progress.past(), 0, 0, 0, 0, 0, array(select distinct w from progress.feats a, unnest(a.won) w where a.user_id = who order by w)
    on conflict (user_id, device) do update set ms = 0, sessions = 0, days = 0, longest = 0, calm = 0, won = excluded.won;
  delete from progress.pets where user_id = who and device = progress.past() and form = 1;
  delete from progress.days where user_id = who;
  delete from progress.devices where user_id = who and id <> progress.past();
$$;

/* All the drawers of a person together, but one. */
create function progress.total(who uuid, but uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'days', coalesce((select jsonb_object_agg(day, jsonb_build_array(ms, sessions, goals, nudges, comebacks)) from (
      select day, sum(focused_ms) as ms, sum(sessions) as sessions, sum(goals) as goals, sum(nudges) as nudges, sum(comebacks) as comebacks
      from progress.days where user_id = who and device is distinct from but and day >= current_date - 15 group by day) d), '{}'),
    'pets', coalesce((select jsonb_object_agg(pet, jsonb_build_array(ms, form)) from (
      select pet, sum(ms) as ms, max(form) as form from progress.pets where user_id = who and device is distinct from but group by pet) p), '{}'),
    'feats', (select jsonb_build_object('ms', sum(ms), 'sessions', sum(sessions), 'days', sum(days), 'longest', max(longest), 'calm', sum(calm),
      'won', (select coalesce(jsonb_agg(distinct w order by w), '[]') from progress.feats a, unnest(a.won) w where a.user_id = who and a.device is distinct from but))
      from progress.feats where user_id = who and device is distinct from but having count(*) > 0)
  );
$$;

-- ---------- The doors ----------

/*
 * Bring this browser's drawer up to date, and read what the others have: one trip for both.
 *   p_known  this browser has a drawer here, as far as it knows
 *   p_wipe   first, delete the numbers of all of them
 *   p_days   {"2026-12-26": [focus in ms, sessions, goals, nudges, comebacks]}
 *   p_pets   {"pip": [ms, form]}
 *   p_feats  {"ms", "sessions", "days", "longest", "calm", "won": [...]}, or null
 * {"error": "gone"}: that account was deleted. {"error": "lost"}: this browser's drawer was deleted or put
 * away since it last came, so what it had sent is no longer its own.
 */
create function public.account_sync(p_device uuid, p_known boolean, p_wipe boolean, p_days jsonb, p_pets jsonb, p_feats jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  seen date;
begin
  if p_device is null or p_device = progress.past() then raise exception 'bad device'; end if;
  -- A session lasts an hour more than a deleted account.
  if not exists (select from auth.users where id = me) then return '{"error": "gone"}'; end if;
  insert into progress.people (user_id, seen_on) values (me, current_date - 1) on conflict do nothing;
  -- One browser of a person at a time.
  select seen_on into seen from progress.people where user_id = me for update;
  if seen < current_date then
    update progress.people set seen_on = current_date where user_id = me;
    perform progress.tidy();
  end if;

  if p_wipe then
    perform progress.wipe(me);
  elsif p_known and not exists (select from progress.devices where user_id = me and id = p_device) then
    return '{"error": "lost"}';
  end if;
  insert into progress.devices (user_id, id) values (me, p_device) on conflict (user_id, id) do update set seen_at = clock_timestamp();
  -- Every time a browser is reinstalled it is a new one. Twenty is plenty.
  perform progress.put_away(me, id) from (
    select id from progress.devices where user_id = me and id not in (progress.past(), p_device) order by seen_at desc offset 19
  ) old;

  delete from progress.days where user_id = me and device = p_device;
  insert into progress.days
    select me, p_device, key::date, progress.num(value->0, 86400000), progress.num(value->1, 10000), progress.num(value->2, 10000), progress.num(value->3, 10000), progress.num(value->4, 10000)
    from jsonb_each(p_days)
    where key ~ '^\d{4}-\d{2}-\d{2}$' and key between (current_date - 15)::text and (current_date + 1)::text;

  delete from progress.pets where user_id = me and device = p_device;
  insert into progress.pets
    select me, p_device, key, progress.num(value->0, 1000000000000), greatest(progress.num(value->1, 3), 1)
    from jsonb_each(p_pets) where key ~ '^[a-z0-9-]{1,40}$' limit 300;

  delete from progress.feats where user_id = me and device = p_device;
  if jsonb_typeof(p_feats) = 'object' then
    insert into progress.feats values (me, p_device, progress.num(p_feats->'ms', 1000000000000), progress.num(p_feats->'sessions', 1000000),
      progress.num(p_feats->'days', 100000), progress.num(p_feats->'longest', 86400000), progress.num(p_feats->'calm', 1000000),
      array(select distinct w from jsonb_array_elements_text(case when jsonb_typeof(p_feats->'won') = 'array' then p_feats->'won' else '[]' end) w
        where w ~ '^[a-z0-9]{1,40}$' order by w limit 100));
  end if;

  return progress.total(me, p_device);
end $$;

/* Everything there is about who asks, to take it with them (articles 15 and 20 of the GDPR). */
create function public.account_export() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
    'last_connected_on', (select seen_on from progress.people p where p.user_id = u.id),
    'browsers', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'last_connected_at', seen_at) order by seen_at), '[]') from progress.devices d where d.user_id = u.id),
    'sign_ins', (select coalesce(jsonb_agg(jsonb_build_object('created_at', created_at, 'refreshed_at', refreshed_at, 'ip', host(ip), 'user_agent', user_agent) order by created_at), '[]') from auth.sessions s where s.user_id = u.id),
    'progress', progress.total(u.id, null)
  ) from auth.users u where u.id = auth.uid();
$$;

/* The account and all of it, now. The rest goes with the first line, by its foreign keys. */
create function public.account_delete() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from auth.users where id = auth.uid();
  delete from auth.audit_log_entries where payload->>'actor_id' = auth.uid()::text;
  return '{}';
end $$;

-- Postgres lets everybody run a new function, and Supabase gives the ones in "public" to who has not signed in too.
revoke all on all functions in schema progress from public;
revoke all on function public.account_sync, public.account_export, public.account_delete from public, anon;
grant execute on function public.account_sync, public.account_export, public.account_delete to authenticated;
