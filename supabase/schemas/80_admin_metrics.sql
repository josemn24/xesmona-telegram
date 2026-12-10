-- Aggregate usage metrics for the admins' panel (ADR 0020, docs/plans/admin-metrics.md).
--
-- One function, returning one JSON document: counts and rates only, never names, usernames or
-- user ids. No views: PostgREST would expose them, and a view ignores the RLS of the tables it
-- reads. Only the server (service role) may call it; it checks that the caller is an admin.
--
-- The shape is `AdminMetrics` in packages/games/src/api.ts: change both together.
--
-- Periods are half-open, `[from, to)`: the last `p_days` days up to now, and the previous period of
-- the same length just before it. Weeks are ISO weeks (Monday), in UTC.
create function public.admin_metrics(p_days integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_to timestamptz := now();
  v_from timestamptz;
  v_prev timestamptz;
  v_week timestamp := date_trunc('week', now() at time zone 'utc');
  v_result jsonb;
begin
  if p_days is null or p_days < 1 or p_days > 366 then
    raise exception 'admin_metrics: p_days must be between 1 and 366, got %', p_days
      using errcode = '22023';
  end if;
  v_from := v_to - p_days * interval '1 day';
  v_prev := v_from - p_days * interval '1 day';

  with
  -- Every human move of both periods, with its game.
  moves as (
    select m.created_at, gp.telegram_user_id as user_id, g.chat_id
    from public.game_moves as m
    join public.game_players as gp on gp.game_id = m.game_id and gp.seat = m.seat
    join public.games as g on g.id = m.game_id
    where gp.kind = 'human' and m.created_at >= v_prev and m.created_at < v_to
  ),
  -- Games created in the current period.
  period_games as (
    select *
    from public.games
    where created_at >= v_from and created_at < v_to
  ),
  started as (
    select * from period_games where mode is not null
  )
  select jsonb_build_object(
    'period', jsonb_build_object(
      'days', p_days,
      'from', to_char(v_from at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'to', to_char(v_to at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    ),
    'totals', jsonb_build_object(
      'activePlayers', (
        select jsonb_build_object(
          'current', count(distinct user_id) filter (where created_at >= v_from),
          'previous', count(distinct user_id) filter (where created_at < v_from)
        )
        from moves
      ),
      'activeGroups', (
        select jsonb_build_object(
          'current', count(distinct chat_id) filter (where created_at >= v_from),
          'previous', count(distinct chat_id) filter (where created_at < v_from)
        )
        from moves
        where chat_id < 0
      ),
      'gamesStarted', (
        select jsonb_build_object(
          'current', count(*) filter (where created_at >= v_from),
          'previous', count(*) filter (where created_at < v_from)
        )
        from public.games
        where mode is not null and created_at >= v_prev and created_at < v_to
      ),
      'newUsers', (
        select jsonb_build_object(
          'current', count(*) filter (where created_at >= v_from),
          'previous', count(*) filter (where created_at < v_from)
        )
        from public.telegram_users
        where created_at >= v_prev and created_at < v_to
      )
    ),
    'byGame', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'gameType', game_type, 'pvp', pvp, 'vsBot', vs_bot
        ) order by pvp + vs_bot desc, game_type), '[]'::jsonb)
      from (
        select game_type,
          count(*) filter (where mode = 'pvp') as pvp,
          count(*) filter (where mode = 'vs_bot') as vs_bot
        from started
        group by game_type
      ) as per_game
    ),
    'origin', (
      select jsonb_build_object(
        'inline', count(*) filter (where inline_message_id is not null),
        'group', count(*) filter (where chat_id < 0),
        'private', count(*) filter (where chat_id > 0)
      )
      from started
    ),
    'botLevels', (
      select jsonb_build_object(
        'easy', count(*) filter (where bot_level = 'easy'),
        'normal', count(*) filter (where bot_level = 'normal'),
        'hard', count(*) filter (where bot_level = 'hard')
      )
      from started
      where mode = 'vs_bot'
    ),
    -- Invitations posted by a command; `@bot` invitations only get a row on the first tap.
    'invitations', (
      select jsonb_build_object(
        'total', count(*),
        'joined', count(*) filter (where mode = 'pvp'),
        'vsBot', count(*) filter (where mode = 'vs_bot'),
        'unanswered', count(*) filter (where mode is null and status = 'expired'),
        'waiting', count(*) filter (where mode is null and status = 'waiting')
      )
      from period_games
      where inline_message_id is null
    ),
    'completion', (
      select jsonb_build_object(
        'finished', count(*) filter (where status = 'finished'),
        'expired', count(*) filter (where status = 'expired'),
        'playing', count(*) filter (where status in ('playing', 'lobby'))
      )
      from started
    ),
    'competitive', (
      select jsonb_build_object(
        'outcome', count(*) filter (where end_reason = 'outcome'),
        'flag', count(*) filter (where end_reason = 'flag'),
        'cancelled', count(*) filter (where end_reason = 'cancelled'),
        'expired', count(*) filter (where end_reason = 'expired'),
        'open', count(*) filter (where end_reason is null)
      )
      from period_games
      where time_control is not null
    ),
    -- All time: who has used the bots, not who played in the period.
    'languages', (
      select coalesce(jsonb_agg(jsonb_build_object('language', language, 'users', users)
          order by users desc, language), '[]'::jsonb)
      from (
        select coalesce(language_code, 'unknown') as language, count(*) as users
        from public.telegram_users
        group by 1
      ) as per_language
    ),
    -- The last 12 ISO weeks, the current one last, empty weeks included.
    'weeklyPlayers', (
      select jsonb_agg(jsonb_build_object(
          'week', to_char(w.week, 'YYYY-MM-DD'), 'players', coalesce(p.players, 0)
        ) order by w.week)
      from generate_series(v_week - interval '11 weeks', v_week, interval '1 week') as w(week)
      left join (
        select date_trunc('week', m.created_at at time zone 'utc') as week,
          count(distinct gp.telegram_user_id) as players
        from public.game_moves as m
        join public.game_players as gp on gp.game_id = m.game_id and gp.seat = m.seat
        where gp.kind = 'human'
          and m.created_at >= (v_week - interval '11 weeks') at time zone 'utc'
        group by 1
      ) as p on p.week = w.week
    )
  ) into v_result;

  return v_result;
end;
$$;

-- Only the server (service role) may call this. `db diff` ignores privileges, so these are also
-- applied by the hand-written *_admin_metrics_privileges.sql migration: keep them in sync.
revoke execute on function public.admin_metrics from public, anon, authenticated;
grant execute on function public.admin_metrics to service_role;
