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

revoke execute on function public.host_packs(text), public.host_restart(text, text) from public;
grant execute on function public.host_packs(text), public.host_restart(text, text) to anon, authenticated;
