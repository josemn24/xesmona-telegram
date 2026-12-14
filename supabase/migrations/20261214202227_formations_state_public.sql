drop function if exists "public"."create_game"(p_bot_id text, p_game_type text, p_created_by bigint, p_status text, p_state jsonb, p_players jsonb, p_mode text, p_bot_level text, p_inline_message_id text, p_chat_instance text);

drop function if exists "public"."join_game"(p_game_id uuid, p_expected_version integer, p_telegram_user_id bigint, p_display_name text, p_state jsonb, p_status text);

drop function if exists "public"."save_competitive_game"(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb, p_result text, p_winner_seat smallint, p_mover smallint, p_running_seat smallint);

drop function if exists "public"."save_game"(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb, p_result text, p_winner_seat smallint, p_mover smallint, p_running_seat smallint);

drop function if exists "public"."start_vs_bot"(p_game_id uuid, p_expected_version integer, p_bot_level text, p_bot_name text, p_state jsonb);

alter table "public"."games" add column "state_public" boolean not null default false;

set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.create_game(p_bot_id text, p_game_type text, p_created_by bigint, p_status text, p_state jsonb, p_players jsonb, p_mode text DEFAULT NULL::text, p_bot_level text DEFAULT NULL::text, p_inline_message_id text DEFAULT NULL::text, p_chat_instance text DEFAULT NULL::text, p_state_public boolean DEFAULT false)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_game public.games;
begin
  insert into public.games (
    bot_id, game_type, created_by, mode, bot_level, status, state, state_public,
    inline_message_id, chat_instance
  )
  values (
    p_bot_id, p_game_type, p_created_by, p_mode, p_bot_level, p_status, p_state,
    coalesce(p_state_public, false), p_inline_message_id, p_chat_instance
  )
  on conflict (bot_id, inline_message_id) where inline_message_id is not null do nothing
  returning * into v_game;

  if not found then
    return null;
  end if;

  insert into public.game_players (game_id, seat, kind, telegram_user_id, display_name)
  select v_game.id, (p ->> 'seat')::smallint, p ->> 'kind',
    (p ->> 'telegram_user_id')::bigint, p ->> 'display_name'
  from jsonb_array_elements(p_players) as p;

  return v_game;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.join_game(p_game_id uuid, p_expected_version integer, p_telegram_user_id bigint, p_display_name text, p_state jsonb, p_status text DEFAULT 'playing'::text, p_state_public boolean DEFAULT false)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_lobby constant interval := interval '2 minutes';
  v_game public.games;
begin
  if p_status is null or p_status not in ('lobby', 'playing') then
    raise exception 'join_game: bad status %', p_status using errcode = 'XC004';
  end if;

  update public.games
  set mode = 'pvp',
    status = case when time_control is null then 'playing' else p_status end,
    state = p_state,
    state_public = coalesce(p_state_public, false),
    clock_ms_0 = (time_control ->> 'base_ms')::integer,
    clock_ms_1 = (time_control ->> 'base_ms')::integer,
    lobby_ready = case when time_control is not null then '{}'::smallint[] end,
    lobby_deadline = case when time_control is not null then now() + v_lobby end,
    version = version + 1, updated_at = now()
  where id = p_game_id and version = p_expected_version and status = 'waiting'
  returning * into v_game;

  if not found then
    return null;
  end if;

  insert into public.game_players (game_id, seat, kind, telegram_user_id, display_name)
  values (p_game_id, 1, 'human', p_telegram_user_id, p_display_name);

  return v_game;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_competitive_game(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb, p_result text, p_winner_seat smallint, p_mover smallint, p_running_seat smallint, p_state_public boolean)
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
    set state = p_state, state_public = coalesce(p_state_public, false), status = p_status,
      result = p_result, winner_seat = p_winner_seat,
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
    set state = p_state, state_public = coalesce(p_state_public, false), status = p_status,
      result = p_result, winner_seat = p_winner_seat,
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

CREATE OR REPLACE FUNCTION public.save_game(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb DEFAULT '[]'::jsonb, p_result text DEFAULT NULL::text, p_winner_seat smallint DEFAULT NULL::smallint, p_mover smallint DEFAULT NULL::smallint, p_running_seat smallint DEFAULT NULL::smallint, p_state_public boolean DEFAULT false)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_game public.games;
  v_count integer := jsonb_array_length(p_moves);
  v_competitive boolean;
begin
  -- Read without a lock: a game's time control never changes once it has started, and a save of
  -- a game that changed meanwhile fails on its version anyway.
  select time_control is not null into v_competitive
  from public.games
  where id = p_game_id;

  if v_competitive then
    return public.save_competitive_game(
      p_game_id, p_expected_version, p_state, p_status, p_round, p_moves, p_result,
      p_winner_seat, p_mover, p_running_seat, p_state_public
    );
  end if;

  update public.games
  set state = p_state, state_public = coalesce(p_state_public, false), status = p_status,
    result = p_result, winner_seat = p_winner_seat,
    round = p_round, version = version + greatest(v_count, 1), updated_at = now()
  where id = p_game_id and version = p_expected_version
  returning * into v_game;

  if not found then
    return null;
  end if;

  insert into public.game_moves (game_id, version, round, seat, move)
  select p_game_id, p_expected_version + m.ordinality::integer, p_round,
    (m.value ->> 'seat')::smallint, m.value -> 'move'
  from jsonb_array_elements(p_moves) with ordinality as m;

  return v_game;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.start_vs_bot(p_game_id uuid, p_expected_version integer, p_bot_level text, p_bot_name text, p_state jsonb, p_state_public boolean DEFAULT false)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_game public.games;
begin
  update public.games
  set mode = 'vs_bot', bot_level = p_bot_level, status = 'playing', state = p_state,
    state_public = coalesce(p_state_public, false), time_control = null, version = version + 1, updated_at = now()
  where id = p_game_id and version = p_expected_version and status = 'waiting'
  returning * into v_game;

  if not found then
    return null;
  end if;

  insert into public.game_players (game_id, seat, kind, display_name)
  values (p_game_id, 1, 'bot', p_bot_name);

  return v_game;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.broadcast_game_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform realtime.send(
    jsonb_build_object(
      'version', new.version,
      'state', case
        when public.game_state_is_public(new.game_type) or new.state_public then new.state
      end,
      'status', new.status,
      'result', new.result,
      'winner_seat', new.winner_seat,
      'round', new.round,
      'mode', new.mode,
      'clock', public.game_clock(new)
    ),
    'game',
    'game:' || new.id::text,
    true
  );
  return null;
end;
$function$
;


