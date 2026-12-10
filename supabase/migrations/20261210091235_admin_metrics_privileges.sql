-- Hand-written: `supabase db diff` does not capture function privileges, so the revoke and grant
-- that supabase/schemas/80_admin_metrics.sql declares are applied here. Keep them in sync.

-- Supabase grants EXECUTE on new functions to anon and authenticated by default. The metrics are
-- for the admins' panel only (ADR 0020): the server (service role) calls the function after
-- checking that the caller is an admin.
revoke execute on function public.admin_metrics from public, anon, authenticated;
grant execute on function public.admin_metrics to service_role;
