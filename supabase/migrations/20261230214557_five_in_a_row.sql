alter table "public"."games" drop constraint "games_game_type_check";

alter table "public"."games" add constraint "games_game_type_check" CHECK ((game_type = ANY (ARRAY['tic-tac-toe'::text, 'four-in-a-row'::text, 'walls'::text, 'wall-race'::text, 'rock-paper-scissors'::text, 'dots-and-boxes'::text, 'fleet'::text, 'caps'::text, 'cap-sumo'::text, 'cap-golf'::text, 'chess'::text, 'five-in-a-row'::text]))) not valid;

alter table "public"."games" validate constraint "games_game_type_check";

set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.game_state_is_public(p_game_type text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select p_game_type in (
    'tic-tac-toe', 'four-in-a-row', 'walls', 'wall-race', 'dots-and-boxes', 'cap-sumo', 'cap-golf',
    'chess', 'five-in-a-row'
  );
$function$
;


