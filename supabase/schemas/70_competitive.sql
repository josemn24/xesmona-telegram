-- Competitive mode: chess clocks, the "Ready" lobby and losses on time (ADR 0019).
-- Only the database measures time: every clock calculation that decides a game uses `now()` in
-- the transaction that changes it, and no function takes a time from its caller. The server
-- decides the rules (which seat is awaited after a move, how long its replay lasts, the state
-- after a timeout) and passes them in: a duration, never a time (ADR 0024).
--
-- Errors of these paths carry their own SQLSTATE, class `XC`, which the server maps by code,
-- never by message text. Not the `P0` class: PostgREST answers P0 codes other than P0001 with
-- HTTP 500.
--   XC001  not_started   a move during the 3 s countdown before the first clock starts, or
--                        during the replay of the last move (ADR 0024)
--   XC002  not_in_lobby  "Ready" outside a ready lobby, or after its deadline; a setup move after
--                        a setup lobby's deadline
--   XC003  no_rematch    a rematch save of a competitive game: each one is its own agreement
--   XC004  bad_call      a call the server should never make (missing mover, bad status)
--   XC005  time_up       a move after the mover's time ran out in a game where a timeout is a
--                        rule of the game (`timeout_bonus_ms`, ADR 0024): nothing is saved, and
--                        the server applies the timeout (`timeout_competitive_game`)
--
-- Lock order: the clock heartbeat before any game. Every function that may compensate an outage
-- (`compensate_clock_gap`, which locks the heartbeat and then every open competitive game) calls
-- it before locking its own game, so a compensation can't deadlock with a move.

-- When `clock_tick()` last ran: one row. A long gap means the server was away, and that time
-- isn't the players' (ADR 0019, section 5).
create table public.clock_heartbeat (
  id boolean primary key default true check (id),
  last_tick_at timestamptz not null
);

alter table public.clock_heartbeat enable row level security;
-- No policies: only the service role (server) can access this table.

-- The running seat's time left at `p_at`, in ms; null when no clock runs. Above its stored value
-- during the start countdown (`clock_since` ahead of `p_at`).
create function public.clock_left_ms(p_game public.games, p_at timestamptz)
returns bigint
language sql
stable
set search_path = ''
as $$
  select case p_game.clock_seat
      when 0 then p_game.clock_ms_0
      when 1 then p_game.clock_ms_1
    end
    - floor(extract(epoch from (p_at - p_game.clock_since)) * 1000)::bigint;
$$;

-- The game's clock as the Mini App reads it (`ClockSnapshot` in packages/games/src/api.ts);
-- null for casual games. Times in epoch milliseconds. An invitation shows both clocks at the
-- base. Used by the Realtime broadcast (30_realtime.sql). The server builds the same shape from
-- the columns (`toClock` in apps/bot-games/src/games/store.ts), and clock.db.test.ts checks
-- that both agree: change them together.
create function public.game_clock(p_game public.games)
returns jsonb
language sql
stable
set search_path = ''
as $$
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
$$;

-- Ends a game on time: the seat whose clock runs loses, its clock at zero. The caller holds the
-- game's lock and has checked that its time is up. Null if no clock runs.
create function public.flag_locked_game(p_game_id uuid)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- When the last tick is more than 5 s old, the server was away (a deploy, a crash, the database
-- down) and nobody could move: every running clock and lobby deadline moves forward by the gap,
-- minus the normal tick period, and those games bump `version` so open Mini Apps see the new
-- times. Called first by every function that runs a clock, so the first move after an outage
-- isn't charged for it. Returns how many games moved.
create function public.compensate_clock_gap()
returns integer
language plpgsql
set search_path = ''
as $$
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
$$;

