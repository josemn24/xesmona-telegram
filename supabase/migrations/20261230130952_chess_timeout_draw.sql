alter table "public"."games" drop constraint "games_flag_is_win";

alter table "public"."games" add constraint "games_flag_has_result" CHECK (((end_reason IS DISTINCT FROM 'flag'::text) OR (NOT (result IS DISTINCT FROM 'win'::text)) OR ((NOT (result IS DISTINCT FROM 'draw'::text)) AND ((time_control -> 'timeout_bonus_ms'::text) IS NOT NULL)))) not valid;

alter table "public"."games" validate constraint "games_flag_has_result";


