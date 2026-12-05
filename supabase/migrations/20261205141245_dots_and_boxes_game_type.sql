alter table "public"."games" drop constraint "games_game_type_check";

alter table "public"."games" add constraint "games_game_type_check" CHECK ((game_type = ANY (ARRAY['tic-tac-toe'::text, 'four-in-a-row'::text, 'walls'::text, 'wall-race'::text, 'rock-paper-scissors'::text, 'dots-and-boxes'::text]))) not valid;

alter table "public"."games" validate constraint "games_game_type_check";


