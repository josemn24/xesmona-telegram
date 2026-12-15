alter table "public"."games" drop constraint "games_clock_only_competitive";

alter table "public"."games" drop constraint "games_time_control_shape";

drop function if exists "public"."clock_tick"(OUT flagged integer, OUT cancelled integer, OUT shifted integer);

drop function if exists "public"."save_competitive_game"(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb, p_result text, p_winner_seat smallint, p_mover smallint, p_running_seat smallint, p_state_public boolean);

drop function if exists "public"."save_game"(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb, p_result text, p_winner_seat smallint, p_mover smallint, p_running_seat smallint, p_state_public boolean);

alter table "public"."games" add column "clock_pause" text;

alter table "public"."games" add constraint "games_clock_pause_check" CHECK ((clock_pause = ANY (ARRAY['start'::text, 'replay'::text]))) not valid;

alter table "public"."games" validate constraint "games_clock_pause_check";

alter table "public"."games" add constraint "games_clock_pause_needs_since" CHECK (((clock_pause IS NULL) OR (clock_since IS NOT NULL))) not valid;

alter table "public"."games" validate constraint "games_clock_pause_needs_since";

alter table "public"."games" add constraint "games_clock_only_competitive" CHECK (((time_control IS NOT NULL) OR ((clock_ms_0 IS NULL) AND (clock_ms_1 IS NULL) AND (clock_seat IS NULL) AND (clock_since IS NULL) AND (clock_pause IS NULL) AND (lobby_ready IS NULL) AND (lobby_deadline IS NULL) AND (end_reason IS NULL)))) not valid;

alter table "public"."games" validate constraint "games_clock_only_competitive";

alter table "public"."games" add constraint "games_time_control_shape" CHECK (((time_control IS NULL) OR
CASE
    WHEN ((jsonb_typeof((time_control -> 'base_ms'::text)) = 'number'::text) AND (jsonb_typeof((time_control -> 'increment_ms'::text)) = 'number'::text)) THEN ((((time_control ->> 'base_ms'::text))::numeric >= (1)::numeric) AND (((time_control ->> 'base_ms'::text))::numeric <= (86400000)::numeric) AND ((((time_control ->> 'base_ms'::text))::numeric % (1)::numeric) = (0)::numeric) AND (((time_control ->> 'increment_ms'::text))::numeric >= (0)::numeric) AND (((time_control ->> 'increment_ms'::text))::numeric <= (3600000)::numeric) AND ((((time_control ->> 'increment_ms'::text))::numeric % (1)::numeric) = (0)::numeric) AND
    CASE
        WHEN ((time_control -> 'timeout_bonus_ms'::text) IS NULL) THEN true
        WHEN (jsonb_typeof((time_control -> 'timeout_bonus_ms'::text)) = 'number'::text) THEN ((((time_control ->> 'timeout_bonus_ms'::text))::numeric >= (0)::numeric) AND (((time_control ->> 'timeout_bonus_ms'::text))::numeric <= (600000)::numeric) AND ((((time_control ->> 'timeout_bonus_ms'::text))::numeric % (1)::numeric) = (0)::numeric))
        ELSE false
    END)
    ELSE false
END)) not valid;

alter table "public"."games" validate constraint "games_time_control_shape";

