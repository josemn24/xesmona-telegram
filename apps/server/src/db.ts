import { createClient } from '@supabase/supabase-js';
import type { BotServices, Database, ServerEnv } from '@xesmona/contracts';

/** Longest a database call may take before it's aborted. */
export const DB_TIMEOUT_MS = 5_000;

/**
 * `fetch` that aborts after `ms`, keeping the caller's own signal. supabase-js has no timeout of
 * its own, so a hung database would hold handlers and the render worker. supabase-js reports the
 * abort as `{ error }`, which the store throws. A write that times out may still have committed:
 * versions reject its replay, and clients refetch after an error.
 */
export function fetchWithTimeout(ms = DB_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    const timeout = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return fetch(input, { ...init, signal });
  };
}

/** Creates the shared services for bots. Exits if the database isn't configured. */
export function createServices(env: ServerEnv): BotServices {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    console.error(
      '[server] SUPABASE_URL and SUPABASE_SECRET_KEY are required to run bots ' +
        '(locally: `pnpm db:start`, then copy the values from `supabase status`).',
    );
    process.exit(1);
  }
  // Service role on the server only: no user sessions to persist or refresh.
  const db = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithTimeout() },
  });
  // Mini App games need Realtime; bots in the chat work without it (ADR 0009).
  const realtime =
    env.SUPABASE_PUBLISHABLE_KEY && env.SUPABASE_JWT_SECRET
      ? {
          supabaseUrl: env.SUPABASE_URL,
          publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
          jwtSecret: env.SUPABASE_JWT_SECRET,
        }
      : undefined;
  if (!realtime) {
    console.warn(
      '[server] SUPABASE_PUBLISHABLE_KEY or SUPABASE_JWT_SECRET not set: Mini App games are off',
    );
  }
  return { db, ...(realtime && { realtime }) };
}
