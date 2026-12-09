
  create table "public"."game_notices" (
    "game_id" uuid not null,
    "version" integer not null,
    "changed_at" timestamp with time zone not null,
    "is_start" boolean not null default false,
    "not_before" timestamp with time zone,
    "attempts" integer not null default 0,
    "live_message_id" integer,
    "live_seats" smallint[],
    "notified_at_0" timestamp with time zone,
    "notified_at_1" timestamp with time zone,
    "created_at" timestamp with time zone not null default now()
      );


alter table "public"."game_notices" enable row level security;


  create table "public"."game_presence" (
    "game_id" uuid not null,
    "telegram_user_id" bigint not null,
    "seen_at" timestamp with time zone not null default now()
      );


alter table "public"."game_presence" enable row level security;

CREATE INDEX game_notices_not_before_idx ON public.game_notices USING btree (not_before) WHERE (not_before IS NOT NULL);

CREATE UNIQUE INDEX game_notices_pkey ON public.game_notices USING btree (game_id);

CREATE UNIQUE INDEX game_presence_pkey ON public.game_presence USING btree (game_id, telegram_user_id);

alter table "public"."game_notices" add constraint "game_notices_pkey" PRIMARY KEY using index "game_notices_pkey";

alter table "public"."game_presence" add constraint "game_presence_pkey" PRIMARY KEY using index "game_presence_pkey";

alter table "public"."game_notices" add constraint "game_notices_game_id_fkey" FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE not valid;

alter table "public"."game_notices" validate constraint "game_notices_game_id_fkey";

alter table "public"."game_presence" add constraint "game_presence_game_id_fkey" FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE not valid;

alter table "public"."game_presence" validate constraint "game_presence_game_id_fkey";

set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.claim_notices(p_limit integer DEFAULT 20, p_lease_seconds integer DEFAULT 30)
 RETURNS SETOF public.game_notices
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  with due as (
    select game_id
    from public.game_notices
    where not_before <= now()
    order by not_before
    limit p_limit
    for update skip locked
  )
  update public.game_notices as n
  set not_before = now() + make_interval(secs => p_lease_seconds)
  from due
  where n.game_id = due.game_id
  returning n.*;
$function$
;

CREATE OR REPLACE FUNCTION public.clear_presence(p_game_id uuid, p_telegram_user_id bigint)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  delete from public.game_presence
  where game_id = p_game_id and telegram_user_id = p_telegram_user_id;
$function$
;

CREATE OR REPLACE FUNCTION public.drop_notice(p_game_id uuid, p_version integer)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  delete from public.game_notices where game_id = p_game_id and version = p_version;
$function$
;

CREATE OR REPLACE FUNCTION public.notice_deleted(p_game_id uuid, p_message_id integer)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  update public.game_notices
  set live_message_id = null, live_seats = null
  where game_id = p_game_id and live_message_id = p_message_id;
$function$
;

CREATE OR REPLACE FUNCTION public.notice_sent(p_game_id uuid, p_version integer, p_seats smallint[], p_message_id integer)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  update public.game_notices
  set live_message_id = p_message_id,
    live_seats = p_seats,
    notified_at_0 = case when 0 = any(p_seats) then now() else notified_at_0 end,
    notified_at_1 = case when 1 = any(p_seats) then now() else notified_at_1 end,
    attempts = 0,
    not_before = case when version = p_version then null else not_before end
  where game_id = p_game_id;
$function$
;

CREATE OR REPLACE FUNCTION public.reschedule_notice(p_game_id uuid, p_version integer, p_seconds integer, p_failed boolean DEFAULT false)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  update public.game_notices
  set not_before = case
      when p_seconds is null then null
      else now() + make_interval(secs => greatest(p_seconds, 0))
    end,
    attempts = attempts + case when p_failed then 1 else 0 end
  where game_id = p_game_id and version = p_version;
$function$
;

CREATE OR REPLACE FUNCTION public.schedule_notice_on_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_delay_seconds constant integer := 60;
begin
  if new.status = 'playing' then
    insert into public.game_notices (game_id, version, changed_at, is_start, not_before)
    values (
      new.id, new.version, now(), old.status = 'waiting',
      now() + make_interval(secs => v_delay_seconds)
    )
    on conflict (game_id) do update
    set version = excluded.version,
      changed_at = excluded.changed_at,
      is_start = excluded.is_start,
      attempts = 0,
      not_before = case
        when public.game_notices.live_message_id is not null then now()
        else excluded.not_before
      end;
  else
    update public.game_notices
    set version = new.version, changed_at = now(), is_start = false, attempts = 0,
      not_before = now()
    where game_id = new.id;
  end if;
  return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.touch_presence(p_game_id uuid, p_telegram_user_id bigint)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  insert into public.game_presence (game_id, telegram_user_id, seen_at)
  values (p_game_id, p_telegram_user_id, now())
  on conflict (game_id, telegram_user_id) do update set seen_at = now();
$function$
;

grant delete on table "public"."game_notices" to "anon";

grant insert on table "public"."game_notices" to "anon";

grant references on table "public"."game_notices" to "anon";

grant select on table "public"."game_notices" to "anon";

grant trigger on table "public"."game_notices" to "anon";

grant truncate on table "public"."game_notices" to "anon";

grant update on table "public"."game_notices" to "anon";

grant delete on table "public"."game_notices" to "authenticated";

grant insert on table "public"."game_notices" to "authenticated";

grant references on table "public"."game_notices" to "authenticated";

grant select on table "public"."game_notices" to "authenticated";

grant trigger on table "public"."game_notices" to "authenticated";

grant truncate on table "public"."game_notices" to "authenticated";

grant update on table "public"."game_notices" to "authenticated";

grant delete on table "public"."game_notices" to "service_role";

grant insert on table "public"."game_notices" to "service_role";

grant references on table "public"."game_notices" to "service_role";

grant select on table "public"."game_notices" to "service_role";

grant trigger on table "public"."game_notices" to "service_role";

grant truncate on table "public"."game_notices" to "service_role";

grant update on table "public"."game_notices" to "service_role";

grant delete on table "public"."game_presence" to "anon";

grant insert on table "public"."game_presence" to "anon";

grant references on table "public"."game_presence" to "anon";

grant select on table "public"."game_presence" to "anon";

grant trigger on table "public"."game_presence" to "anon";

grant truncate on table "public"."game_presence" to "anon";

grant update on table "public"."game_presence" to "anon";

grant delete on table "public"."game_presence" to "authenticated";

grant insert on table "public"."game_presence" to "authenticated";

grant references on table "public"."game_presence" to "authenticated";

grant select on table "public"."game_presence" to "authenticated";

grant trigger on table "public"."game_presence" to "authenticated";

grant truncate on table "public"."game_presence" to "authenticated";

grant update on table "public"."game_presence" to "authenticated";

grant delete on table "public"."game_presence" to "service_role";

grant insert on table "public"."game_presence" to "service_role";

grant references on table "public"."game_presence" to "service_role";

grant select on table "public"."game_presence" to "service_role";

grant trigger on table "public"."game_presence" to "service_role";

grant truncate on table "public"."game_presence" to "service_role";

grant update on table "public"."game_presence" to "service_role";

CREATE TRIGGER games_schedule_notice AFTER UPDATE ON public.games FOR EACH ROW WHEN (((new.version IS DISTINCT FROM old.version) AND (new.mode = 'pvp'::text) AND (new.chat_id < 0) AND (new.message_id IS NOT NULL))) EXECUTE FUNCTION public.schedule_notice_on_change();