set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.clock_tick(OUT flagged integer, OUT cancelled integer, OUT shifted integer, OUT timeouts_due uuid[])
 RETURNS record
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
begin
  shifted := public.compensate_clock_gap();

  insert into public.clock_heartbeat (id, last_tick_at)
  values (true, now())
  on conflict (id) do update set last_tick_at = excluded.last_tick_at;

  flagged := 0;
  for v_id in
    select g.id
    from public.games as g
    where g.clock_seat is not null and g.status = 'playing'
      and not g.time_control ? 'timeout_bonus_ms'
      and public.clock_left_ms(g, now()) <= 0
    for update skip locked
  loop
    perform public.flag_locked_game(v_id);
    flagged := flagged + 1;
  end loop;

  with due as (
    select id
    from public.games
    where lobby_deadline <= now()
    for update skip locked
  )
  update public.games as g
  set status = 'expired', end_reason = 'cancelled', lobby_deadline = null,
    clock_seat = null, clock_since = null, clock_pause = null,
    version = g.version + 1, updated_at = now()
  from due
  where g.id = due.id;
  get diagnostics cancelled = row_count;

  -- No lock: the server applies each one under the game's version.
  select coalesce(array_agg(g.id order by g.id), '{}'::uuid[]) into timeouts_due
  from public.games as g
  where g.clock_seat is not null and g.status = 'playing'
    and g.time_control ? 'timeout_bonus_ms'
    and public.clock_left_ms(g, now()) <= 0;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_competitive_game(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb, p_result text, p_winner_seat smallint, p_mover smallint, p_running_seat smallint, p_state_public boolean, p_clock_delay_ms integer DEFAULT 0)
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
    or p_status not in ('playing', 'finished')
    -- The longest replay: the 10 s step cap, a goal's celebration and the walk back.
    or p_clock_delay_ms is null or p_clock_delay_ms < 0 or p_clock_delay_ms > 15000 then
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
      clock_pause = case when v_lobby_over then 'start' end,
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
      -- The flag wins over a move that arrives late, whatever the move was. Where a timeout is
      -- a rule of the game, the server applies it instead.
      if v_left <= 0 and v_game.time_control ? 'timeout_bonus_ms' then
        raise exception 'game %: the mover ran out of time', p_game_id using errcode = 'XC005';
      end if;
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
      clock_since = case when not v_finished and p_running_seat is not null
        then now() + p_clock_delay_ms * interval '1 millisecond' end,
      clock_pause = case when not v_finished and p_running_seat is not null
        and p_clock_delay_ms > 0 then 'replay' end,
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

CREATE OR REPLACE FUNCTION public.save_game(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb DEFAULT '[]'::jsonb, p_result text DEFAULT NULL::text, p_winner_seat smallint DEFAULT NULL::smallint, p_mover smallint DEFAULT NULL::smallint, p_running_seat smallint DEFAULT NULL::smallint, p_state_public boolean DEFAULT false, p_clock_delay_ms integer DEFAULT 0)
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
      p_winner_seat, p_mover, p_running_seat, p_state_public, p_clock_delay_ms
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

CREATE OR REPLACE FUNCTION public.timeout_competitive_game(p_game_id uuid, p_expected_version integer, p_seat smallint, p_state jsonb, p_status text, p_result text DEFAULT NULL::text, p_winner_seat smallint DEFAULT NULL::smallint, p_running_seat smallint DEFAULT NULL::smallint, p_clock_delay_ms integer DEFAULT 0, p_state_public boolean DEFAULT false)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_game public.games;
  v_finished boolean := p_status = 'finished';
  v_bonus integer;
begin
  if p_seat is null or p_seat not in (0, 1) or p_status not in ('playing', 'finished')
    or (not v_finished and (p_running_seat is null or p_running_seat not in (0, 1)))
    or p_clock_delay_ms is null or p_clock_delay_ms < 0 or p_clock_delay_ms > 15000 then
    raise exception 'bad timeout of game %', p_game_id using errcode = 'XC004';
  end if;

  perform public.compensate_clock_gap();

  select * into v_game
  from public.games
  where id = p_game_id and version = p_expected_version
  for update;
  if not found or v_game.status <> 'playing' or v_game.lobby_deadline is not null
    or not v_game.time_control ? 'timeout_bonus_ms'
    or v_game.clock_seat is distinct from p_seat
    or public.clock_left_ms(v_game, now()) > 0 then
    return null;
  end if;
  v_bonus := (v_game.time_control ->> 'timeout_bonus_ms')::integer;

  update public.games
  set state = p_state, state_public = coalesce(p_state_public, false), status = p_status,
    result = p_result, winner_seat = p_winner_seat,
    version = version + 1, updated_at = now(),
    clock_ms_0 = case
      when p_seat = 0 then case when v_finished then 0 else v_bonus end
      when v_finished then clock_ms_0
      else clock_ms_0 + v_bonus
    end,
    clock_ms_1 = case
      when p_seat = 1 then case when v_finished then 0 else v_bonus end
      when v_finished then clock_ms_1
      else clock_ms_1 + v_bonus
    end,
    clock_seat = case when not v_finished then p_running_seat end,
    clock_since = case when not v_finished
      then now() + p_clock_delay_ms * interval '1 millisecond' end,
    clock_pause = case when not v_finished and p_clock_delay_ms > 0 then 'replay' end,
    end_reason = case when v_finished then 'flag' end
  where id = p_game_id
  returning * into v_game;

  insert into public.game_moves (game_id, version, round, seat, move)
  values (p_game_id, p_expected_version + 1, v_game.round, p_seat, '{"timeout": true}'::jsonb);

  return v_game;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.expire_games(p_waiting interval DEFAULT '24:00:00'::interval, p_idle interval DEFAULT '7 days'::interval)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_count integer;
