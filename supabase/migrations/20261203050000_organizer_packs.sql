create function quiz.pack_list() returns json
language sql stable set search_path = '' as $$
  select coalesce(json_agg(json_build_object(
    'id', id, 'title', title, 'question_count', jsonb_array_length(questions)) order by title, id), '[]'::json)
  from quiz.packs
$$;

create or replace function public.host_packs(p_host_token text) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  perform quiz.host_game_id(p_host_token);
  return quiz.pack_list();
end
$$;

create function public.organizer_packs(p_passcode text) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  perform quiz.require_organizer(p_passcode);
  return quiz.pack_list();
end
$$;

revoke execute on function public.organizer_packs(text) from public;
grant execute on function public.organizer_packs(text) to anon, authenticated;
