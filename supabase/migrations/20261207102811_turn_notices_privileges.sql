-- Hand-written: `supabase db diff` does not capture function privileges, so the revokes that
-- supabase/schemas/60_turn_notices.sql declares are applied here. Keep them in sync with the
-- schema.

-- Supabase grants EXECUTE on new functions to anon and authenticated by default. Only the server
-- (service role) calls these, and the trigger on public.games calls schedule_notice_on_change.
revoke execute on function public.schedule_notice_on_change from public, anon, authenticated;
revoke execute on function public.touch_presence from public, anon, authenticated;
revoke execute on function public.clear_presence from public, anon, authenticated;
revoke execute on function public.claim_notices from public, anon, authenticated;
revoke execute on function public.notice_sent from public, anon, authenticated;
revoke execute on function public.notice_deleted from public, anon, authenticated;
revoke execute on function public.reschedule_notice from public, anon, authenticated;
revoke execute on function public.drop_notice from public, anon, authenticated;
