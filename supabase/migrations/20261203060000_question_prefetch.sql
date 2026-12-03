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
  question_open := game.phase = 'reveal' or (game.phase = 'question' and now() >= game.opens_at - interval '2 seconds');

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
