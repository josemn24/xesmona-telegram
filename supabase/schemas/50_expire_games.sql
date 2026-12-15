-- Abandoned games expire with no winner (ADR 0010): invitations nobody accepted and games
-- nobody plays any more. Run periodically by the server's render worker.
--
-- Expiring bumps `version`, so the Realtime trigger tells open Mini Apps (30_realtime.sql)
-- and buttons still showing the old version are rejected as stale. Games with a chat message
-- get a queued render so the message says it expired: the status change queues it
-- (`queue_render_on_status_change`, 40_message_renders.sql).
-- A competitive game (ADR 0019) also records why it ended and stops its clock; in practice only
-- invitations get here, since a clock or a lobby deadline ends any started one first.
-- Returns how many games expired.
create function public.expire_games(
  p_waiting interval default interval '24 hours',
  p_idle interval default interval '7 days'
)
returns integer
language plpgsql
set search_path = ''
as $$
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
$$;

-- Only the server (service role) may call this. `db diff` ignores privileges, so this is also
-- applied by the hand-written *_privileges_and_bootstrap_data.sql migration: keep them in sync.
revoke execute on function public.expire_games from public, anon, authenticated;
