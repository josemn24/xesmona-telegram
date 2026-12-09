drop trigger if exists "games_queue_render_on_status_change" on "public"."games";

alter table "public"."games" drop constraint "games_status_check";

drop function if exists "public"."join_game"(p_game_id uuid, p_expected_version integer, p_telegram_user_id bigint, p_display_name text, p_state jsonb);

drop function if exists "public"."save_game"(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb, p_result text, p_winner_seat smallint);


  create table "public"."clock_heartbeat" (
    "id" boolean not null default true,
    "last_tick_at" timestamp with time zone not null
      );


alter table "public"."clock_heartbeat" enable row level security;

alter table "public"."game_notices" add column "is_lobby" boolean not null default false;

alter table "public"."games" add column "clock_ms_0" integer;

alter table "public"."games" add column "clock_ms_1" integer;

alter table "public"."games" add column "clock_seat" smallint;

alter table "public"."games" add column "clock_since" timestamp with time zone;

alter table "public"."games" add column "end_reason" text;

alter table "public"."games" add column "lobby_deadline" timestamp with time zone;

alter table "public"."games" add column "lobby_ready" smallint[];

alter table "public"."games" add column "time_control" jsonb;

CREATE UNIQUE INDEX clock_heartbeat_pkey ON public.clock_heartbeat USING btree (id);

CREATE INDEX games_lobby_deadline_idx ON public.games USING btree (lobby_deadline) WHERE (lobby_deadline IS NOT NULL);

CREATE INDEX games_running_clock_idx ON public.games USING btree (clock_since) WHERE (clock_seat IS NOT NULL);

alter table "public"."clock_heartbeat" add constraint "clock_heartbeat_pkey" PRIMARY KEY using index "clock_heartbeat_pkey";

alter table "public"."clock_heartbeat" add constraint "clock_heartbeat_id_check" CHECK (id) not valid;

alter table "public"."clock_heartbeat" validate constraint "clock_heartbeat_id_check";

alter table "public"."games" add constraint "games_cancelled_is_expired" CHECK (((end_reason IS DISTINCT FROM 'cancelled'::text) OR (status = 'expired'::text))) not valid;

alter table "public"."games" validate constraint "games_cancelled_is_expired";

alter table "public"."games" add constraint "games_clock_ms_0_check" CHECK ((clock_ms_0 >= 0)) not valid;

alter table "public"."games" validate constraint "games_clock_ms_0_check";

alter table "public"."games" add constraint "games_clock_ms_1_check" CHECK ((clock_ms_1 >= 0)) not valid;

alter table "public"."games" validate constraint "games_clock_ms_1_check";

alter table "public"."games" add constraint "games_clock_ms_pair" CHECK (((clock_ms_0 IS NULL) = (clock_ms_1 IS NULL))) not valid;

alter table "public"."games" validate constraint "games_clock_ms_pair";

alter table "public"."games" add constraint "games_clock_only_competitive" CHECK (((time_control IS NOT NULL) OR ((clock_ms_0 IS NULL) AND (clock_ms_1 IS NULL) AND (clock_seat IS NULL) AND (clock_since IS NULL) AND (lobby_ready IS NULL) AND (lobby_deadline IS NULL) AND (end_reason IS NULL)))) not valid;

alter table "public"."games" validate constraint "games_clock_only_competitive";

alter table "public"."games" add constraint "games_clock_seat_check" CHECK ((clock_seat = ANY (ARRAY[0, 1]))) not valid;

alter table "public"."games" validate constraint "games_clock_seat_check";

alter table "public"."games" add constraint "games_clock_seat_since_pair" CHECK (((clock_seat IS NULL) = (clock_since IS NULL))) not valid;

alter table "public"."games" validate constraint "games_clock_seat_since_pair";

alter table "public"."games" add constraint "games_end_reason_check" CHECK ((end_reason = ANY (ARRAY['outcome'::text, 'flag'::text, 'cancelled'::text, 'expired'::text]))) not valid;

alter table "public"."games" validate constraint "games_end_reason_check";

alter table "public"."games" add constraint "games_end_reason_only_over" CHECK (((end_reason IS NULL) OR (status = ANY (ARRAY['finished'::text, 'expired'::text])))) not valid;

alter table "public"."games" validate constraint "games_end_reason_only_over";

alter table "public"."games" add constraint "games_flag_is_win" CHECK (((end_reason IS DISTINCT FROM 'flag'::text) OR (result = 'win'::text))) not valid;

alter table "public"."games" validate constraint "games_flag_is_win";

alter table "public"."games" add constraint "games_lobby_only_competitive" CHECK (((status <> 'lobby'::text) OR (time_control IS NOT NULL))) not valid;

alter table "public"."games" validate constraint "games_lobby_only_competitive";

alter table "public"."games" add constraint "games_lobby_ready_check" CHECK ((lobby_ready <@ '{0,1}'::smallint[])) not valid;

alter table "public"."games" validate constraint "games_lobby_ready_check";

