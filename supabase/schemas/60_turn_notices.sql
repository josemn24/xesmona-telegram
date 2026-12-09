-- Turn notices in groups (ADR 0018): when a Mini App game waits on a player who isn't watching,
-- the bot mentions them in the group 60 s after the change, with one live notice per game.
-- The database only records that an in-scope game changed and when to look at it again; the
-- worker in the server (apps/bot-games/src/notices) decides with the game's engine whether a
-- notice is due, sends it and deletes the previous one.

-- Players with the game open in the Mini App: a heartbeat every 20 s while it's visible. A player
-- is watching while `seen_at` is recent; the worker decides how recent.
create table public.game_presence (
  game_id uuid not null references public.games (id) on delete cascade,
  telegram_user_id bigint not null,
  seen_at timestamptz not null default now(),
  primary key (game_id, telegram_user_id)
);

alter table public.game_presence enable row level security;
-- No policies: only the service role (server) can access this table.

-- One row per in-scope game: the change the next notice is about, when to look at it, and the
-- notice currently shown in the chat.
create table public.game_notices (
  game_id uuid primary key references public.games (id) on delete cascade,
  -- The game's version at the last change; the worker acts only while it still matches.
  version integer not null,
  changed_at timestamptz not null,
  -- The change started the game (the second player joined): the notice says who joined.
  is_start boolean not null default false,
  -- The game is in a competitive lobby (ADR 0019): the notice asks the creator to get ready.
  is_lobby boolean not null default false,
  -- When the worker should look at the row; also its lease while claimed. Null: nothing pending.
  not_before timestamptz,
  -- Failed sends for this change; the worker gives up after a few.
  attempts integer not null default 0,
  -- The notice shown in the chat, if any, and the seats it mentions.
  live_message_id integer,
  live_seats smallint[],
  -- Last notice per seat, for the cooldown between notices to the same player.
  notified_at_0 timestamptz,
  notified_at_1 timestamptz,
  created_at timestamptz not null default now()
);

create index game_notices_not_before_idx
  on public.game_notices (not_before)
  where not_before is not null;

alter table public.game_notices enable row level security;
-- No policies: only the service role (server) can access this table.

-- Every version change of an in-scope game (two players, a chat message in a group) records the
-- change in the same transaction, so no code path can forget it: the start of the game (join),
-- moves and rematches (save_game) and expiry. While the game is playing, the worker looks again
-- after `p_delay_seconds`; right away if a notice is live, so it can be deleted as soon as the
-- player it mentions moves. When the game is over, right away, to delete the live notice and
-- drop the row. Inline games are inserted with their state and have no chat_id, so they never
-- get here.
-- A competitive game (ADR 0019) gets no turn notices: only a lobby notice, due right away while
-- it's in its lobby. Once its clock has started, an existing row is only made due now, so the
-- worker deletes the live notice and drops it; no new row is ever scheduled.
create function public.schedule_notice_on_change()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;

create trigger games_schedule_notice
  after update on public.games
  for each row
  when (
    new.version is distinct from old.version
    and new.mode = 'pvp'
    and new.chat_id < 0
    and new.message_id is not null
  )
  execute function public.schedule_notice_on_change();

-- The player has the game open (heartbeat or an accepted move).
create function public.touch_presence(p_game_id uuid, p_telegram_user_id bigint)
returns void
language sql
set search_path = ''
as $$
  insert into public.game_presence (game_id, telegram_user_id, seen_at)
  values (p_game_id, p_telegram_user_id, now())
  on conflict (game_id, telegram_user_id) do update set seen_at = now();
$$;

-- The player closed the game (best effort: the age of the last heartbeat decides anyway).
create function public.clear_presence(p_game_id uuid, p_telegram_user_id bigint)
returns void
language sql
set search_path = ''
as $$
  delete from public.game_presence
  where game_id = p_game_id and telegram_user_id = p_telegram_user_id;
$$;

-- Claims up to `p_limit` due notices for `p_lease_seconds`, like claim_renders: another worker
-- skips them until the lease ends, and a crashed worker's rows come back after it.
create function public.claim_notices(p_limit integer default 20, p_lease_seconds integer default 30)
returns setof public.game_notices
language sql
set search_path = ''
as $$
  with due as (
    select game_id
    from public.game_notices
    where not_before <= now()
    order by not_before
    limit p_limit
    for update skip locked
  )
  update public.game_notices as n
  set not_before = now() + make_interval(secs => p_lease_seconds)
  from due
  where n.game_id = due.game_id
  returning n.*;
$$;

-- A notice about `p_version` was sent to `p_seats`. The message is recorded even if the game
-- changed meanwhile (it's in the chat and must be deleted later); the pending look is cleared
-- only if nothing changed.
create function public.notice_sent(
  p_game_id uuid,
  p_version integer,
  p_seats smallint[],
  p_message_id integer
)
returns void
language sql
set search_path = ''
as $$
  update public.game_notices
  set live_message_id = p_message_id,
    live_seats = p_seats,
    notified_at_0 = case when 0 = any(p_seats) then now() else notified_at_0 end,
    notified_at_1 = case when 1 = any(p_seats) then now() else notified_at_1 end,
    attempts = 0,
    not_before = case when version = p_version then null else not_before end
  where game_id = p_game_id;
$$;

-- The live notice `p_message_id` was deleted (or can't be anymore).
create function public.notice_deleted(p_game_id uuid, p_message_id integer)
returns void
language sql
set search_path = ''
as $$
  update public.game_notices
  set live_message_id = null, live_seats = null
  where game_id = p_game_id and live_message_id = p_message_id;
$$;

-- Looks at the change `p_version` again in `p_seconds` (null: nothing pending). `p_failed`
-- counts a failed send. A newer change keeps its own schedule.
create function public.reschedule_notice(
  p_game_id uuid,
  p_version integer,
  p_seconds integer,
  p_failed boolean default false
)
returns void
language sql
set search_path = ''
as $$
  update public.game_notices
  set not_before = case
      when p_seconds is null then null
      else now() + make_interval(secs => greatest(p_seconds, 0))
    end,
    attempts = attempts + case when p_failed then 1 else 0 end
  where game_id = p_game_id and version = p_version;
$$;

-- Forgets the game's notices once nothing is left to do for the change `p_version`.
create function public.drop_notice(p_game_id uuid, p_version integer)
returns void
language sql
set search_path = ''
as $$
  delete from public.game_notices where game_id = p_game_id and version = p_version;
$$;

-- Only the server (service role) may call these. `db diff` ignores privileges, so these are
-- also applied by the hand-written *_turn_notices_privileges.sql migration: keep them in sync.
revoke execute on function public.schedule_notice_on_change from public, anon, authenticated;
revoke execute on function public.touch_presence from public, anon, authenticated;
revoke execute on function public.clear_presence from public, anon, authenticated;
revoke execute on function public.claim_notices from public, anon, authenticated;
revoke execute on function public.notice_sent from public, anon, authenticated;
revoke execute on function public.notice_deleted from public, anon, authenticated;
revoke execute on function public.reschedule_notice from public, anon, authenticated;
revoke execute on function public.drop_notice from public, anon, authenticated;
