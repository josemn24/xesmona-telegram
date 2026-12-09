-- Hand-written: `supabase db diff` does not capture function privileges, so the revokes that
-- supabase/schemas/20_functions.sql and 70_competitive.sql declare are applied here. Keep them in
-- sync with the schema.

-- Supabase grants EXECUTE on new functions to anon and authenticated by default. Only the server
-- (service role) calls these.
revoke execute on function public.clock_left_ms from public, anon, authenticated;
revoke execute on function public.game_clock from public, anon, authenticated;
revoke execute on function public.flag_locked_game from public, anon, authenticated;
revoke execute on function public.compensate_clock_gap from public, anon, authenticated;
revoke execute on function public.set_time_control from public, anon, authenticated;
revoke execute on function public.ready_game from public, anon, authenticated;
revoke execute on function public.save_competitive_game from public, anon, authenticated;
revoke execute on function public.flag_game from public, anon, authenticated;
revoke execute on function public.clock_tick from public, anon, authenticated;

-- `join_game` and `save_game` changed signature, so the generated migration dropped and created
-- them again, and the new functions got the default grants back. Revoke them again.
revoke execute on function public.join_game from public, anon, authenticated;
revoke execute on function public.save_game from public, anon, authenticated;
