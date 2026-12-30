-- Live game updates for the Mini Apps (Phase 2).
-- The Mini App never reads tables: it gets snapshots from the server API and then listens to
-- Supabase Realtime broadcasts on the private topic `game:<game uuid>`. The server signs a
-- Supabase JWT for the player (`role: authenticated`, `sub: <telegram user id>`).

-- True when the Telegram user plays in the game. Security definer because `authenticated`
-- has no access to `game_players` (RLS without policies); it only answers yes/no.
create function public.is_game_player(p_game_id uuid, p_user_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.game_players
    where game_id = p_game_id and telegram_user_id = p_user_id
  );
$$;

-- The game types whose whole state every player may see: their engines have no `viewFor`
-- (ADR 0016). These are always broadcast with `state`. A game with `viewFor` is broadcast with it
-- only while its row's `state_public` is true (`isPublic`, ADR 0023): Cap Football, whose
-- formation setup is hidden. Any other type, a new one
-- included, is broadcast without it, so forgetting a game here costs an extra fetch, never a leak.
-- apps/bot-games/src/realtime.db.test.ts checks this list against the engines.
create function public.game_state_is_public(p_game_type text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_game_type in (
    'tic-tac-toe', 'four-in-a-row', 'walls', 'wall-race', 'dots-and-boxes', 'cap-sumo', 'cap-golf',
    'chess', 'five-in-a-row'
  );
$$;

-- Broadcasts the game snapshot after every accepted change. Done in the database, inside the
-- same transaction as the save, so a broadcast is only sent for a committed change and the
-- server can't forget one. Players see the new version even if the move came from another
-- client (another player, the bot reply, the chat inline keyboard). Private: only players
-- may subscribe (policy below). `realtime.send` never raises (it logs a warning), so a
-- Realtime problem can't make a move fail. Security definer so it doesn't depend on the
-- caller being allowed to insert into `realtime.messages`. Only public games
-- (`game_state_is_public`) and public states (`state_public`, ADR 0023) are broadcast with
-- `state`. The rest, such as Sink the Fleet, whose
-- state holds both fleets, go without it: each player fetches their own view from the server
-- API instead, so nothing secret goes through Realtime (ADR 0016). The clock of a competitive
-- game (`game_clock`, 70_competitive.sql; null for casual games) isn't secret and always goes.
create function public.broadcast_game_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- Every state change bumps `version`; updates that don't (e.g. attach_message) aren't news
-- for the players. Rock, paper, scissors is never broadcast: its state holds the first
-- player's hand, hidden from the other player until both have chosen (ADR 0014), and any
-- player with a Mini App session could subscribe to the game's topic. It's played only in the
-- chat, so nothing listens for it anyway.
create trigger games_broadcast_change
  after update on public.games
  for each row
  when (
    new.version is distinct from old.version
    and new.game_type <> 'rock-paper-scissors'
  )
  execute function public.broadcast_game_change();

-- Only the game's players may receive its broadcasts. No insert policy: clients never
-- broadcast, only the server does (through the trigger above).
-- `case` guards the casts so a malformed topic or a non-numeric `sub` gives false instead of
-- an error (`and` doesn't guarantee evaluation order). Lengths instead of `$` anchors:
-- `db diff` mangles a `$'` sequence in the generated migration.
create policy "game players receive game broadcasts"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and case
      when length(realtime.topic()) = 41
        and realtime.topic() ~ '^game:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
        and length(auth.jwt() ->> 'sub') between 1 and 18
        and (auth.jwt() ->> 'sub') !~ '[^0-9]'
      then public.is_game_player(
        split_part(realtime.topic(), ':', 2)::uuid,
        (auth.jwt() ->> 'sub')::bigint
      )
      else false
    end
  );

-- `db diff` ignores privileges, so these are also applied by the hand-written migration
-- (*_privileges_and_bootstrap_data.sql, *_game_state_is_public_privileges.sql): keep them in
-- sync.
-- The trigger function is only for the trigger.
revoke execute on function public.broadcast_game_change from public, anon, authenticated;
-- Only the trigger and the server's tests need it.
revoke execute on function public.game_state_is_public from public, anon, authenticated;
-- The policy runs as `authenticated`, so it needs `is_game_player`; `anon` doesn't.
revoke execute on function public.is_game_player from public, anon;
grant execute on function public.is_game_player to authenticated;
