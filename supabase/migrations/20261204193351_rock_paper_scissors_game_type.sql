drop trigger if exists "games_broadcast_change" on "public"."games";

alter table "public"."games" drop constraint "games_game_type_check";

alter table "public"."games" add constraint "games_game_type_check" CHECK ((game_type = ANY (ARRAY['tic-tac-toe'::text, 'four-in-a-row'::text, 'walls'::text, 'wall-race'::text, 'rock-paper-scissors'::text]))) not valid;

alter table "public"."games" validate constraint "games_game_type_check";

CREATE TRIGGER games_broadcast_change AFTER UPDATE ON public.games FOR EACH ROW WHEN (((new.version IS DISTINCT FROM old.version) AND (new.game_type <> 'rock-paper-scissors'::text))) EXECUTE FUNCTION public.broadcast_game_change();