alter table "public"."games" add constraint "games_time_control_not_inline" CHECK (((time_control IS NULL) OR (inline_message_id IS NULL))) not valid;

alter table "public"."games" validate constraint "games_time_control_not_inline";

alter table "public"."games" add constraint "games_time_control_not_vs_bot" CHECK (((time_control IS NULL) OR (mode IS DISTINCT FROM 'vs_bot'::text))) not valid;

alter table "public"."games" validate constraint "games_time_control_not_vs_bot";

alter table "public"."games" add constraint "games_time_control_shape" CHECK (((time_control IS NULL) OR
CASE
    WHEN ((jsonb_typeof((time_control -> 'base_ms'::text)) = 'number'::text) AND (jsonb_typeof((time_control -> 'increment_ms'::text)) = 'number'::text)) THEN (((((time_control ->> 'base_ms'::text))::numeric >= (1)::numeric) AND (((time_control ->> 'base_ms'::text))::numeric <= (86400000)::numeric)) AND ((((time_control ->> 'base_ms'::text))::numeric % (1)::numeric) = (0)::numeric) AND ((((time_control ->> 'increment_ms'::text))::numeric >= (0)::numeric) AND (((time_control ->> 'increment_ms'::text))::numeric <= (3600000)::numeric)) AND ((((time_control ->> 'increment_ms'::text))::numeric % (1)::numeric) = (0)::numeric))
    ELSE false
END)) not valid;

alter table "public"."games" validate constraint "games_time_control_shape";

alter table "public"."games" add constraint "games_status_check" CHECK ((status = ANY (ARRAY['waiting'::text, 'lobby'::text, 'playing'::text, 'finished'::text, 'expired'::text]))) not valid;

alter table "public"."games" validate constraint "games_status_check";

set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.clock_left_ms(p_game public.games, p_at timestamp with time zone)
 RETURNS bigint
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case p_game.clock_seat
      when 0 then p_game.clock_ms_0
      when 1 then p_game.clock_ms_1
    end
    - floor(extract(epoch from (p_at - p_game.clock_since)) * 1000)::bigint;
$function$
;

CREATE OR REPLACE FUNCTION public.clock_tick(OUT flagged integer, OUT cancelled integer, OUT shifted integer)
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
    clock_seat = null, clock_since = null, version = g.version + 1, updated_at = now()
  from due
  where g.id = due.id;
  get diagnostics cancelled = row_count;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.compensate_clock_gap()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  -- The server's tick period (clock timer in apps/bot-games): change both together.
  v_tick constant interval := interval '1 second';
  -- A gap longer than this is an outage, not a slow tick.
  v_max_gap constant interval := interval '5 seconds';
  v_last timestamptz;
  v_count integer;
begin
  -- Without a lock first: the usual answer is "no gap", and it must stay cheap.
  select last_tick_at into v_last from public.clock_heartbeat;
  if v_last is null or now() - v_last <= v_max_gap then
    return 0;
  end if;

  -- Again under the lock: another transaction may have compensated meanwhile.
  select last_tick_at into v_last from public.clock_heartbeat for update;
  if now() - v_last <= v_max_gap then
    return 0;
  end if;

  update public.games
  set clock_since = clock_since + (now() - v_last - v_tick),
    lobby_deadline = lobby_deadline + (now() - v_last - v_tick),
    version = version + 1, updated_at = now()
  where clock_seat is not null or lobby_deadline is not null;
  get diagnostics v_count = row_count;

  -- `where id`: Supabase refuses an UPDATE without a WHERE clause (pg_safeupdate).
  update public.clock_heartbeat set last_tick_at = now() where id;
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
  if not found or public.clock_left_ms(v_game, now()) > 0 then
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
    clock_seat = null, clock_since = null, end_reason = 'flag',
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
    ),
    'ms', jsonb_build_array(
      coalesce(p_game.clock_ms_0, (p_game.time_control ->> 'base_ms')::integer),
      coalesce(p_game.clock_ms_1, (p_game.time_control ->> 'base_ms')::integer)
    ),
    'runningSeat', p_game.clock_seat,
    'since', floor(extract(epoch from p_game.clock_since) * 1000)::bigint,
    'lobby', case when p_game.lobby_deadline is not null then jsonb_build_object(
      'ready', to_jsonb(coalesce(p_game.lobby_ready, '{}'::smallint[])),
      'deadline', floor(extract(epoch from p_game.lobby_deadline) * 1000)::bigint
    ) end,
    'endReason', p_game.end_reason
  ) end;
$function$
;

CREATE OR REPLACE FUNCTION public.join_game(p_game_id uuid, p_expected_version integer, p_telegram_user_id bigint, p_display_name text, p_state jsonb, p_status text DEFAULT 'playing'::text)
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
    version = version + 1, updated_at = now()
  where id = p_game_id
  returning * into v_game;
  return v_game;
end;
$function$
;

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
      return null;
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

