// callback_data helpers shared by the in-chat parts of every game (format in ADR 0006).
import type { BotLevel } from '@xesmona/games';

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
