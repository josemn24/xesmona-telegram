-- Hand-written: `supabase db diff` does not capture function privileges.
-- `save_game` and `save_competitive_game` gained `p_clock_delay_ms` and `clock_tick` gained
-- `timeouts_due` (ADR 0024), so the generated migration dropped and created them again, and
-- `timeout_competitive_game` is new: all four got Supabase's default grants. Revoke them, as
-- supabase/schemas/20_functions.sql and 70_competitive.sql declare: only the server (service
-- role) calls these.
revoke execute on function public.save_game from public, anon, authenticated;
revoke execute on function public.save_competitive_game from public, anon, authenticated;
revoke execute on function public.clock_tick from public, anon, authenticated;
revoke execute on function public.timeout_competitive_game from public, anon, authenticated;
