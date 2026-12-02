create or replace function public.host_state(p_host_token text) returns json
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