CREATE OR REPLACE FUNCTION public.save_game(p_game_id uuid, p_expected_version integer, p_state jsonb, p_status text, p_round integer, p_moves jsonb DEFAULT '[]'::jsonb, p_result text DEFAULT NULL::text, p_winner_seat smallint DEFAULT NULL::smallint, p_mover smallint DEFAULT NULL::smallint, p_running_seat smallint DEFAULT NULL::smallint)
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
      p_winner_seat, p_mover, p_running_seat
    );
  end if;

  update public.games
  set state = p_state, status = p_status, result = p_result, winner_seat = p_winner_seat,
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

CREATE OR REPLACE FUNCTION public.set_time_control(p_game_id uuid, p_expected_version integer, p_user_id bigint, p_time_control jsonb DEFAULT NULL::jsonb)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_game public.games;
begin
  update public.games
  set time_control = nullif(p_time_control, 'null'::jsonb),
    version = version + 1, updated_at = now()
  where id = p_game_id and version = p_expected_version and status = 'waiting'
    and created_by = p_user_id and chat_id < 0 and message_id is not null
  returning * into v_game;

  if not found then
    return null;
  end if;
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
      'state', case when public.game_state_is_public(new.game_type) then new.state end,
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
      clock_seat = null, clock_since = null, lobby_deadline = null
    where (status = 'waiting' and updated_at < now() - p_waiting)
      or (status = 'playing' and updated_at < now() - p_idle)
    returning id
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.schedule_notice_on_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_delay_seconds constant integer := 60;
begin
  if new.time_control is not null then
    if new.lobby_deadline is not null then
      insert into public.game_notices (game_id, version, changed_at, is_start, is_lobby, not_before)
      values (new.id, new.version, now(), old.status = 'waiting', true, now())
      on conflict (game_id) do update
      set version = excluded.version,
        changed_at = excluded.changed_at,
        is_start = excluded.is_start,
        is_lobby = true,
        attempts = 0,
        not_before = now();
    else
      update public.game_notices
      set version = new.version, changed_at = now(), is_start = false, is_lobby = false,
        attempts = 0, not_before = now()
      where game_id = new.id;
    end if;
  elsif new.status = 'playing' then
    insert into public.game_notices (game_id, version, changed_at, is_start, not_before)
    values (
      new.id, new.version, now(), old.status = 'waiting',
      now() + make_interval(secs => v_delay_seconds)
    )
    on conflict (game_id) do update
    set version = excluded.version,
      changed_at = excluded.changed_at,
      is_start = excluded.is_start,
      attempts = 0,
      not_before = case
        when public.game_notices.live_message_id is not null then now()
        else excluded.not_before
      end;
  else
    update public.game_notices
    set version = new.version, changed_at = now(), is_start = false, attempts = 0,
      not_before = now()
    where game_id = new.id;
  end if;
  return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.start_vs_bot(p_game_id uuid, p_expected_version integer, p_bot_level text, p_bot_name text, p_state jsonb)
 RETURNS public.games
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_game public.games;
begin
  update public.games
  set mode = 'vs_bot', bot_level = p_bot_level, status = 'playing', state = p_state,
    time_control = null, version = version + 1, updated_at = now()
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

grant delete on table "public"."clock_heartbeat" to "anon";

grant insert on table "public"."clock_heartbeat" to "anon";

grant references on table "public"."clock_heartbeat" to "anon";

grant select on table "public"."clock_heartbeat" to "anon";

grant trigger on table "public"."clock_heartbeat" to "anon";

grant truncate on table "public"."clock_heartbeat" to "anon";

grant update on table "public"."clock_heartbeat" to "anon";

grant delete on table "public"."clock_heartbeat" to "authenticated";

grant insert on table "public"."clock_heartbeat" to "authenticated";

grant references on table "public"."clock_heartbeat" to "authenticated";

grant select on table "public"."clock_heartbeat" to "authenticated";

grant trigger on table "public"."clock_heartbeat" to "authenticated";

grant truncate on table "public"."clock_heartbeat" to "authenticated";

grant update on table "public"."clock_heartbeat" to "authenticated";

grant delete on table "public"."clock_heartbeat" to "service_role";

grant insert on table "public"."clock_heartbeat" to "service_role";

grant references on table "public"."clock_heartbeat" to "service_role";

grant select on table "public"."clock_heartbeat" to "service_role";

grant trigger on table "public"."clock_heartbeat" to "service_role";

grant truncate on table "public"."clock_heartbeat" to "service_role";

grant update on table "public"."clock_heartbeat" to "service_role";

CREATE TRIGGER games_queue_render_on_status_change AFTER UPDATE ON public.games FOR EACH ROW WHEN ((((new.status IS DISTINCT FROM old.status) OR ((old.lobby_deadline IS NOT NULL) AND (new.lobby_deadline IS NULL))) AND ((new.message_id IS NOT NULL) OR (new.inline_message_id IS NOT NULL)))) EXECUTE FUNCTION public.queue_render_on_status_change();