-- The creator of a waiting invitation in a group switches it between casual (null) and
-- competitive (`{ "base_ms", "increment_ms" }`), before anyone joins (ADR 0019, section 2). Bumps
-- `version`, so a Join tapped on the old message is refused as stale. Null when stale, not
-- waiting, not posted in a group or not the creator.
create function public.set_time_control(
  p_game_id uuid,
  p_expected_version integer,
  p_user_id bigint,
  p_time_control jsonb default null
)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- `p_seat` taps "Ready" in a ready lobby. When both seats are ready the game starts: the clock
-- of `p_running_seat` (the seat to move, `runningSeatAfter`) runs from 3 s ahead, the countdown
-- both screens show (ADR 0019, section 4). A seat already ready gets the game unchanged.
create function public.ready_game(
  p_game_id uuid,
  p_seat smallint,
  p_running_seat smallint default null
)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- `save_game` for a competitive game: the same arguments, and the clock (ADR 0019, sections 5
-- and 7). Null when stale, like `save_game`.
-- - In a setup lobby (`lobby_deadline` set while `playing`, Sink the Fleet's setup) no clock runs:
--   the move is saved and its seat is ready. The lobby ends once both seats are ready and the game
--   waits on one seat (`p_running_seat`); that seat's clock runs from 3 s ahead. Past the
--   deadline the move raises `not_in_lobby`, not stale: a setup move may be simultaneous, and a
--   stale one is retried (ADR 0014). `clock_tick()` cancels the game within a second.
-- - In play, the mover is charged the time since `clock_since` and gets the increment. A mover
--   whose time is up loses on time instead: the move isn't saved, and the finished game is
--   returned (`end_reason = 'flag'`). Where a timeout is a rule of the game (`timeout_bonus_ms`)
--   it raises `time_up` instead, and the server applies the timeout (ADR 0024).
-- - The next clock starts `p_clock_delay_ms` after the save, once the move's replay is over
--   (ADR 0024); a move sent before then is refused as `not_started`.
create function public.save_competitive_game(
  p_game_id uuid,
  p_expected_version integer,
  p_state jsonb,
  p_status text,
  p_round integer,
  p_moves jsonb,
  p_result text,
  p_winner_seat smallint,
  p_mover smallint,
  p_running_seat smallint,
  p_state_public boolean,
  p_clock_delay_ms integer default 0
)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- Ends a game on time if its running clock is at zero by the server's clock; null otherwise.
-- Any open Mini App may ask when it shows a clock at zero (ADR 0019, section 5). `skip locked`:
-- a game being saved is left to that save, which flags a late move itself.
create function public.flag_game(p_game_id uuid)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- Run by the server every second, in case nobody has the game open: compensates an outage,
-- records the tick, ends on time every game whose clock reached zero and cancels every lobby past
-- its deadline (an expired game with `end_reason = 'cancelled'`: no winner). Games being saved are
-- skipped and looked at again on the next tick. Each change bumps `version`, so the Realtime and
-- render triggers tell the players and the chat. Games where a timeout is a rule of the game
-- (`timeout_bonus_ms`) aren't flagged: they come back in `timeouts_due`, and the server applies
-- their timeout with `timeout_competitive_game` (ADR 0024).
create function public.clock_tick(
  out flagged integer,
  out cancelled integer,
  out shifted integer,
  out timeouts_due uuid[]
)
language plpgsql
set search_path = ''
as $$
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
$$;

-- `p_seat` ran out of time in a game where that is a rule of the game (ADR 0024): the server
-- passes the engine's state after the timeout (`GameEngine.timeout`), whether it finishes the
-- game, the seat to move next and how long its clock waits for the timeout's replay. Only when
-- the game is at `p_expected_version`, in play, its time control has `timeout_bonus_ms`, and
-- `p_seat`'s clock runs and is at zero by this transaction's `now()`; null otherwise, changing
-- nothing (the time isn't up, or another call got there first).
-- Both clocks gain the bonus: `p_seat` restarts from it and the other seat's time left grows by
-- it. A timeout that finishes the game leaves `p_seat` at zero and ends it with
-- `end_reason = 'flag'`. The timeout is recorded in `game_moves` as the server-only move
-- `{ "timeout": true }`, so the history keeps one row per version.
create function public.timeout_competitive_game(
  p_game_id uuid,
  p_expected_version integer,
  p_seat smallint,
  p_state jsonb,
  p_status text,
  p_result text default null,
  p_winner_seat smallint default null,
  p_running_seat smallint default null,
  p_clock_delay_ms integer default 0,
  p_state_public boolean default false
)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- Only the server (service role) may call these. `db diff` ignores privileges, so these are also
-- applied by the hand-written *_competitive_mode_privileges.sql migration: keep them in sync.
revoke execute on function public.clock_left_ms from public, anon, authenticated;
revoke execute on function public.game_clock from public, anon, authenticated;
revoke execute on function public.flag_locked_game from public, anon, authenticated;
revoke execute on function public.compensate_clock_gap from public, anon, authenticated;
revoke execute on function public.set_time_control from public, anon, authenticated;
revoke execute on function public.ready_game from public, anon, authenticated;
revoke execute on function public.save_competitive_game from public, anon, authenticated;
revoke execute on function public.flag_game from public, anon, authenticated;
revoke execute on function public.clock_tick from public, anon, authenticated;
revoke execute on function public.timeout_competitive_game from public, anon, authenticated;
