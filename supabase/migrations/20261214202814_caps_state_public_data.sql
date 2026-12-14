-- Hand-written: `supabase db diff` does not capture data.
-- Cap Football left `game_state_is_public` (ADR 0023): its broadcasts now carry the state only
-- when the row's `state_public` is true. Every Cap Football state saved so far is public (rounds
-- start without the formation setup until it is switched on), so mark them. Without this, a
-- match in progress would broadcast without its state until its next save, and the players'
-- Mini Apps would fetch each change instead.
update public.games set state_public = true where game_type = 'caps';
