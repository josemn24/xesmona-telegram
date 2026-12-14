-- Hand-written: `supabase db diff` does not capture function privileges.
-- `create_game`, `join_game`, `start_vs_bot`, `save_game` and `save_competitive_game` gained
-- `p_state_public` (ADR 0023), so the generated migration dropped and created them again, and the
-- new functions got Supabase's default grants back. Revoke them again, as
-- supabase/schemas/20_functions.sql and 70_competitive.sql declare: only the server (service
-- role) calls these.
revoke execute on function public.create_game from public, anon, authenticated;
revoke execute on function public.join_game from public, anon, authenticated;
revoke execute on function public.start_vs_bot from public, anon, authenticated;
revoke execute on function public.save_game from public, anon, authenticated;
revoke execute on function public.save_competitive_game from public, anon, authenticated;
