import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { webhookCallback } from 'grammy';
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { createBots } from './bots';
import { createServices } from './db';
import { loadEnv } from './env';

const env = loadEnv();
const bots = createBots(process.env, () => createServices(env));
const app = new Hono();

app.use(logger());

app.get('/health', (c) => c.json({ ok: true, mode: env.BOT_MODE, bots: bots.map((b) => b.id) }));

// Mini App APIs: one prefix per bot.
for (const { id, api } of bots) {
  if (api) app.route(`/api/${id}`, api);
}

/**
 * Webhook handlers must answer before this. On timeout we still answer 200 so Telegram doesn't
 * redeliver the update: moves are protected by versions, but a redelivered `/play` or `/four`
 * would post a second invitation. The handler keeps running and finishes in the background.
 */
const WEBHOOK_TIMEOUT_MS = 9_000;

// Webhooks: one route per bot. grammY validates X-Telegram-Bot-Api-Secret-Token.
if (env.BOT_MODE === 'webhook') {
  for (const { id, bot, config } of bots) {
    if (!config.WEBHOOK_SECRET) {
      console.error(`[bots] BOT_${id.toUpperCase()}_WEBHOOK_SECRET is required in webhook mode`);
      process.exit(1);
    }
    app.post(
      `/webhook/${id}`,
      webhookCallback(bot, 'hono', {
        secretToken: config.WEBHOOK_SECRET,
        timeoutMilliseconds: WEBHOOK_TIMEOUT_MS,
        onTimeout: () =>
          console.warn(`[bot:${id}] update took over ${WEBHOOK_TIMEOUT_MS} ms; answered 200`),
      }),
    );
  }
}

// Static Mini Apps (Vite build). In development the Vite dev server is used.
const miniApps = {
  games: '../../miniapp-games/dist',
  // The admins' metrics panel (ADR 0020); its API answers only BOT_GAMES_ADMIN_IDS.
  admin: '../../miniapp-admin/dist',
  // The friends' tournament: a public, read-only web page, not a Mini App (ADR 0021).
  tournament: '../../tournament/dist',
} as const;
for (const [name, relative] of Object.entries(miniApps)) {
  const dir = fileURLToPath(new URL(relative, import.meta.url));
  if (!existsSync(dir)) continue;
  const root = path.relative(process.cwd(), dir);
  const prefix = `/apps/${name}`;
  app.use(
    `${prefix}/*`,
    serveStatic({ root, rewriteRequestPath: (p) => p.slice(prefix.length) || '/' }),
  );
  app.get(`${prefix}/*`, serveStatic({ root, path: 'index.html' })); // fallback SPA
}

const server = serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => {
  console.log(`[server] listening on http://localhost:${port} (${env.BOT_MODE} mode)`);
});

const stops: (() => Promise<void>)[] = [];

for (const { id, bot, config, start } of bots) {
  if (start) stops.push(start());
  if (env.BOT_MODE === 'polling') {
    void bot.start({
      onStart: (me) => console.log(`[bot:${id}] @${me.username} running in long polling`),
    });
  } else {
    const url = `${env.PUBLIC_URL}/webhook/${id}`;
    await bot.api.setWebhook(url, { secret_token: config.WEBHOOK_SECRET ?? '' });
    console.log(`[bot:${id}] webhook registered at ${url}`);
  }
}

async function shutdown(signal: string) {
  console.log(`[server] ${signal} received, shutting down…`);
  await Promise.all(bots.map(({ bot }) => (bot.isRunning() ? bot.stop() : undefined)));
  await Promise.all(stops.map((stop) => stop()));
  server.close(() => process.exit(0));
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
