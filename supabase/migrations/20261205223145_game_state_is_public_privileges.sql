-- Hand-written: `supabase db diff` does not capture function privileges, so the revoke that
-- supabase/schemas/30_realtime.sql declares for `game_state_is_public` is applied here. Keep it
-- in sync with the schema.

-- Supabase grants EXECUTE on new functions to anon and authenticated by default. Only the
-- broadcast trigger (security definer) and the server's tests (service role) call it.
revoke execute on function public.game_state_is_public from public, anon, authenticated;
