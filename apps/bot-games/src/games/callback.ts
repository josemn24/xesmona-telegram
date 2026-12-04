// callback_data helpers shared by the in-chat parts of every game (format in ADR 0006), and
// the wrapper every callback handler goes through.
import type { BotLevel } from '@xesmona/games';
import type { Bot, CallbackQueryContext, Context } from 'grammy';
import { MESSAGES } from './texts';

export type CallbackCtx = CallbackQueryContext<Context>;

/** Telegram's limit for callback_data, in bytes. */
export const CALLBACK_DATA_MAX_BYTES = 64;

/** Builds callback_data and fails loudly if it would exceed Telegram's limit. */
export function callbackData(...parts: (string | number)[]): string {
  const data = parts.join(':');
  const bytes = Buffer.byteLength(data, 'utf8');
  if (bytes > CALLBACK_DATA_MAX_BYTES) {
    throw new Error(`callback_data is ${bytes} bytes (max ${CALLBACK_DATA_MAX_BYTES}): ${data}`);
  }
  return data;
}

export const LEVEL_CODES: Record<BotLevel, string> = { easy: 'e', normal: 'n', hard: 'h' };
export const LEVEL_BY_CODE: Record<string, BotLevel> = { e: 'easy', n: 'normal', h: 'hard' };
export const LEVEL_LABELS: Record<BotLevel, string> = {
  easy: '🙂 Easy',
  normal: '😐 Normal',
  hard: '😈 Hard',
};

/** A short answer that goes away on its own. */
export const toast = (ctx: CallbackCtx, text: string) => ctx.answerCallbackQuery({ text });

/** A modal answer, for taps by people the button isn't for (ADR 0006). */
export const alert = (ctx: CallbackCtx, text: string) =>
  ctx.answerCallbackQuery({ text, show_alert: true });

/** A group captured by the handler's pattern, or '' when it's missing. */
export const match = (ctx: CallbackCtx, index: number) =>
  (ctx.match as RegExpMatchArray)[index] ?? '';

/** Registers a callback handler that always answers the query, even on errors. */
export function onCallback(
  bot: Bot,
  label: string,
  pattern: RegExp,
  handler: (ctx: CallbackCtx) => Promise<unknown>,
): void {
  bot.callbackQuery(pattern, async (ctx) => {
    try {
      await handler(ctx);
    } catch (error) {
      console.error(`[${label}] callback failed`, error);
      await ctx.answerCallbackQuery({ text: MESSAGES.error }).catch(() => undefined);
    }
  });
}
