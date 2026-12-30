-- Games played through the bots (Phase 1: Tic-tac-toe in the chat).
-- Decisions: docs/adr/0005-play-vs-bot.md, docs/adr/0006-in-chat-games-inline-keyboards.md.

-- Telegram users seen by the bots. Inline callbacks only carry the user who taps, so other
-- players' names are looked up here.
create table public.telegram_users (
  id bigint primary key,
  first_name text not null,
  username text,
  language_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.telegram_users enable row level security;

create table public.games (
  id uuid primary key default gen_random_uuid(),
  bot_id text not null references public.bots (id),
  game_type text not null check (game_type in (
    'tic-tac-toe', 'four-in-a-row', 'walls', 'wall-race', 'rock-paper-scissors',
    'dots-and-boxes', 'fleet', 'caps', 'cap-sumo', 'cap-golf', 'chess', 'five-in-a-row'
  )),
  -- Null while the invitation is waiting for a second player or the vs-bot choice.
  mode text check (mode in ('pvp', 'vs_bot')),
  bot_level text check (bot_level in ('easy', 'normal', 'hard')),
  -- 'expired': abandoned (waiting or idle too long), no winner (ADR 0010).
  -- 'lobby': a competitive game whose players must tap "Ready" before it starts (ADR 0019).
  status text not null default 'waiting'
    check (status in ('waiting', 'lobby', 'playing', 'finished', 'expired')),
  -- Engine state (pure JSON, owned by the game's engine).
  state jsonb not null,
  -- True when every seat may see `state` although the engine has `viewFor`: the engine's
  -- `isPublic(state)`, which the server stores with every state it writes (ADR 0023). The
  -- Realtime trigger then sends the state (30_realtime.sql). False for engines without
  -- `isPublic`; a forgotten value costs the players a fetch, never a leak.
  state_public boolean not null default false,
  -- Incremented on every accepted change; travels in callback_data (optimistic concurrency).
  version integer not null default 0 check (version >= 0),
  result text check (result in ('win', 'draw')),
  winner_seat smallint check (winner_seat in (0, 1)),
  round integer not null default 0 check (round >= 0),
  created_by bigint not null references public.telegram_users (id),
  -- Message that shows the game: a chat message or an inline message, never both.
  chat_id bigint,
  message_id integer,
  message_thread_id integer,
  inline_message_id text,
  -- Stable per chat, also present on inline callbacks (ADR 0006).
  chat_instance text,
  -- The version the chat message is known to show; null until the first confirmed edit.
  -- Behind `version` while a render waits in message_renders (ADR 0010).
  rendered_version integer,
  -- Competitive mode (ADR 0019). All null in casual games. The clocks are measured only here,
  -- with `now()` in the transaction that changes the game (70_competitive.sql).
  -- `{ "base_ms": 300000, "increment_ms": 3000 }`: a Fischer clock; null for casual games.
  -- `timeout_bonus_ms`, only for an engine with `timeout`: running out of time is a rule of the
  -- game, and both clocks gain it (ADR 0024).
  time_control jsonb,
  -- Each seat's time left at `clock_since`, in ms. Null until the second player joins.
  clock_ms_0 integer check (clock_ms_0 >= 0),
  clock_ms_1 integer check (clock_ms_1 >= 0),
  -- The seat whose clock runs and since when (up to 3 s ahead: the start countdown); both
  -- null while no clock runs (lobby, game over).
  clock_seat smallint check (clock_seat in (0, 1)),
  clock_since timestamptz,
  -- Why `clock_since` was last set ahead: the start countdown, or the replay of the last move
  -- (ADR 0024). Meaningful only while `clock_since` is ahead; null when it wasn't.
  clock_pause text check (clock_pause in ('start', 'replay')),
  -- Seats that are ready: they tapped "Ready", or made their first move in a setup lobby.
  lobby_ready smallint[] check (lobby_ready <@ '{0,1}'::smallint[]),
  -- When the lobby is cancelled if both seats aren't ready; null once the clock has started.
  lobby_deadline timestamptz,
  -- How a competitive game ended.
  end_reason text check (end_reason in ('outcome', 'flag', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint games_level_only_vs_bot check (
    (mode is not distinct from 'vs_bot') = (bot_level is not null)
  ),
  -- An invitation nobody accepted expires without a mode.
  constraint games_mode_once_started check (status in ('waiting', 'expired') or mode is not null),
  constraint games_winner_only_on_win check ((result = 'win') = (winner_seat is not null)),
  constraint games_chat_message_pair check ((chat_id is null) = (message_id is null)),
  constraint games_single_message_ref check (
    not (message_id is not null and inline_message_id is not null)
  ),
  -- Whole milliseconds, a base of up to a day and an increment of up to an hour. `case` guards
  -- the casts, so a malformed value fails the check instead of raising a cast error. Plain
  -- comparisons, not `between`: Postgres expands `between` with its own parentheses, which a
  -- migration then writes back differently, so every `db diff` would recreate the constraint.
  constraint games_time_control_shape check (
    time_control is null or case
      when jsonb_typeof(time_control -> 'base_ms') = 'number'
        and jsonb_typeof(time_control -> 'increment_ms') = 'number'
      then (time_control ->> 'base_ms')::numeric >= 1
        and (time_control ->> 'base_ms')::numeric <= 86400000
        and (time_control ->> 'base_ms')::numeric % 1 = 0
        and (time_control ->> 'increment_ms')::numeric >= 0
        and (time_control ->> 'increment_ms')::numeric <= 3600000
        and (time_control ->> 'increment_ms')::numeric % 1 = 0
        and case
          when time_control -> 'timeout_bonus_ms' is null then true
          when jsonb_typeof(time_control -> 'timeout_bonus_ms') = 'number'
          then (time_control ->> 'timeout_bonus_ms')::numeric >= 0
            and (time_control ->> 'timeout_bonus_ms')::numeric <= 600000
            and (time_control ->> 'timeout_bonus_ms')::numeric % 1 = 0
          else false
        end
      else false
    end
  ),
  -- Competitive games are two-player games posted by a command, never vs bot or inline.
  constraint games_time_control_not_vs_bot check (
    time_control is null or mode is distinct from 'vs_bot'
  ),
  constraint games_time_control_not_inline check (
    time_control is null or inline_message_id is null
  ),
  constraint games_clock_only_competitive check (
    time_control is not null or (
      clock_ms_0 is null and clock_ms_1 is null and clock_seat is null and clock_since is null
      and clock_pause is null and lobby_ready is null and lobby_deadline is null and end_reason is null
    )
  ),
  constraint games_clock_ms_pair check ((clock_ms_0 is null) = (clock_ms_1 is null)),
  constraint games_clock_seat_since_pair check ((clock_seat is null) = (clock_since is null)),
  constraint games_clock_pause_needs_since check (clock_pause is null or clock_since is not null),
  constraint games_lobby_only_competitive check (status <> 'lobby' or time_control is not null),
  constraint games_end_reason_only_over check (
    end_reason is null or status in ('finished', 'expired')
  ),
  constraint games_cancelled_is_expired check (
    end_reason is distinct from 'cancelled' or status = 'expired'
  ),
  -- A draw on time only where running out of time is a rule of the game (chess against a player
  -- who can't give mate, ADR 0026). `is not distinct from`, so a missing result fails the check.
  constraint games_flag_has_result check (
    end_reason is distinct from 'flag' or result is not distinct from 'win'
    or (result is not distinct from 'draw' and time_control -> 'timeout_bonus_ms' is not null)
  )
);

create unique index games_inline_message_idx
  on public.games (bot_id, inline_message_id)
  where inline_message_id is not null;

create unique index games_chat_message_idx
  on public.games (bot_id, chat_id, message_id)
  where message_id is not null;

create index games_created_by_idx on public.games (created_by);

-- What `clock_tick()` looks for every second (70_competitive.sql). Only open competitive games
-- have a running clock or a lobby deadline, so both stay tiny.
create index games_running_clock_idx
  on public.games (clock_since)
  where clock_seat is not null;

create index games_lobby_deadline_idx
  on public.games (lobby_deadline)
  where lobby_deadline is not null;

alter table public.games enable row level security;

create table public.game_players (
  game_id uuid not null references public.games (id) on delete cascade,
  seat smallint not null check (seat in (0, 1)),
  kind text not null check (kind in ('human', 'bot')),
  telegram_user_id bigint references public.telegram_users (id),
  display_name text not null,
  joined_at timestamptz not null default now(),
  primary key (game_id, seat),
  unique (game_id, telegram_user_id),
  constraint game_players_human_has_user check (
    (kind = 'human') = (telegram_user_id is not null)
  )
);

create index game_players_telegram_user_idx on public.game_players (telegram_user_id);

alter table public.game_players enable row level security;

-- Move history: one row per accepted move, keyed by the version it produced.
create table public.game_moves (
  game_id uuid not null references public.games (id) on delete cascade,
  version integer not null,
  round integer not null,
  seat smallint not null check (seat in (0, 1)),
  move jsonb not null,
  created_at timestamptz not null default now(),
  primary key (game_id, version)
);

alter table public.game_moves enable row level security;

-- No policies on any table: only the service role (server) can access them.
