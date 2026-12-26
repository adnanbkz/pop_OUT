-- The leaderboard with friends: who focused the most this week, inside one small group.
--
-- What it keeps of a person: a nickname, which pet they have, and minutes per day for two weeks.
-- No e-mail, no account, no tasks, no websites.
--
-- How it is locked: the tables live in a schema that the API does not show, and nobody can touch them.
-- The only doors are the five functions at the end. Each asks for the person's secret, a long random
-- text that the extension makes and only it knows. In plain words: it is the ticket of a cloakroom.
-- Here we keep a fingerprint of the ticket (sha256), so not even this table can be used to pose as someone.

create schema board;
revoke all on schema board from public;

create table board.groups (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  created_at timestamptz not null default now()
);

-- One group per person. Who came first is the one who can take others out.
create table board.players (
  id uuid primary key default gen_random_uuid(),
  secret_hash bytea not null unique,
  group_id uuid not null references board.groups on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  pet text not null check (pet ~ '^[a-z0-9-]{1,40}$'),
  joined_at timestamptz not null default clock_timestamp(),
  -- Only the day: it is there to delete who stopped using it, not to know when somebody is awake.
  seen_on date not null default current_date
);
create index on board.players (group_id);
create index on board.players (seen_on);

create table board.days (
  player_id uuid not null references board.players on delete cascade,
  day date not null,
  minutes smallint not null check (minutes between 1 and 1440),
  primary key (player_id, day)
);
create index on board.days (day);

-- A second lock: with this on and no policies, the tables give nothing even if somebody grants them by mistake.
alter table board.groups enable row level security;
alter table board.players enable row level security;
alter table board.days enable row level security;

-- ---------- Inside: only the doors below use these ----------

/* Ten letters and digits without the ones that look alike (I and 1, O and 0): 32^10 codes, so guessing is hopeless. */
create function board.new_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(r.bytes, n) & 31) + 1, 1), '')
  from (select uuid_send(gen_random_uuid()) as bytes) r,
       -- Bytes 6 and 8 of a uuid are not all chance.
       unnest(array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) n;
$$;

/* No line breaks, and none of the invisible marks that turn the text around them. */
create function board.clean_name(name text) returns text
language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(regexp_replace(coalesce(name, ''), '[\u0001-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]', ' ', 'g'), '\s+', ' ', 'g')), 20);
$$;

create function board.hash(secret text) returns bytea
language plpgsql immutable set search_path = '' as $$
begin
  if secret is null or char_length(secret) not between 40 and 100 then
    raise exception 'bad secret';
  end if;
  return sha256(convert_to(secret, 'UTF8'));
end $$;

/* What is past its time goes. It runs when somebody uses the leaderboard, so there is no clock to keep. */
create function board.tidy() returns void
language sql volatile set search_path = '' as $$
  delete from board.days where day < current_date - 15;
  delete from board.players where seen_on < current_date - 180;
  delete from board.groups g where not exists (select from board.players p where p.group_id = g.id);
$$;

