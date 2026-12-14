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


