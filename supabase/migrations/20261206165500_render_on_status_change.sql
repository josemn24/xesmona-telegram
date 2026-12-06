set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.queue_render_on_status_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  perform public.enqueue_render(new.id, 5);
  return null;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.expire_games(p_waiting interval DEFAULT '24:00:00'::interval, p_idle interval DEFAULT '7 days'::interval)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_count integer;
begin
  with expired as (
    update public.games
    set status = 'expired', version = version + 1, updated_at = now()
    where (status = 'waiting' and updated_at < now() - p_waiting)
      or (status = 'playing' and updated_at < now() - p_idle)
    returning id
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$function$
;

CREATE TRIGGER games_queue_render_on_status_change AFTER UPDATE ON public.games FOR EACH ROW WHEN (((new.status IS DISTINCT FROM old.status) AND ((new.message_id IS NOT NULL) OR (new.inline_message_id IS NOT NULL)))) EXECUTE FUNCTION public.queue_render_on_status_change();


