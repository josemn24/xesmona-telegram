import { format, inspect } from 'node:util';
import { Bot, webhookCallback } from 'grammy';
import type { UserFromGetMe } from 'grammy/types';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '@xesmona/contracts';
import { catchBotErrors, createBots, redactToken } from './bots';

const SECRET = 'test-secret';
// Only what the handlers read; the full getMe shape grows with every Bot API release.
const botInfo = { id: 1, is_bot: true, first_name: 'Test', username: 'test_bot' } as UserFromGetMe;

const playUpdate = {
  update_id: 7,
  message: {
    message_id: 1,
    date: 0,
    chat: { id: 2, type: 'private' as const, first_name: 'Ada' },
    from: { id: 2, is_bot: false as const, first_name: 'Ada' },
    text: '/play',
    entities: [{ type: 'bot_command' as const, offset: 0, length: 5 }],
  },
};

/** A bot whose `/play` fails after `delay` ms, served like the production webhook route. */
function webhookApp(delay: number, timeoutMilliseconds: number) {
  const bot = new Bot('123:test', { botInfo });
  catchBotErrors(bot, 'test');
  bot.command('play', async () => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    throw new Error('attachMessage failed');
  });
  const app = new Hono();
  app.post(
    '/webhook',
    webhookCallback(bot, 'hono', {
      secretToken: SECRET,
      timeoutMilliseconds,
      onTimeout: () => undefined,
    }),
  );
  return app;
}

const post = (app: Hono) =>
  app.request('/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': SECRET },
    body: JSON.stringify(playUpdate),
  });

describe('catchBotErrors with webhooks', () => {
  afterEach(() => vi.restoreAllMocks());

  it('answers 200 when a handler fails, so Telegram does not redeliver the update', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await post(webhookApp(0, 1_000));
    expect(res.status).toBe(200);
    expect(log).toHaveBeenCalledWith('[bot:test] update 7 failed', expect.any(Error));
  });

  it('logs a handler that fails after the webhook timeout instead of rejecting', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const res = await post(webhookApp(50, 10));
      expect(res.status).toBe(200);
      await vi.waitFor(() => expect(log).toHaveBeenCalledOnce());
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });
});

describe('createBots', () => {
  afterEach(() => vi.restoreAllMocks());

  it('installs the error guard on the real bots, ahead of their handlers', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // A database that is down: the games bot's /play fails before posting its invitation.
    const db = {
      from: () => {
        throw new Error('database down');
      },
    } as unknown as Db;
    const [games] = createBots(
      { BOT_GAMES_TOKEN: '123:test', BOT_GAMES_WEBHOOK_SECRET: SECRET.repeat(2) },
      () => ({ db }),
    );
    if (!games) throw new Error('games bot not created');
    games.bot.botInfo = botInfo;
    const sent: string[] = [];
    games.bot.api.config.use(async (prev, method, payload) => {
      if (method === 'sendMessage') sent.push((payload as { text: string }).text);
      return { ok: true, result: true } as unknown as Awaited<ReturnType<typeof prev>>;
    });
    const app = new Hono();
    app.post('/webhook', webhookCallback(games.bot, 'hono', { secretToken: SECRET }));

    const res = await post(app);
    expect(res.status).toBe(200);
    expect(log).toHaveBeenCalledWith('[bot:games] update 7 failed', expect.anything());
    expect(sent).toEqual(['Something went wrong, try again.']);
  });
});

describe('bot token in network errors', () => {
  afterEach(() => vi.restoreAllMocks());

  const token = '1:FAKE-secret-token';
  // Nothing listens on port 1: every call fails with a real fetch error.
  const closedPort = { apiRoot: 'http://127.0.0.1:1' };

  it('is replaced in the error and the fetch error it wraps', async () => {
    const bot = new Bot(token, { client: closedPort });
    redactToken(bot, token);
    const error: unknown = await bot.api.sendMessage(1, 'hi').then(
      () => undefined,
      (e: unknown) => e,
    );
    const printed = inspect(error);
    expect(printed).toContain('ECONNREFUSED');
    expect(printed).toContain('/bot<token>/sendMessage');
    expect(printed).not.toContain(token);
  });

  it('does not reach the logs of a handler that fails on the network', async () => {
    const lines: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args) => void lines.push(format(...args)));
    const [games] = createBots({ BOT_GAMES_TOKEN: token }, () => ({ db: {} as Db }));
    if (!games) throw new Error('games bot not created');
    games.bot.botInfo = botInfo;
    // grammY builds each ctx.api from this (private) option: /start's reply goes to the closed port.
    (games.bot as unknown as { clientConfig: typeof closedPort }).clientConfig = closedPort;
    await games.bot.handleUpdate({
      ...playUpdate,
      message: {
        ...playUpdate.message,
        text: '/start',
        entities: [{ type: 'bot_command', offset: 0, length: 6 }],
      },
    });

    const logged = lines.join('\n');
    expect(logged).toContain('[bot:games] update 7 failed');
    expect(logged).toContain('ECONNREFUSED');
    expect(logged).not.toContain(token);
  });
});
