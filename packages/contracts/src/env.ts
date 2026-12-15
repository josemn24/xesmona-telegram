import { z } from 'zod';

/** Global variables of the server process (shared by all bots). */
export const serverEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    /** Public HTTPS URL of the server. Required in webhook mode. */
    PUBLIC_URL: z.url().optional(),
    BOT_MODE: z.enum(['polling', 'webhook']).default('polling'),
    SUPABASE_URL: z.url().optional(),
    SUPABASE_SECRET_KEY: z.string().min(1).optional(),
    /** Public key the Mini Apps use for Supabase Realtime (`supabase status`: Publishable). */
    SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
    /** Secret that signs the Mini App players' Supabase JWTs (ADR 0009). Server only. */
    SUPABASE_JWT_SECRET: z.string().min(32).optional(),
  })
  .refine((env) => env.BOT_MODE !== 'webhook' || env.PUBLIC_URL, {
    message: 'PUBLIC_URL is required when BOT_MODE=webhook',
    path: ['PUBLIC_URL'],
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** `123, 456` → a set of positive integer ids; anything malformed fails the whole list. */
const adminIdsSchema = z.string().transform((value, ctx): ReadonlySet<number> => {
  const ids = new Set<number>();
  for (const part of value.split(',').map((s) => s.trim())) {
    const id = Number(part);
    if (!/^\d+$/.test(part) || id < 1 || !Number.isSafeInteger(id)) {
      ctx.addIssue({
        code: 'custom',
        message: `"${part}" is not a Telegram user id: use positive integers separated by commas`,
      });
      return z.NEVER;
    }
    ids.add(id);
  }
  return ids;
});

/**
 * `rps, three` → ["rps", "three"]: bot commands without the slash. Only the format is checked
 * here; each bot checks the names against its own commands.
 */
const commandListSchema = z.string().transform((value, ctx): readonly string[] => {
  const commands: string[] = [];
  for (const part of value.split(',').map((s) => s.trim().toLowerCase())) {
    if (!/^[a-z0-9_]{1,32}$/.test(part)) {
      ctx.addIssue({
        code: 'custom',
        message: `"${part}" is not a command: use command names without "/", separated by commas`,
      });
      return z.NEVER;
    }
    if (!commands.includes(part)) commands.push(part);
  }
  return commands;
});

/** Variables of a specific bot, read with the BOT_<ID>_ prefix (e.g. BOT_GAMES_TOKEN). */
export const botEnvSchema = z.object({
  TOKEN: z.string().regex(/^\d+:[\w-]+$/, 'Invalid bot token format'),
  /** Secret sent by Telegram in X-Telegram-Bot-Api-Secret-Token. */
  WEBHOOK_SECRET: z
    .string()
    .regex(/^[\w-]{16,256}$/, 'Between 16 and 256 characters A-Z, a-z, 0-9, _ or -')
    .optional(),
  /** Mini App direct link, e.g. https://t.me/<bot>/<app>. */
  MINIAPP_URL: z.url().optional(),
  /**
   * Numeric Telegram user ids of the admins, comma-separated (ADR 0020). Ids, not usernames: a
   * username can change hands, and the id is what initData proves. Server only.
   */
  ADMIN_IDS: adminIdsSchema.optional(),
  /** HTTPS URL of the admin metrics Mini App, opened by `/admin` (ADR 0020). */
  ADMIN_URL: z.url({ protocol: /^https$/, error: 'Must be an https URL' }).optional(),
  /**
   * The commands of the games the bot shows in public (ADR 0025): the commands menu, /start,
   * /help, the group welcome and the inline results. The other games still work for anyone who
   * sends their command. Unset means every game.
   */
  ANNOUNCED: commandListSchema.optional(),
});

export type BotEnv = z.infer<typeof botEnvSchema>;

export function botEnvPrefix(botId: string): string {
  return `BOT_${botId.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_`;
}

export function readBotEnv(botId: string, env: Record<string, string | undefined>): BotEnv {
  const prefix = botEnvPrefix(botId);
  const scoped = Object.fromEntries(
    Object.entries(env)
      .filter(([key, value]) => key.startsWith(prefix) && value !== '')
      .map(([key, value]) => [key.slice(prefix.length), value]),
  );
  const result = botEnvSchema.safeParse(scoped);
  if (!result.success) {
    throw new Error(
      `Invalid configuration for bot "${botId}" (${prefix}*):\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
