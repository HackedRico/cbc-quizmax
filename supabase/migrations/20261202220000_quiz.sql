create schema quiz;
revoke all on schema quiz from public;

create table quiz.organizer (
  id boolean primary key default true check (id),
  passcode_hash text not null
);

create table quiz.packs (
  id text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  title text not null,
  questions jsonb not null,
  updated_at timestamptz not null default now()
);

create table quiz.games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[0-9]{6}$'),
  title text not null,
  host_token_hash text not null unique,
  phase text not null default 'lobby' check (phase in ('lobby', 'question', 'reveal', 'final')),
  position int not null default 0,
  question_count int not null check (question_count > 0),
  opens_at timestamptz,
  closes_at timestamptz,
  join_locked boolean not null default false,
  player_cap int not null default 400,
  created_at timestamptz not null default now()
);

create table quiz.game_questions (
  game_id uuid not null references quiz.games on delete cascade,
  position int not null,
  prompt text not null,
  choices text[] not null,
  answer int not null,
  seconds int not null,
  primary key (game_id, position)
);

create table quiz.players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null,
  nickname text not null,
  token_hash text not null unique,
  total int not null default 0,
  kicked boolean not null default false,
  joined_at timestamptz not null default now()
);
create unique index players_nickname on quiz.players (game_id, lower(nickname));
create index players_rank on quiz.players (game_id, total desc) where not kicked;

create table quiz.answers (
  player_id uuid not null references quiz.players on delete cascade,
  game_id uuid not null,
  position int not null,
  choice int not null,
  points int not null,
  received_at timestamptz not null default now(),
  primary key (player_id, position)
);
create index answers_question on quiz.answers (game_id, position);

alter table quiz.organizer enable row level security;
alter table quiz.packs enable row level security;
alter table quiz.games enable row level security;
alter table quiz.game_questions enable row level security;
alter table quiz.players enable row level security;
alter table quiz.answers enable row level security;

