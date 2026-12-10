// HTTP API of the games bot's Mini App, mounted by the server at /api/games (ADR 0009).
import type { BotEnv, BotServices } from '@xesmona/contracts';
import { SERVER_TIME_HEADER, type ApiErrorCode, type SessionResponse } from '@xesmona/games/api';
import type { Bot } from 'grammy';
import { Hono } from 'hono';
import { MINIAPP_GAMES } from '../catalog';
import { gameLookupApi, miniAppGameApi, presenceApi } from '../games/miniapp-api';
import { upsertUser } from '../games/store';
import { adminApi } from './admin';
import { tmaAuth, type AuthEnv } from './auth';
import { signPlayerJwt } from './session';

export function gamesApi(_bot: Bot, config: BotEnv, { db, realtime }: BotServices) {
  const app = new Hono<AuthEnv>();
  // The server's clock on every answer, errors included, set as late as possible: the Mini App
  // measures its own clock's skew from it (ADR 0019). The database measures the game clocks;
  // both hosts are NTP-synced, and the skew that matters is the phone's.
  app.use('*', async (c, next) => {
    await next();
    c.header(SERVER_TIME_HEADER, String(Date.now()));
  });
  app.use('*', tmaAuth(config.TOKEN));

  // Opening the Mini App: remember the player and hand out a Realtime token.
  app.post('/session', async (c) => {
    const { user, initData } = c.var;
    // M6 (Phase 0): does every user get the same chat_instance for the same group?
    console.log('[games] session', {
      userId: user.id,
      startParam: initData.startParam,
      chatType: initData.chatType,
      chatInstance: initData.chatInstance,
    });
    await upsertUser(db, user);
    if (!realtime) return c.json({ code: 'realtime_unavailable' satisfies ApiErrorCode }, 503);
    const { token, expiresAt } = signPlayerJwt(user.id, realtime.jwtSecret);
    return c.json({
      supabaseUrl: realtime.supabaseUrl,
      publishableKey: realtime.publishableKey,
      token,
      expiresAt,
    } satisfies SessionResponse);
  });

  // Each Mini App game's routes at /<type>, and the lookup that tells a game's type by its id.
  for (const engine of MINIAPP_GAMES) {
    app.route(`/${engine.type}`, miniAppGameApi(db, engine));
  }
  app.route('/lookup', gameLookupApi(db, MINIAPP_GAMES));
  // The players' heartbeat, for turn notices (ADR 0018).
  app.route('/presence', presenceApi(db, MINIAPP_GAMES));
  // The admins' metrics panel (ADR 0020): 403 for everyone not in BOT_GAMES_ADMIN_IDS.
  app.route('/admin', adminApi(db, config.ADMIN_IDS));
  // The server mounts a plain Hono app; the auth variables stay inside.
  return new Hono().route('/', app);
}
