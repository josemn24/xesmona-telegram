-- Hand-written: `supabase db diff` does not capture function privileges, so the revoke that
-- supabase/schemas/40_message_renders.sql declares for `queue_render_on_status_change` is
-- applied here. Keep it in sync with the schema.

-- Supabase grants EXECUTE on new functions to anon and authenticated by default. Only the
-- trigger on public.games calls it.
revoke execute on function public.queue_render_on_status_change from public, anon, authenticated;
