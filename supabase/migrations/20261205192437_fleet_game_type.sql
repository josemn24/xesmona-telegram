alter table "public"."games" drop constraint "games_game_type_check";

alter table "public"."games" add constraint "games_game_type_check" CHECK ((game_type = ANY (ARRAY['tic-tac-toe'::text, 'four-in-a-row'::text, 'walls'::text, 'wall-race'::text, 'rock-paper-scissors'::text, 'dots-and-boxes'::text, 'fleet'::text]))) not valid;

alter table "public"."games" validate constraint "games_game_type_check";

set check_function_bodies = off;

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
      'state', case when new.game_type = 'fleet' then null else new.state end,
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