begin
  with expired as (
    update public.games
    set status = 'expired', version = version + 1, updated_at = now(),
      end_reason = case when time_control is not null then 'expired' end,
      clock_seat = null, clock_since = null, clock_pause = null, lobby_deadline = null
    where (status = 'waiting' and updated_at < now() - p_waiting)
      or (status = 'playing' and updated_at < now() - p_idle)
    returning id
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.flag_game(p_game_id uuid)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_game public.games;
begin
  perform public.compensate_clock_gap();

  select * into v_game
  from public.games
  where id = p_game_id and status = 'playing' and clock_seat is not null
  for update skip locked;
  -- A game where a timeout is a rule of the game is the server's to end (ADR 0024).
  if not found or v_game.time_control ? 'timeout_bonus_ms'
    or public.clock_left_ms(v_game, now()) > 0 then
    return null;
  end if;
  return public.flag_locked_game(p_game_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.flag_locked_game(p_game_id uuid)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_game public.games;
begin
  update public.games
  set status = 'finished', result = 'win', winner_seat = 1 - clock_seat,
    clock_ms_0 = case when clock_seat = 0 then 0 else clock_ms_0 end,
    clock_ms_1 = case when clock_seat = 1 then 0 else clock_ms_1 end,
    clock_seat = null, clock_since = null, clock_pause = null, end_reason = 'flag',
    version = version + 1, updated_at = now()
  where id = p_game_id and status = 'playing' and clock_seat is not null
  returning * into v_game;

  if not found then
    return null;
  end if;
  return v_game;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.game_clock(p_game public.games)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case when p_game.time_control is not null then jsonb_build_object(
    'timeControl', jsonb_build_object(
      'baseMs', (p_game.time_control ->> 'base_ms')::integer,
      'incrementMs', (p_game.time_control ->> 'increment_ms')::integer
    ) || case when p_game.time_control ? 'timeout_bonus_ms' then jsonb_build_object(
      'timeoutBonusMs', (p_game.time_control ->> 'timeout_bonus_ms')::integer
    ) else '{}'::jsonb end,
    'ms', jsonb_build_array(
      coalesce(p_game.clock_ms_0, (p_game.time_control ->> 'base_ms')::integer),
      coalesce(p_game.clock_ms_1, (p_game.time_control ->> 'base_ms')::integer)
    ),
    'runningSeat', p_game.clock_seat,
    'since', floor(extract(epoch from p_game.clock_since) * 1000)::bigint,
    'pause', p_game.clock_pause,
    'lobby', case when p_game.lobby_deadline is not null then jsonb_build_object(
      'ready', to_jsonb(coalesce(p_game.lobby_ready, '{}'::smallint[])),
      'deadline', floor(extract(epoch from p_game.lobby_deadline) * 1000)::bigint
    ) end,
    'endReason', p_game.end_reason
  ) end;
$function$
;

CREATE OR REPLACE FUNCTION public.ready_game(p_game_id uuid, p_seat smallint, p_running_seat smallint DEFAULT NULL::smallint)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  -- The start countdown, also in save_competitive_game: change both together.
  v_countdown constant interval := interval '3 seconds';
  v_game public.games;
  v_ready smallint[];
  v_both boolean;
begin
  if p_seat is null or p_seat not in (0, 1) then
    raise exception 'ready_game: bad seat %', p_seat using errcode = 'XC004';
  end if;

  perform public.compensate_clock_gap();

  select * into v_game from public.games where id = p_game_id for update;
  if not found or v_game.status <> 'lobby' or now() >= v_game.lobby_deadline then
    raise exception 'game % is not in a ready lobby', p_game_id using errcode = 'XC002';
  end if;
  if p_seat = any(v_game.lobby_ready) then
    return v_game;
  end if;

  select array_agg(s order by s) into v_ready from unnest(v_game.lobby_ready || p_seat) as s;
  v_both := cardinality(v_ready) = 2;
  if v_both and p_running_seat is null then
    raise exception 'ready_game: no running seat for %', p_game_id using errcode = 'XC004';
  end if;

  update public.games
  set lobby_ready = v_ready,
    status = case when v_both then 'playing' else status end,
    lobby_deadline = case when v_both then null else lobby_deadline end,
    clock_seat = case when v_both then p_running_seat end,
    clock_since = case when v_both then now() + v_countdown end,
    clock_pause = case when v_both then 'start' end,
    version = version + 1, updated_at = now()
  where id = p_game_id
  returning * into v_game;
  return v_game;
end;
$function$
;