create function quiz.hash_token(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
$$;

create function quiz.new_token() returns text
language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
$$;

create function quiz.fail(p_code text, p_message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = p_code, message = p_message;
end
$$;

create function quiz.require_organizer(p_passcode text) returns void
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from quiz.organizer where passcode_hash = quiz.hash_token(p_passcode)) then
    perform quiz.fail('QZ401', 'Wrong organizer passcode');
  end if;
end
$$;

create function quiz.validate_pack(p_pack jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  q jsonb;
  label text;
begin
  if coalesce(jsonb_typeof(p_pack -> 'questions'), '') <> 'array'
    or jsonb_array_length(p_pack -> 'questions') not between 1 and 50
    or coalesce(length(p_pack ->> 'title'), 0) not between 1 and 80 then
    perform quiz.fail('QZ422', 'Pack needs a title and 1 to 50 questions');
  end if;
  for q in select value from jsonb_array_elements(p_pack -> 'questions') loop
    label := 'Invalid question: ' || left(coalesce(q ->> 'prompt', '(no prompt)'), 60);
    if coalesce(jsonb_typeof(q -> 'choices'), '') <> 'array'
      or jsonb_array_length(q -> 'choices') not between 2 and 4
      or exists (select 1 from jsonb_array_elements(q -> 'choices') c
                 where jsonb_typeof(c) <> 'string' or length(c #>> '{}') not between 1 and 80) then
      perform quiz.fail('QZ422', label);
    end if;
    if coalesce(length(q ->> 'prompt'), 0) not between 1 and 160
      or coalesce(jsonb_typeof(q -> 'answer'), '') <> 'number'
      or coalesce(jsonb_typeof(q -> 'seconds'), '') <> 'number'
      or (q ->> 'answer')::numeric not in (select generate_series(0, jsonb_array_length(q -> 'choices') - 1))
      or (q ->> 'seconds')::numeric not in (select generate_series(5, 120)) then
      perform quiz.fail('QZ422', label);
    end if;
  end loop;
end
$$;

create function quiz.delete_game(p_game uuid) returns void
language sql set search_path = '' as $$
  delete from quiz.answers where game_id = p_game;
  delete from quiz.players where game_id = p_game;
  delete from quiz.games where id = p_game;
$$;

create function quiz.leaderboard(p_game uuid, p_limit int) returns json
language sql stable set search_path = '' as $$
  select coalesce(json_agg(json_build_object('nickname', nickname, 'total', total) order by total desc, joined_at), '[]'::json)
  from (
    select nickname, total, joined_at from quiz.players
    where game_id = p_game and not kicked
    order by total desc, joined_at
    limit p_limit
  ) top
$$;

create function quiz.game_lock_key(p_game uuid) returns bigint
language sql immutable set search_path = '' as $$
  select hashtextextended(p_game::text, 0)
$$;

create function quiz.host_game_id(p_host_token text) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  game_id uuid;
begin
  select id into game_id from quiz.games where host_token_hash = quiz.hash_token(p_host_token);
  if game_id is null then
    perform quiz.fail('QZ401', 'Unknown host token');
  end if;
  return game_id;
end
$$;

create function quiz.purge_stale_games() returns void
language plpgsql set search_path = '' as $$
declare
  stale uuid;
begin
  for stale in select id from quiz.games where created_at < now() - interval '72 hours' loop
    perform quiz.delete_game(stale);
  end loop;
end
$$;

create function public.load_pack(p_passcode text, p_pack jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform quiz.require_organizer(p_passcode);
  if coalesce(p_pack ->> 'id', '') !~ '^[a-z0-9-]{1,40}$' then
    perform quiz.fail('QZ422', 'Pack id must be lowercase letters, digits and dashes');
  end if;
  perform quiz.validate_pack(p_pack);
  insert into quiz.packs (id, title, questions)
  values (p_pack ->> 'id', p_pack ->> 'title', p_pack -> 'questions')
  on conflict (id) do update set title = excluded.title, questions = excluded.questions, updated_at = now();
  return p_pack ->> 'id';
end
$$;

create function public.create_game(p_passcode text, p_pack_id text, p_code text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare
  pack quiz.packs;
  game_code text := p_code;
  host_token text := quiz.new_token();
  game_id uuid;
begin
  perform quiz.require_organizer(p_passcode);
  perform quiz.purge_stale_games();

  select * into pack from quiz.packs where id = p_pack_id;
  if not found then
    perform quiz.fail('QZ404', 'No pack with that id, load it first');
  end if;

  if game_code is null then
    loop
      game_code := lpad(floor(random() * 1000000)::int::text, 6, '0');
      exit when not exists (select 1 from quiz.games where code = game_code);
    end loop;
  elsif game_code !~ '^[0-9]{6}$' then
    perform quiz.fail('QZ422', 'Game code must be 6 digits');
  elsif exists (select 1 from quiz.games where code = game_code) then
    perform quiz.fail('QZ409', 'That code is in use, end that game first');
  end if;

  insert into quiz.games (code, title, host_token_hash, question_count)
  values (game_code, pack.title, quiz.hash_token(host_token), jsonb_array_length(pack.questions))
  returning id into game_id;

  insert into quiz.game_questions (game_id, position, prompt, choices, answer, seconds)
  select game_id, q.ordinality - 1, q.value ->> 'prompt',
         array(select jsonb_array_elements_text(q.value -> 'choices')),
         (q.value ->> 'answer')::int, (q.value ->> 'seconds')::int
  from jsonb_array_elements(pack.questions) with ordinality q;

  return json_build_object('code', game_code, 'host_token', host_token);
end
$$;

create function public.delete_game(p_passcode text, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  game_id uuid;
begin
  perform quiz.require_organizer(p_passcode);
  select id into game_id from quiz.games where code = p_code;
  if game_id is null then
    return false;
  end if;
  perform quiz.delete_game(game_id);
  return true;
end
$$;

create function public.join_game(p_code text, p_nickname text) returns json
language plpgsql security definer set search_path = '' as $$
declare
  max_raw_length constant int := 100;
  hidden_characters constant text :=
    '[\x01-\x1f\x7f-\x9f\x200b-\x200f\x202a-\x202e\x2060-\x2064\x2066-\x2069\xfeff]';
  game quiz.games;
  nickname text;
  token text := quiz.new_token();
begin
  if length(p_nickname) > max_raw_length then
    perform quiz.fail('QZ422', 'Nickname must be 1 to 20 characters');
  end if;
  nickname := btrim(regexp_replace(coalesce(p_nickname, ''), '\s+', ' ', 'g'));
  if nickname ~ hidden_characters then
    perform quiz.fail('QZ422', 'Nickname has hidden characters, type it again with plain text');
  end if;
  if length(nickname) not between 1 and 20 then
    perform quiz.fail('QZ422', 'Nickname must be 1 to 20 characters');
  end if;
  select * into game from quiz.games where code = btrim(coalesce(p_code, ''));
  if not found then
    perform quiz.fail('QZ404', 'No game with that code');
  end if;
  if game.join_locked or game.phase = 'final' then
    perform quiz.fail('QZ423', 'Joining is closed for this game');
  end if;
  if (select count(*) from quiz.players where game_id = game.id and not kicked) >= game.player_cap then
    perform quiz.fail('QZ429', 'This game is full');
  end if;
  begin
    insert into quiz.players (game_id, nickname, token_hash)
    values (game.id, nickname, quiz.hash_token(token));
  exception when unique_violation then
    perform quiz.fail('QZ409', 'That nickname is taken');
  end;
  return json_build_object('token', token, 'nickname', nickname, 'code', game.code);
end
$$;

create function public.player_state(p_token text) returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  me quiz.players;
  game quiz.games;
  q quiz.game_questions;
  mine quiz.answers;
  question_open boolean;
begin
  select * into me from quiz.players where token_hash = quiz.hash_token(p_token);
  if not found then
    return json_build_object('status', 'gone', 'server_now', now());
  end if;
  if me.kicked then
    return json_build_object('status', 'kicked', 'server_now', now());
  end if;
  select * into game from quiz.games where id = me.game_id;
  select * into q from quiz.game_questions where game_id = game.id and position = game.position;
  select * into mine from quiz.answers where player_id = me.id and position = game.position;
  question_open := game.phase in ('question', 'reveal');

  return json_build_object(
    'status', 'ok',
    'server_now', now(),
    'nickname', me.nickname,
    'code', game.code,
    'title', game.title,
    'phase', game.phase,
    'position', game.position,
    'question_count', game.question_count,
    'opens_at', game.opens_at,
    'closes_at', game.closes_at,
    'player_count', case when game.phase = 'lobby'
      then (select count(*) from quiz.players where game_id = game.id and not kicked) end,
    'prompt', case when question_open then q.prompt end,
    'choices', case when question_open then q.choices end,
    'my_choice', mine.choice,
    'answer', case when game.phase = 'reveal' then q.answer end,
    'my_points', case when game.phase = 'reveal' then coalesce(mine.points, 0) end,
    'total', case when game.phase in ('reveal', 'final') then me.total end,
    'rank', case when game.phase in ('reveal', 'final') then
      1 + (select count(*) from quiz.players where game_id = game.id and not kicked and total > me.total) end
  );
end
$$;

create function public.submit_answer(p_token text, p_position int, p_choice int) returns json
language plpgsql security definer set search_path = '' as $$
declare
  me quiz.players;
  game quiz.games;
  q quiz.game_questions;
  elapsed numeric;
  points int := 0;
  stored int;
begin
  perform set_config('synchronous_commit', 'off', true);
  select * into me from quiz.players where token_hash = quiz.hash_token(p_token);
  if not found or me.kicked then
    return json_build_object('status', 'gone');
  end if;
  perform pg_advisory_xact_lock_shared(quiz.game_lock_key(me.game_id));
  select * into game from quiz.games where id = me.game_id;
  if game.phase <> 'question' or game.position <> p_position then
    return json_build_object('status', 'closed');
  end if;
  select choice into stored from quiz.answers where player_id = me.id and position = p_position;
  if found then
    return json_build_object('status', 'locked', 'choice', stored);
  end if;
  if now() < game.opens_at - interval '1 second' then
    return json_build_object('status', 'early');
  end if;
  if now() > game.closes_at + interval '2 seconds' then
    return json_build_object('status', 'late');
  end if;
  select * into q from quiz.game_questions where game_id = game.id and position = game.position;
  if p_choice is null or p_choice < 0 or p_choice >= cardinality(q.choices) then
    perform quiz.fail('QZ422', 'Choice out of range');
  end if;
  if p_choice = q.answer then
    elapsed := least(greatest(extract(epoch from now() - game.opens_at), 0), q.seconds);
    points := round(1000 - 500 * elapsed / q.seconds);
  end if;

  insert into quiz.answers (player_id, game_id, position, choice, points)
  values (me.id, game.id, p_position, p_choice, points)
  on conflict (player_id, position) do nothing;
  select choice into stored from quiz.answers where player_id = me.id and position = p_position;
  return json_build_object('status', 'locked', 'choice', stored);
end
$$;

create function public.host_state(p_host_token text) returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  game quiz.games;
  q quiz.game_questions;
begin
  select * into game from quiz.games where host_token_hash = quiz.hash_token(p_host_token);
  if not found then
    return json_build_object('status', 'gone', 'server_now', now());
  end if;
  select * into q from quiz.game_questions where game_id = game.id and position = game.position;

  return json_build_object(
    'status', 'ok',
    'server_now', now(),
    'code', game.code,
    'title', game.title,
    'phase', game.phase,
    'position', game.position,
    'question_count', game.question_count,
    'opens_at', game.opens_at,
    'closes_at', game.closes_at,
    'join_locked', game.join_locked,
    'player_count', (select count(*) from quiz.players where game_id = game.id and not kicked),
    'lobby', case when game.phase = 'lobby' then (
      select coalesce(json_agg(json_build_object('id', id, 'nickname', nickname) order by joined_at desc), '[]'::json)
      from (select id, nickname, joined_at from quiz.players
            where game_id = game.id and not kicked order by joined_at desc limit 80) recent) end,
    'prompt', case when game.phase in ('question', 'reveal') then q.prompt end,
    'choices', case when game.phase in ('question', 'reveal') then q.choices end,
    'seconds', q.seconds,
    'answered', case when game.phase in ('question', 'reveal') then
      (select count(*) from quiz.answers where game_id = game.id and position = game.position) end,
    'answer', case when game.phase = 'reveal' then q.answer end,
    'distribution', case when game.phase = 'reveal' then (
      select json_agg(coalesce(c.n, 0) order by i)
      from generate_series(0, cardinality(q.choices) - 1) i
      left join (select choice, count(*) n from quiz.answers
                 where game_id = game.id and position = game.position group by choice) c on c.choice = i) end,
    'leaders', case when game.phase in ('reveal', 'final') then quiz.leaderboard(game.id, 10) end
  );
end
$$;

create function public.host_advance(p_host_token text, p_phase text, p_position int) returns json
language plpgsql security definer set search_path = '' as $$
declare
  game quiz.games;
  lead interval := interval '6 seconds';
  next_seconds int;
begin
  select * into game from quiz.games where host_token_hash = quiz.hash_token(p_host_token);
  if not found then
    perform quiz.fail('QZ401', 'Unknown host token');
  end if;
  perform pg_advisory_xact_lock(quiz.game_lock_key(game.id));
  select * into game from quiz.games where id = game.id for update;
  if game.phase <> p_phase or game.position <> p_position
    or (game.phase = 'question' and now() < game.opens_at) then
    return json_build_object('phase', game.phase, 'position', game.position);
  end if;

  if game.phase = 'question' then
    update quiz.players p set total = p.total + a.points
    from quiz.answers a
    where a.game_id = game.id and a.position = game.position and a.points > 0 and p.id = a.player_id;
    update quiz.games set phase = 'reveal', closes_at = least(closes_at, now()) where id = game.id;
    return json_build_object('phase', 'reveal', 'position', game.position);
  end if;

  if game.phase = 'final' or (game.phase = 'reveal' and game.position + 1 >= game.question_count) then
    update quiz.games set phase = 'final', join_locked = true where id = game.id;
    return json_build_object('phase', 'final', 'position', game.position);
  end if;

  if game.phase = 'reveal' then
    game.position := game.position + 1;
  end if;
  select seconds into next_seconds from quiz.game_questions where game_id = game.id and position = game.position;
  update quiz.games set
    phase = 'question',
    position = game.position,
    opens_at = now() + lead,
    closes_at = now() + lead + make_interval(secs => next_seconds),
    join_locked = join_locked or game.position >= 1
  where id = game.id;
  return json_build_object('phase', 'question', 'position', game.position);
end
$$;

create function public.host_set_join_locked(p_host_token text, p_locked boolean) returns boolean
language sql security definer set search_path = '' as $$
  update quiz.games set join_locked = p_locked
  where host_token_hash = quiz.hash_token(p_host_token)
  returning join_locked
$$;

create function public.host_kick(p_host_token text, p_player uuid) returns boolean
language sql security definer set search_path = '' as $$
  update quiz.players p set kicked = true
  from quiz.games g
  where g.host_token_hash = quiz.hash_token(p_host_token) and p.game_id = g.id and p.id = p_player
  returning true
$$;

create function public.end_game(p_host_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  game_id uuid;
begin
  select id into game_id from quiz.games where host_token_hash = quiz.hash_token(p_host_token);
  if game_id is null then
    return false;
  end if;
  perform quiz.delete_game(game_id);
  return true;
end
$$;

create function public.host_packs(p_host_token text) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  perform quiz.host_game_id(p_host_token);
  return (
    select coalesce(json_agg(json_build_object(
      'id', id, 'title', title, 'question_count', jsonb_array_length(questions)) order by title, id), '[]'::json)
    from quiz.packs
  );
end
$$;

create function public.host_restart(p_host_token text, p_pack_id text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare
  target uuid := quiz.host_game_id(p_host_token);
  pack quiz.packs;
begin
  perform pg_advisory_xact_lock(quiz.game_lock_key(target));

  if p_pack_id is not null then
    select * into pack from quiz.packs where id = p_pack_id;
    if not found then
      perform quiz.fail('QZ404', 'No pack with that id, load it first');
    end if;
    delete from quiz.game_questions where game_id = target;
    insert into quiz.game_questions (game_id, position, prompt, choices, answer, seconds)
    select target, q.ordinality - 1, q.value ->> 'prompt',
           array(select jsonb_array_elements_text(q.value -> 'choices')),
           (q.value ->> 'answer')::int, (q.value ->> 'seconds')::int
    from jsonb_array_elements(pack.questions) with ordinality q;
    update quiz.games set title = pack.title, question_count = jsonb_array_length(pack.questions)
    where id = target;
  end if;

  delete from quiz.answers where game_id = target;
  update quiz.players set total = 0 where game_id = target and total <> 0;
  update quiz.games set
    phase = 'lobby',
    position = 0,
    opens_at = null,
    closes_at = null,
    join_locked = false,
    created_at = now()
  where id = target;
  return json_build_object('phase', 'lobby', 'position', 0);
end
$$;

revoke execute on all functions in schema public from public;
grant execute on function
  public.load_pack(text, jsonb),
  public.create_game(text, text, text),
  public.delete_game(text, text),
  public.join_game(text, text),
  public.player_state(text),
  public.submit_answer(text, int, int),
  public.host_state(text),
  public.host_advance(text, text, int),
  public.host_set_join_locked(text, boolean),
  public.host_kick(text, uuid),
  public.end_game(text),
  public.host_packs(text),
  public.host_restart(text, text)
to anon, authenticated;
