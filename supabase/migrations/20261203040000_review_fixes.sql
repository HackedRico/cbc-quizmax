create or replace function public.player_state(p_token text) returns json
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
  question_open := game.phase = 'reveal' or (game.phase = 'question' and now() >= game.opens_at);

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

create or replace function public.submit_answer(p_token text, p_position int, p_choice int) returns json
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
  if now() < game.opens_at then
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

create or replace function public.join_game(p_code text, p_nickname text) returns json
language plpgsql security definer set search_path = '' as $$
declare
  max_raw_length constant int := 100;
  hidden_characters constant text :=
    '[\x01-\x1f\x7f-\x9f\x200b-\x200f\x202a-\x202e\x2060-\x2064\x2066-\x2069\xfeff]';
  join_window constant interval := interval '10 seconds';
  joins_per_window constant int := 120;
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
  select * into game from quiz.games where code = btrim(coalesce(p_code, '')) for update;
  if not found then
    perform quiz.fail('QZ404', 'No game with that code');
  end if;
  if game.join_locked or game.phase = 'final' then
    perform quiz.fail('QZ423', 'Joining is closed for this game');
  end if;
  if (select count(*) from quiz.players where game_id = game.id and not kicked) >= game.player_cap then
    perform quiz.fail('QZ429', 'This game is full');
  end if;
  if (select count(*) from quiz.players where game_id = game.id and joined_at > now() - join_window) >= joins_per_window then
    perform quiz.fail('QZ429', 'Lots of players are joining right now. Wait a few seconds and try again.');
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

create function public.host_kick_recent(p_host_token text, p_seconds int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  removed int;
begin
  if p_seconds is null or p_seconds not between 1 and 600 then
    perform quiz.fail('QZ422', 'Seconds must be 1 to 600');
  end if;
  update quiz.players set kicked = true
  where game_id = quiz.host_game_id(p_host_token) and not kicked
    and joined_at > now() - make_interval(secs => p_seconds);
  get diagnostics removed = row_count;
  return removed;
end
$$;

revoke execute on function public.host_kick_recent(text, int) from public;
grant execute on function public.host_kick_recent(text, int) to anon, authenticated;

create or replace function quiz.validate_pack(p_pack jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  q jsonb;
  label text;
begin
  if coalesce(jsonb_typeof(p_pack -> 'questions'), '') <> 'array'
    or jsonb_array_length(p_pack -> 'questions') not between 1 and 50
    or coalesce(jsonb_typeof(p_pack -> 'title'), '') <> 'string'
    or coalesce(length(p_pack ->> 'title'), 0) not between 1 and 80 then
    perform quiz.fail('QZ422', 'Pack needs a title and 1 to 50 questions');
  end if;
  for q in select value from jsonb_array_elements(p_pack -> 'questions') loop
    label := 'Invalid question: ' || left(coalesce(q ->> 'prompt', '(no prompt)'), 60);
    if coalesce(jsonb_typeof(q -> 'choices'), '') <> 'array'
      or jsonb_array_length(q -> 'choices') not between 2 and 4
      or exists (select 1 from jsonb_array_elements(q -> 'choices') c
                 where jsonb_typeof(c) <> 'string' or length(c #>> '{}') not between 1 and 60)
      or (select count(distinct lower(c #>> '{}')) from jsonb_array_elements(q -> 'choices') c)
         <> jsonb_array_length(q -> 'choices') then
      perform quiz.fail('QZ422', label);
    end if;
    if coalesce(jsonb_typeof(q -> 'prompt'), '') <> 'string'
      or length(q ->> 'prompt') not between 1 and 120
      or coalesce(jsonb_typeof(q -> 'answer'), '') <> 'number'
      or coalesce(jsonb_typeof(q -> 'seconds'), '') <> 'number'
      or (q ->> 'answer')::numeric not in (select generate_series(0, jsonb_array_length(q -> 'choices') - 1))
      or (q ->> 'seconds')::numeric not in (select generate_series(5, 120)) then
      perform quiz.fail('QZ422', label);
    end if;
  end loop;
end
$$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('quiz-purge-stale-games', '17 * * * *', 'select quiz.purge_stale_games()');
  end if;
end
$$;
