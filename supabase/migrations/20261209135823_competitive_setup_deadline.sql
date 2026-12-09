alter table "public"."games" drop constraint "games_time_control_shape";

alter table "public"."games" add constraint "games_time_control_shape" CHECK (((time_control IS NULL) OR
CASE
    WHEN ((jsonb_typeof((time_control -> 'base_ms'::text)) = 'number'::text) AND (jsonb_typeof((time_control -> 'increment_ms'::text)) = 'number'::text)) THEN ((((time_control ->> 'base_ms'::text))::numeric >= (1)::numeric) AND (((time_control ->> 'base_ms'::text))::numeric <= (86400000)::numeric) AND ((((time_control ->> 'base_ms'::text))::numeric % (1)::numeric) = (0)::numeric) AND (((time_control ->> 'increment_ms'::text))::numeric >= (0)::numeric) AND (((time_control ->> 'increment_ms'::text))::numeric <= (3600000)::numeric) AND ((((time_control ->> 'increment_ms'::text))::numeric % (1)::numeric) = (0)::numeric))
    ELSE false
END)) not valid;

alter table "public"."games" validate constraint "games_time_control_shape";

set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.save_competitive_game(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb, p_result text, p_winner_seat smallint, p_mover smallint, p_running_seat smallint)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  -- The start countdown, also in ready_game: change both together.
  v_countdown constant interval := interval '3 seconds';
  v_game public.games;
  v_count integer := jsonb_array_length(p_moves);
  v_finished boolean := p_status = 'finished';
  v_ready smallint[];
  v_lobby_over boolean;
  v_left bigint;
  v_ms_0 integer;
  v_ms_1 integer;
begin
  perform public.compensate_clock_gap();

  select * into v_game
  from public.games
  where id = p_game_id and version = p_expected_version
  for update;
  if not found then
    return null;
  end if;

  if v_count = 0 then
    raise exception 'game % is competitive: no rematch', p_game_id using errcode = 'XC003';
  end if;
  if p_mover is null or p_mover not in (0, 1) or v_game.status <> 'playing'
    or p_status not in ('playing', 'finished') then
    raise exception 'bad competitive save of game %', p_game_id using errcode = 'XC004';
  end if;

  if v_game.lobby_deadline is not null then
    if now() >= v_game.lobby_deadline then
      raise exception 'game % is past its lobby deadline', p_game_id using errcode = 'XC002';
    end if;

    select array_agg(distinct s order by s) into v_ready
    from unnest(coalesce(v_game.lobby_ready, '{}'::smallint[]) || p_mover) as s;
    v_lobby_over := not v_finished and cardinality(v_ready) = 2 and p_running_seat is not null;

    update public.games
    set state = p_state, status = p_status, result = p_result, winner_seat = p_winner_seat,
      round = p_round, version = version + v_count, updated_at = now(),
      lobby_ready = v_ready,
      lobby_deadline = case when v_lobby_over or v_finished then null else lobby_deadline end,
      clock_seat = case when v_lobby_over then p_running_seat end,
      clock_since = case when v_lobby_over then now() + v_countdown end,
      end_reason = case when v_finished then 'outcome' end
    where id = p_game_id
    returning * into v_game;
  else
    -- A ready lobby has status 'lobby', refused above; here the game is in play.
    if v_game.clock_since is not null and now() < v_game.clock_since then
      raise exception 'game % starts at %', p_game_id, v_game.clock_since
        using errcode = 'XC001';
    end if;

    v_ms_0 := v_game.clock_ms_0;
    v_ms_1 := v_game.clock_ms_1;
    if v_game.clock_seat = p_mover then
      v_left := public.clock_left_ms(v_game, now());
      -- The flag wins over a move that arrives late, whatever the move was.
      if v_left <= 0 then
        return public.flag_locked_game(p_game_id);
      end if;
      v_left := v_left + (v_game.time_control ->> 'increment_ms')::integer;
      if p_mover = 0 then
        v_ms_0 := v_left;
      else
        v_ms_1 := v_left;
      end if;
    end if;

    -- An extra turn (Dots and boxes, a hit in Sink the Fleet) names the mover again: its clock
    -- keeps running from now, with the increment.
    update public.games
    set state = p_state, status = p_status, result = p_result, winner_seat = p_winner_seat,
      round = p_round, version = version + v_count, updated_at = now(),
      clock_ms_0 = v_ms_0, clock_ms_1 = v_ms_1,
      clock_seat = case when not v_finished then p_running_seat end,
      clock_since = case when not v_finished and p_running_seat is not null then now() end,
      end_reason = case when v_finished then 'outcome' end
    where id = p_game_id
    returning * into v_game;
  end if;

  insert into public.game_moves (game_id, version, round, seat, move)
  select p_game_id, p_expected_version + m.ordinality::integer, p_round,
    (m.value ->> 'seat')::smallint, m.value -> 'move'
  from jsonb_array_elements(p_moves) with ordinality as m;

  return v_game;
end;
$function$
;


