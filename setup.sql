-- Run this once in Supabase: SQL Editor > New query > paste > Run

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null,
  name text not null, father text not null,
  phone text not null, grade text not null,
  approved boolean not null default false,
  is_admin boolean not null default false
);
create table competitions (
  id uuid primary key default gen_random_uuid(),
  title text not null, code text unique not null,
  seconds int not null check (seconds between 10 and 600),
  words text[] not null check (cardinality(words) > 0),
  is_open boolean not null default false,
  created_at timestamptz not null default now()
);
create table attempts (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  started_at timestamptz not null default now(), finished_at timestamptz,
  wpm numeric, accuracy numeric, consistency numeric, errors int, score numeric,
  unique (competition_id, user_id)   -- one attempt each
);

-- Make a profile when someone registers. They can never make themselves admin.
create function new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare m jsonb := new.raw_user_meta_data;
begin
  insert into profiles (id, username, name, father, phone, grade)
  values (new.id, split_part(new.email, '@', 1), trim(m->>'name'), trim(m->>'father'),
          trim(m->>'phone'), m->>'grade');
  return new;
end $$;
create trigger on_new_user after insert on auth.users for each row execute function new_user();

create function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select is_admin from profiles where id = auth.uid()), false) $$;

-- Who may see or change what
alter table profiles enable row level security;
alter table competitions enable row level security;
alter table attempts enable row level security;
create policy own_or_admin on profiles for select using (id = auth.uid() or is_admin());
create policy admin_update on profiles for update using (is_admin());
create policy admin_all on competitions for all using (is_admin()) with check (is_admin());
create policy see_attempts on attempts for select using (user_id = auth.uid() or is_admin());
create policy reset_attempt on attempts for delete using (is_admin());
grant select, update on profiles to authenticated;
grant select, insert, update, delete on competitions to authenticated;
grant select, delete on attempts to authenticated;

-- The only way a competitor gets the words
create function start_attempt(p_code text) returns json language plpgsql security definer set search_path = public as $$
declare c competitions;
begin
  if not exists (select 1 from profiles where id = auth.uid() and approved) then
    raise exception 'Your account is not approved yet';
  end if;
  select * into c from competitions where code = upper(trim(p_code)) and is_open;
  if not found then raise exception 'No open competition has that code'; end if;
  insert into attempts (competition_id, user_id) values (c.id, auth.uid()) on conflict do nothing;
  if not found then raise exception 'You have already used your attempt'; end if;
  return json_build_object('id', c.id, 'words', c.words, 'seconds', c.seconds);
end $$;

-- The server calculates speed and score itself
create function submit_attempt(p_competition uuid, p_typed text[], p_total int, p_correct int, p_consistency numeric)
returns attempts language plpgsql security definer set search_path = public as $$
declare a attempts; c competitions; good int := 0; n int; i int; w text; t text; speed numeric; acc numeric;
begin
  select * into a from attempts where competition_id = p_competition and user_id = auth.uid() for update;
  if not found then raise exception 'No attempt found'; end if;
  if a.finished_at is not null then return a; end if;
  select * into c from competitions where id = p_competition;
  if now() < a.started_at + make_interval(secs => c.seconds - 2) then raise exception 'Too early'; end if;
  if now() > a.started_at + make_interval(secs => c.seconds + 600) then raise exception 'Too late, ask the admin'; end if;
  n := coalesce(cardinality(p_typed), 0);
  for i in 1..n loop
    w := c.words[(i - 1) % cardinality(c.words) + 1];
    t := p_typed[i];
    if i < n and t = w then good := good + length(w) + 1;
    elsif i = n and t = left(w, length(t)) then good := good + length(t);
    end if;
  end loop;
  if p_total < 1 or p_correct > p_total or p_correct < good or good > c.seconds * 25 then
    raise exception 'Result is not valid';
  end if;
  speed := good / 5.0 / (c.seconds / 60.0);
  acc := p_correct::numeric / p_total;
  update attempts set finished_at = now(), wpm = round(speed, 1), accuracy = round(acc * 100, 1),
    consistency = round(least(greatest(p_consistency, 0), 100), 1),
    errors = p_total - p_correct, score = round(speed * acc * acc, 1)
  where id = a.id returning * into a;
  return a;
end $$;

-- Competitors see it after you close the competition
create function leaderboard(p_code text)
returns table (full_name text, wpm numeric, accuracy numeric, consistency numeric, errors int, score numeric)
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() and exists (select 1 from competitions where code = upper(trim(p_code)) and is_open) then
    raise exception 'The leaderboard appears after the competition closes';
  end if;
  return query select p.name || ' ' || p.father, a.wpm, a.accuracy, a.consistency, a.errors, a.score
    from attempts a join profiles p on p.id = a.user_id join competitions c on c.id = a.competition_id
    where c.code = upper(trim(p_code)) and a.finished_at is not null
    order by a.score desc, a.consistency desc;
end $$;

revoke execute on function start_attempt, submit_attempt, leaderboard from public, anon;
grant execute on function start_attempt, submit_attempt, leaderboard to authenticated;
