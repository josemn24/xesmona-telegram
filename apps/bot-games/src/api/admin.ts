// The admin metrics panel's API (ADR 0020), behind `tmaAuth`: only the users listed in
// BOT_GAMES_ADMIN_IDS get an answer. Postgres computes the metrics (`admin_metrics`,
// supabase/schemas/80_admin_metrics.sql); this checks access and passes the JSON through.
import type { Db } from '@xesmona/contracts';
import {
  ADMIN_PERIODS,
  type AdminMetrics,
  type AdminPeriodDays,
  type ApiErrorCode,
} from '@xesmona/games/api';
import { Hono } from 'hono';
import type { AuthEnv } from './auth';

/** `days` exactly as `7`, `30` or `90`; anything else is undefined. */
const parsePeriod = (raw: string | undefined): AdminPeriodDays | undefined =>
  ADMIN_PERIODS.find((days) => String(days) === raw);

export function adminApi(db: Db, adminIds: ReadonlySet<number> | undefined) {
  const app = new Hono<AuthEnv>();

  // Before anything else, so a non-admin learns nothing about these routes.
  app.use('*', async (c, next) => {
    if (!adminIds?.has(c.var.user.id)) {
      return c.json({ code: 'not_admin' satisfies ApiErrorCode }, 403);
    }
    await next();
  });

  app.get('/metrics', async (c) => {
    const days = parsePeriod(c.req.query('days'));
    if (days === undefined) return c.json({ code: 'invalid_payload' satisfies ApiErrorCode }, 400);

    const { data, error } = await db.rpc('admin_metrics', { p_days: days });
    if (error) throw new Error(`admin_metrics: ${error.message}`);
    c.header('Cache-Control', 'no-store');
    return c.json(data as unknown as AdminMetrics);
  });

  return app;
}