create function board.drop_player(who uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  its_group uuid;
begin
  delete from board.players where id = who returning group_id into its_group;
  -- The lock stops somebody from joining in the instant between looking and deleting.
  perform from board.groups where id = its_group for update;
  delete from board.groups g
    where g.id = its_group and not exists (select from board.players p where p.group_id = g.id);
end $$;

/* The first of the group. If they leave, it is the next one. */
create function board.first_of(of_group uuid) returns uuid
language sql stable set search_path = '' as $$
  select id from board.players where group_id = of_group order by joined_at, id limit 1;
$$;

-- ---------- The doors ----------
-- What can go wrong in normal use comes back as {"error": "..."}; anything else is a bug, and fails.

/* Start a group. */
create function public.board_create(p_secret text, p_name text, p_pet text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me bytea := board.hash(p_secret);
  its_name text := board.clean_name(p_name);
  its_group board.groups;
begin
  if its_name = '' then return jsonb_build_object('error', 'name'); end if;
  perform board.tidy();
  -- For everybody together, so that nobody can fill the free database with empty groups.
  if (select count(*) from board.groups where created_at > now() - interval '1 hour') >= 100
    or (select count(*) from board.groups) >= 20000 then
    return jsonb_build_object('error', 'busy');
  end if;
  -- The answer of an earlier try may have got lost on the way: this one takes its place.
  perform board.drop_player(id) from board.players where secret_hash = me;
  insert into board.groups (code) values (board.new_code()) returning * into its_group;
  insert into board.players (secret_hash, group_id, name, pet) values (me, its_group.id, its_name, p_pet);
  return jsonb_build_object('code', its_group.code);
end $$;

/* Join the group of a friend, with its code. */
create function public.board_join(p_secret text, p_code text, p_name text, p_pet text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me bytea := board.hash(p_secret);
  its_name text := board.clean_name(p_name);
  its_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  its_group uuid;
begin
  if its_name = '' then return jsonb_build_object('error', 'name'); end if;
  perform board.tidy();
  -- One at a time, or two could take the last place.
  select id into its_group from board.groups where code = its_code for update;
  if its_group is null then return jsonb_build_object('error', 'code'); end if;
  if (select count(*) from board.players where group_id = its_group and secret_hash <> me) >= 20 then
    return jsonb_build_object('error', 'full');
  end if;
  delete from board.players where secret_hash = me;
  insert into board.players (secret_hash, group_id, name, pet) values (me, its_group, its_name, p_pet);
  return jsonb_build_object('code', its_code);
end $$;

/*
 * Bring my minutes up to date and read the leaderboard: one trip for both.
 * p_today is the day where the person lives. p_days is {"2026-12-26": 45, ...}: the whole of each day,
 * not what to add, so sending the same twice changes nothing. A 0 deletes the day.
 */
create function public.board_sync(p_secret text, p_name text, p_pet text, p_today date, p_days jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me board.players;
  its_name text := board.clean_name(p_name);
  -- No place on Earth is more than a day away from ours.
  today date := least(greatest(p_today, current_date - 1), current_date + 1);
  -- The same week for everybody: from Monday.
  monday date := date_trunc('week', today)::date;
  chief uuid;
begin
  select * into me from board.players where secret_hash = board.hash(p_secret);
  if me.id is null then return jsonb_build_object('error', 'gone'); end if;
  if me.seen_on < current_date then perform board.tidy(); end if;
  if its_name = '' then its_name := me.name; end if;
  if (me.name, me.pet, me.seen_on) is distinct from (its_name, p_pet, current_date) then
    update board.players set name = its_name, pet = p_pet, seen_on = current_date where id = me.id;
  end if;

  with sent as (
    select key::date as day, least(value::int, 1440) as minutes
    from jsonb_each_text(case when jsonb_typeof(p_days) = 'object' then p_days else '{}' end)
    where key ~ '^\d{4}-\d{2}-\d{2}$' and value ~ '^\d{1,6}$'
  ), good as (
    select * from sent where day between monday - 7 and today
  ), gone as (
    delete from board.days d using good where d.player_id = me.id and d.day = good.day and good.minutes = 0
  )
  insert into board.days as d (player_id, day, minutes)
    select me.id, day, minutes from good where minutes > 0
    on conflict (player_id, day) do update set minutes = excluded.minutes where d.minutes <> excluded.minutes;

  chief := board.first_of(me.group_id);
  return jsonb_build_object(
    'code', (select code from board.groups where id = me.group_id),
    'week', monday,
    'chief', chief = me.id,
    'players', (
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'pet', p.pet, 'you', p.id = me.id,
        'minutes', coalesce(m.now, 0), 'before', coalesce(m.before, 0)
      ) order by coalesce(m.now, 0) desc, p.joined_at, p.id)
      from board.players p
      left join lateral (
        select sum(d.minutes) filter (where d.day >= monday) as now, sum(d.minutes) filter (where d.day < monday) as before
        from board.days d where d.player_id = p.id and d.day between monday - 7 and monday + 6
      ) m on true
      where p.group_id = me.group_id
    )
  );
end $$;

/* Leave: everything of this person is deleted, now. */
create function public.board_leave(p_secret text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform board.drop_player(id) from board.players where secret_hash = board.hash(p_secret);
  return '{}';
end $$;

/* The first of the group takes somebody out. The code changes, or they could come back with it. */
create function public.board_remove(p_secret text, p_player uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me board.players;
begin
  select * into me from board.players where secret_hash = board.hash(p_secret);
  if me.id is null then return jsonb_build_object('error', 'gone'); end if;
  if board.first_of(me.group_id) <> me.id or p_player = me.id then return jsonb_build_object('error', 'not-yours'); end if;
  delete from board.players where id = p_player and group_id = me.group_id;
  if found then update board.groups set code = board.new_code() where id = me.group_id; end if;
  return '{}';
end $$;

-- Postgres lets everybody run a new function. Here, only who comes through the API, and only the doors.
revoke all on all functions in schema board from public;
revoke all on function public.board_create, public.board_join, public.board_sync, public.board_leave, public.board_remove from public;
grant execute on function public.board_create, public.board_join, public.board_sync, public.board_leave, public.board_remove to anon;
