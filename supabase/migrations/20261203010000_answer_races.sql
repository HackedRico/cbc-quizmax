create function quiz.game_lock_key(p_game uuid) returns bigint
language sql immutable set search_path = '' as $$
  select hashtextextended(p_game::text, 0)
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

create or replace function public.host_advance(p_host_token text, p_phase text, p_position int) returns json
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

create or replace function quiz.purge_stale_games() returns void
language plpgsql set search_path = '' as $$
declare
  stale uuid;
begin
  for stale in select id from quiz.games where created_at < now() - interval '72 hours' loop
    perform quiz.delete_game(stale);
  end loop;
end
$$;

create or replace function public.create_game(p_passcode text, p_pack_id text, p_code text default null) returns json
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
