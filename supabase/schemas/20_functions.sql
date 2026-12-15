-- Game state changes. Each function runs in one transaction. The engine (TypeScript) decides
-- what the new state is; these functions only guarantee that one change per version wins:
-- they return null when `p_expected_version` no longer matches (e.g. a simultaneous tap).

-- Creates a game and its players.
-- p_players: [{ "seat": 0, "kind": "human", "telegram_user_id": 1, "display_name": "Ada" }, …]
-- Returns null if an inline message already has a game (two first taps at once).
create function public.create_game(
  p_bot_id text,
  p_game_type text,
  p_created_by bigint,
  p_status text,
  p_state jsonb,
  p_players jsonb,
  p_mode text default null,
  p_bot_level text default null,
  p_inline_message_id text default null,
  p_chat_instance text default null,
  p_state_public boolean default false
)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- Links a /play game to the message that shows it (sent after the game is created).
create function public.attach_message(
  p_game_id uuid,
  p_chat_id bigint,
  p_message_id integer,
  p_message_thread_id integer default null
)
returns public.games
language plpgsql
set search_path = ''
as $$
declare
  v_game public.games;
begin
  update public.games
  set chat_id = p_chat_id,
    message_id = p_message_id,
    message_thread_id = p_message_thread_id,
    updated_at = now()
  where id = p_game_id and message_id is null and inline_message_id is null
  returning * into v_game;

  if not found then
    return null;
  end if;
  return v_game;
end;
$$;

-- Second player joins a waiting invitation. A casual game starts at once. A competitive one
-- (ADR 0019) goes to its lobby, with both clocks at the base and 2 minutes for both players to be
-- ready: `p_status` is 'lobby' when they must tap "Ready", or 'playing' for a game whose first
-- phase waits on both seats (Sink the Fleet's setup), which is then its lobby. The caller picks it
-- from the engine (`lobbyKind`); casual games ignore it.
create function public.join_game(
  p_game_id uuid,
  p_expected_version integer,
  p_telegram_user_id bigint,
  p_display_name text,
  p_state jsonb,
  p_status text default 'playing',
  p_state_public boolean default false
)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- The creator of a waiting invitation plays vs the bot instead. Always casual: a competitive
-- invitation loses its time control (ADR 0019, section 1).
create function public.start_vs_bot(
  p_game_id uuid,
  p_expected_version integer,
  p_bot_level text,
  p_bot_name text,
  p_state jsonb,
  p_state_public boolean default false
)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- Saves accepted moves (one, plus the bot's replies vs bot) or a rematch (no moves).
-- p_moves: [{ "seat": 0, "move": { "cell": 4 } }, …]; each move gets the next version.
-- Optional arguments have `default null` so they can be left out (generated types need it).
-- A competitive game (ADR 0019) also needs `p_mover`, the seat that moved, and
-- `p_running_seat`, the seat awaited after the move (`runningSeatAfter`); its save also runs the
-- clock (save_competitive_game, 70_competitive.sql), and `p_clock_delay_ms`, how long after the
-- save that clock waits for the replay of the move (`GameEngine.clockDelayMs`, ADR 0024). Casual
-- games ignore all three.
-- `p_state_public` is the engine's `isPublic(p_state)` (ADR 0023): every function that writes
-- `state` takes it, so `games.state_public` always describes the stored state.
create function public.save_game(
  p_game_id uuid,
  p_expected_version integer,
  p_state jsonb,
  p_status text,
  p_round integer,
  p_moves jsonb default '[]'::jsonb,
  p_result text default null,
  p_winner_seat smallint default null,
  p_mover smallint default null,
  p_running_seat smallint default null,
  p_state_public boolean default false,
  p_clock_delay_ms integer default 0
)
returns public.games
language plpgsql
set search_path = ''
as $$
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
$$;

-- Only the server (service role) may call these. `db diff` ignores privileges, so these are
-- also applied by the hand-written *_privileges_and_bootstrap_data.sql migration: keep them in sync.
revoke execute on function public.create_game from public, anon, authenticated;
revoke execute on function public.attach_message from public, anon, authenticated;
revoke execute on function public.join_game from public, anon, authenticated;
revoke execute on function public.start_vs_bot from public, anon, authenticated;
revoke execute on function public.save_game from public, anon, authenticated;
