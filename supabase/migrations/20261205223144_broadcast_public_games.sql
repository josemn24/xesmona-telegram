set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.game_state_is_public(p_game_type text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select p_game_type in ('tic-tac-toe', 'four-in-a-row', 'walls', 'wall-race', 'dots-and-boxes');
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
      'mode', new.mode
    ),
    'game',
    'game:' || new.id::text,
    true
  );
  return null;
end;
$function$
;


