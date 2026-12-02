create or replace function public.join_game(p_code text, p_nickname text) returns json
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
