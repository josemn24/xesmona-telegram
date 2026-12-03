import { gamesBot } from '@xesmona/bot-games';
import {
  botEnvPrefix,
  readBotEnv,
  type BotDefinition,
  type BotEnv,
  type BotServices,
} from '@xesmona/contracts';
import { Bot, HttpError } from 'grammy';
import type { Hono } from 'hono';

/** Static bot registry. Add each new apps/bot-<id> here. */
const definitions: BotDefinition[] = [gamesBot];

export interface RunningBot {
  id: string;
  bot: Bot;
  config: BotEnv;
  /** The bot's Mini App API, mounted at /api/<id>. */
  api?: Hono;
  /** Starts the bot's background work; returns its stop function. */
  start?: () => () => Promise<void>;
}

/**
 * Catches and logs every handler error; install it before the bot's own handlers. `bot.catch`
 * only applies to long polling: with webhooks grammY rethrows, so the server would answer 500
 * and Telegram would redeliver the update (a second `/play` invitation if the first was already
 * posted), and an error after the webhook timeout would crash the process as an unhandled
 * rejection.
 *
 * Log errors, never `ctx`, a grammY `Api` or a `BotError`: they hold the bot token in plain text.
 */
export function catchBotErrors(bot: Bot, id: string) {
  bot.use(async (ctx, next) => {
    try {
      await next();
    } catch (error) {
      console.error(`[bot:${id}] update ${ctx.update.update_id} failed`, error);
    }
  });
}

/** Replaces the token in an error's message, stack, other text fields and nested causes. */
function scrubError(error: unknown, token: string, depth = 0): void {
  if (typeof error !== 'object' || error === null || depth > 3) return;
  const fields = error as Record<string, unknown>;
  // `message` and `stack` are own properties of Error objects, not always enumerable.
  for (const key of new Set(['message', 'stack', ...Object.keys(fields)])) {
    const value = fields[key];
    if (typeof value === 'string' && value.includes(token)) {
      fields[key] = value.replaceAll(token, '<token>');
    } else if (key === 'error' || key === 'cause') {
      scrubError(value, token, depth + 1);
    }
  }
}

/**
 * Keeps the bot token out of network errors; install it before any other transformer. grammY
 * keeps the failed request's error on `HttpError.error`, and node-fetch puts the request URL,
 * token included, in its message and stack, so logging the error printed the token. grammY
 * copies installed transformers to every `ctx.api`, so this covers handlers, renders and the
 * worker as well as `getMe` and `setWebhook`. Telegram's own errors (`GrammyError`) carry no URL.
 */
export function redactToken(bot: Bot, token: string) {
  bot.api.config.use(async (prev, method, payload, signal) => {
    try {
      return await prev(method, payload, signal);
    } catch (error) {
      if (error instanceof HttpError) scrubError(error, token);
      throw error;
    }
  });
}

/** `getServices` is called only if at least one bot starts (it may exit when misconfigured). */
export function createBots(
  env: Record<string, string | undefined>,
  getServices: () => BotServices,
): RunningBot[] {
  const bots: RunningBot[] = [];
  let services: BotServices | undefined;
  for (const definition of definitions) {
    const prefix = botEnvPrefix(definition.id);
    if (!env[`${prefix}TOKEN`]) {
      console.warn(`[bots] ${prefix}TOKEN not set: bot "${definition.id}" will not start`);
      continue;
    }
    const config = readBotEnv(definition.id, env);
    const bot = new Bot(config.TOKEN);
    redactToken(bot, config.TOKEN);
    services ??= getServices();
    catchBotErrors(bot, definition.id);
    definition.setup(bot, config, services);
    const api = definition.api?.(bot, config, services);
    const shared = services;
    const { start: startWork } = definition;
    const start = startWork && (() => startWork(bot, config, shared));
    bots.push({ id: definition.id, bot, config, ...(api && { api }), ...(start && { start }) });
  }
  return bots;
}
