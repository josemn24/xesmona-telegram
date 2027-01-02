// Runs against the local Supabase (`pnpm db:start`, and the `db` job in CI); skipped when it
// isn't configured.
// Checks supabase/schemas/30_realtime.sql: only a game's players receive its broadcasts, and
// only games without hidden information, or states their engine says are public, are broadcast
// with their state.
import { createHmac } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xesmona/contracts';
import { statePublic } from '@xesmona/games';
import { caps, initialState as capsState, type State as CapsState } from '@xesmona/games/caps';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHAT_GAMES } from './catalog';
import { createGame, turnStore } from './games/store';
import { playTurn } from './games/turns';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
const isLocal = !!url && /^http:\/\/(127\.0\.0\.1|localhost):/.test(url);
// The Supabase CLI's fixed local JWT secret (`supabase status -o env`, JWT_SECRET).
const jwtSecret =
  process.env.SUPABASE_JWT_SECRET ?? 'super-secret-jwt-token-with-at-least-32-characters-long';
// The Mini App's key (`supabase status`, Publishable). Not the service role key: with it as
// `apikey` Realtime skips the policies and anyone can join.
const publishableKey =
  process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

// Ids far from real Telegram ids, removed after the run.
const ADA = 9_000_000_011;
const OUTSIDER = 9_000_000_012;

/** HS256 JWT like the one the server will sign for a player. */
function signJwt(sub: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    role: 'authenticated',
    aud: 'authenticated',
    sub: String(sub),
    iat: now,
    exp: now + 600,
  })}`;
  return `${body}.${createHmac('sha256', jwtSecret).update(body).digest('base64url')}`;
}

describe.skipIf(!url || !key)('game realtime (local database)', () => {
  // Created in a hook: `skipIf` still runs this callback, and createClient throws without a URL.
  let db: SupabaseClient<Database>;
  beforeAll(() => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
  });
  let gameId = '';

  beforeAll(async () => {
    const { error } = await db.from('telegram_users').upsert([
      { id: ADA, first_name: 'Ada' },
      { id: OUTSIDER, first_name: 'Outsider' },
    ]);
    if (error) throw error;
    const { data, error: createError } = await db.rpc('create_game', {
      p_bot_id: 'games',
      p_game_type: 'four-in-a-row',
      p_created_by: ADA,
      p_status: 'playing',
      p_state: { test: 0 },
      p_mode: 'vs_bot',
      p_bot_level: 'easy',
      p_players: [
        { seat: 0, kind: 'human', telegram_user_id: ADA, display_name: 'Ada' },
        { seat: 1, kind: 'bot', display_name: 'Bot' },
      ],
    });
    if (createError) throw createError;
    if (!data) throw new Error('no game');
    gameId = data.id;
  });

  afterAll(async () => {
    if (gameId) await db.from('games').delete().eq('id', gameId);
    await db.from('telegram_users').delete().in('id', [ADA, OUTSIDER]);
  });

  // `game_state_is_public` (30_realtime.sql) decides which broadcasts carry `state`. A game
  // with hidden information on that list would send its secret state to every player.
  it('broadcasts state only for games without hidden information (game_state_is_public)', async () => {
    const actual: Record<string, boolean | null> = {};
    const expected: Record<string, boolean> = {};
    for (const { engine } of CHAT_GAMES) {
      const { data, error } = await db.rpc('game_state_is_public', { p_game_type: engine.type });
      if (error) throw error;
      actual[engine.type] = data;
      // Rock, paper, scissors hides the first hand without a `viewFor` (ADR 0014).
      expected[engine.type] = !engine.viewFor && engine.type !== 'rock-paper-scissors';
    }
    // A failure names the type: add a public game to the list, take a hidden one off it.
    expect(actual).toEqual(expected);
  });

  it('is_game_player is true for a player and false for an outsider', async () => {
    const player = await db.rpc('is_game_player', { p_game_id: gameId, p_user_id: ADA });
    const outsider = await db.rpc('is_game_player', { p_game_id: gameId, p_user_id: OUTSIDER });
    expect(player.data).toBe(true);
    expect(outsider.data).toBe(false);
  });

  it.skipIf(!isLocal)(
    'only players receive the private game broadcast',
    async () => {
      const clients: SupabaseClient[] = [];
      const received: Record<string, unknown[]> = { player: [], outsider: [] };

      /** Resolves with the final subscribe status (SUBSCRIBED or an error status). */
      async function subscribe(name: string, sub: number): Promise<string> {
        const client = createClient(url ?? '', publishableKey, { auth: { persistSession: false } });
        clients.push(client);
        // Before subscribing: otherwise the join is authorized with the key's (anon) claims.
        await client.realtime.setAuth(signJwt(sub));
        const channel: RealtimeChannel = client
          .channel(`game:${gameId}`, { config: { private: true } })
          .on('broadcast', { event: 'game' }, ({ payload }) => received[name]?.push(payload));
        return new Promise((resolve) => {
          channel.subscribe((status) => {
            if (status !== 'CLOSED') resolve(status);
          });
        });
      }

      try {
        const [playerStatus, outsiderStatus] = await Promise.all([
          subscribe('player', ADA),
          subscribe('outsider', OUTSIDER),
        ]);
        expect(playerStatus).toBe('SUBSCRIBED');
        // Realtime refuses the join when the select policy denies it.
        expect(outsiderStatus).not.toBe('SUBSCRIBED');

        // `SUBSCRIBED` only means the join was accepted: on a freshly started Realtime (CI) the
        // listener for database broadcasts is attached later, and messages sent before that are
        // lost. Locally it took 8-16 s after a cold start; Realtime gives no "ready" signal, so
        // save a new version every second until one reaches the player, for up to 40 s.
        const giveUpAt = Date.now() + 40_000;
        let version = 0;
        while (received.player?.length === 0 && Date.now() < giveUpAt) {
          const { data, error } = await db.rpc('save_game', {
            p_game_id: gameId,
            p_expected_version: version,
            p_state: { test: version + 1 },
            p_status: 'playing',
            p_round: 0,
            p_moves: [{ seat: 0, move: { column: 3 } }],
          });
          if (error) throw error;
          expect(data?.version).toBe(version + 1);
          version = data?.version ?? -1;

          const nextSave = Date.now() + 1000;
          while (received.player?.length === 0 && Date.now() < nextSave) {
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
        }
        expect(received.player?.[0]).toEqual(
          expect.objectContaining({
            version: expect.any(Number),
            status: 'playing',
            result: null,
            winner_seat: null,
            round: 0,
            mode: 'vs_bot',
            // A casual game has no clock (ADR 0019); the key is always there.
            clock: null,
          }),
        );
        const first = received.player?.[0] as { version: number; state: unknown };
        expect(first.state).toEqual({ test: first.version });
        expect(received.outsider).toEqual([]);
      } finally {
        await Promise.all(clients.map((client) => client.removeAllChannels()));
      }
    },
    60_000,
  );

  // Runs after the test above, so Realtime is already delivering database broadcasts.
  it.skipIf(!isLocal)(
    "never broadcasts rock, paper, scissors, whose state hides a player's hand",
    async () => {
      const { data: rps, error } = await db.rpc('create_game', {
        p_bot_id: 'games',
        p_game_type: 'rock-paper-scissors',
        p_created_by: ADA,
        p_status: 'playing',
        p_state: { hands: [null, null] },
        p_mode: 'vs_bot',
        p_bot_level: 'easy',
        p_players: [
          { seat: 0, kind: 'human', telegram_user_id: ADA, display_name: 'Ada' },
          { seat: 1, kind: 'bot', display_name: 'Bot' },
        ],
      });
      if (error) throw error;
      if (!rps) throw new Error('no game');

      const clients: SupabaseClient[] = [];
      const received: Record<string, unknown[]> = { rps: [], control: [] };
      try {
        /** One client per channel, as the Mini App has (one game per client). */
        async function join(topicId: string, name: string): Promise<string> {
          const client = createClient(url ?? '', publishableKey, {
            auth: { persistSession: false },
          });
          clients.push(client);
          await client.realtime.setAuth(signJwt(ADA));
          return new Promise((resolve) => {
            client
              .channel(`game:${topicId}`, { config: { private: true } })
              .on('broadcast', { event: 'game' }, ({ payload }) => received[name]?.push(payload))
              .subscribe((status) => {
                if (status !== 'CLOSED') resolve(status);
              });
          });
        }
        expect(await join(rps.id, 'rps')).toBe('SUBSCRIBED');
        expect(await join(gameId, 'control')).toBe('SUBSCRIBED');

        // Save the hidden hand first, then a change to the control game: broadcasts go out in
        // commit order, so once the control's arrives a rock, paper, scissors one would have too.
        const hand = await db.rpc('save_game', {
          p_game_id: rps.id,
          p_expected_version: 0,
          p_state: { hands: ['rock', null] },
          p_status: 'playing',
          p_round: 0,
          p_moves: [{ seat: 0, move: { hand: 0 } }],
        });
        if (hand.error) throw hand.error;
        const { data: control } = await db
          .from('games')
          .select('version')
          .eq('id', gameId)
          .single();
        const version = control?.version ?? 0;
        const save = await db.rpc('save_game', {
          p_game_id: gameId,
          p_expected_version: version,
          p_state: { test: version + 1 },
          p_status: 'playing',
          p_round: 0,
          p_moves: [{ seat: 0, move: { column: 3 } }],
        });
        if (save.error) throw save.error;

        const giveUpAt = Date.now() + 10_000;
        while (received.control?.length === 0 && Date.now() < giveUpAt) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        expect(received.control).toHaveLength(1);
        expect(received.rps).toEqual([]);
      } finally {
        await Promise.all(clients.map((client) => client.removeAllChannels()));
        await db.from('games').delete().eq('id', rps.id);
      }
    },
    20_000,
  );

  // Runs after the first broadcast test, so Realtime is already delivering database broadcasts.
  it.skipIf(!isLocal)(
    'broadcasts Sink the Fleet without its state, which holds both fleets (ADR 0016)',
    async () => {
      const fleets = [[{ cell: 0, length: 4, vertical: false }], null];
      const { data: game, error } = await db.rpc('create_game', {
        p_bot_id: 'games',
        p_game_type: 'fleet',
        p_created_by: ADA,
        p_status: 'playing',
        p_state: { fleets: [null, null] },
        p_mode: 'pvp',
        p_players: [
          { seat: 0, kind: 'human', telegram_user_id: ADA, display_name: 'Ada' },
          { seat: 1, kind: 'human', telegram_user_id: OUTSIDER, display_name: 'Ben' },
        ],
      });
      if (error) throw error;
      if (!game) throw new Error('no game');

      const client = createClient(url ?? '', publishableKey, { auth: { persistSession: false } });
      const received: unknown[] = [];
      try {
        await client.realtime.setAuth(signJwt(ADA));
        const status = await new Promise<string>((resolve) => {
          client
            .channel(`game:${game.id}`, { config: { private: true } })
            .on('broadcast', { event: 'game' }, ({ payload }) => received.push(payload))
            .subscribe((next) => {
              if (next !== 'CLOSED') resolve(next);
            });
        });
        expect(status).toBe('SUBSCRIBED');

        const save = await db.rpc('save_game', {
          p_game_id: game.id,
          p_expected_version: 0,
          p_state: { fleets },
          p_status: 'playing',
          p_round: 0,
          p_moves: [{ seat: 0, move: { fleet: fleets[0] } }],
        });
        if (save.error) throw save.error;

        const giveUpAt = Date.now() + 10_000;
        while (received.length === 0 && Date.now() < giveUpAt) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        expect(received).toEqual([
          expect.objectContaining({ version: 1, state: null, status: 'playing' }),
        ]);
      } finally {
        await client.removeAllChannels();
        await db.from('games').delete().eq('id', game.id);
      }
    },
    20_000,
  );

  // Runs after the first broadcast test, so Realtime is already delivering database broadcasts.
  // A synthetic state: no engine with `viewFor` sets `state_public` yet in this test.
  it.skipIf(!isLocal)(
    'broadcasts the state of a hidden game type when its save says it is public (ADR 0023)',
    async () => {
      const { data: game, error } = await db.rpc('create_game', {
        p_bot_id: 'games',
        p_game_type: 'fleet',
        p_created_by: ADA,
        p_status: 'playing',
        p_state: { test: 0 },
        p_mode: 'pvp',
        p_players: [
          { seat: 0, kind: 'human', telegram_user_id: ADA, display_name: 'Ada' },
          { seat: 1, kind: 'human', telegram_user_id: OUTSIDER, display_name: 'Ben' },
        ],
      });
      if (error) throw error;
      if (!game) throw new Error('no game');

      const client = createClient(url ?? '', publishableKey, { auth: { persistSession: false } });
      const received: unknown[] = [];
      try {
        await client.realtime.setAuth(signJwt(ADA));
        const status = await new Promise<string>((resolve) => {
          client
            .channel(`game:${game.id}`, { config: { private: true } })
            .on('broadcast', { event: 'game' }, ({ payload }) => received.push(payload))
            .subscribe((next) => {
              if (next !== 'CLOSED') resolve(next);
            });
        });
        expect(status).toBe('SUBSCRIBED');

        // A public save, then a hidden one: the second must go without its state again.
        for (const [version, statePublic] of [
          [0, true],
          [1, false],
        ] as const) {
          const save = await db.rpc('save_game', {
            p_game_id: game.id,
            p_expected_version: version,
            p_state: { test: version + 1 },
            p_status: 'playing',
            p_round: 0,
            p_moves: [{ seat: 0, move: { shot: version } }],
            p_state_public: statePublic,
          });
          if (save.error) throw save.error;
        }

        const giveUpAt = Date.now() + 10_000;
        while (received.length < 2 && Date.now() < giveUpAt) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        expect(received).toEqual([
          expect.objectContaining({ version: 1, state: { test: 1 } }),
          expect.objectContaining({ version: 2, state: null }),
        ]);
      } finally {
        await client.removeAllChannels();
        await db.from('games').delete().eq('id', game.id);
      }
    },
    20_000,
  );

  // Runs after the first broadcast test, so Realtime is already delivering database broadcasts.
  // Through the server's own save path: the engine's isPublic decides `state_public`. The engine
  // object starts rounds without the setup until part 4, so the round is made with the module's
  // `initialState(…, setup = true)`.
  it.skipIf(!isLocal)(
    'broadcasts Cap Football without its state only during the formation setup (ADR 0023)',
    async () => {
      const state = capsState(0, undefined, 777, true);
      const game = await createGame<CapsState>(db, {
        botId: 'games',
        gameType: caps.type,
        createdBy: ADA,
        status: 'playing',
        mode: 'pvp',
        state,
        statePublic: statePublic(caps, state),
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA, displayName: 'Ada' },
          { seat: 1, kind: 'human', telegramUserId: OUTSIDER, displayName: 'Ben' },
        ],
      });
      if (!game) throw new Error('no game');

      const client = createClient(url ?? '', publishableKey, { auth: { persistSession: false } });
      const received: { version: number; state: CapsState | null }[] = [];
      try {
        await client.realtime.setAuth(signJwt(ADA));
        const status = await new Promise<string>((resolve) => {
          client
            .channel(`game:${game.id}`, { config: { private: true } })
            .on('broadcast', { event: 'game' }, ({ payload }) =>
              received.push(payload as (typeof received)[number]),
            )
            .subscribe((next) => {
              if (next !== 'CLOSED') resolve(next);
            });
        });
        expect(status).toBe('SUBSCRIBED');

        // Ben chooses first, then Ada completes the setup and takes the first kick-off.
        let current = game;
        for (const [seat, move] of [
          [1, { formation: 'diamond' }],
          [0, { formation: 'balanced' }],
          [0, { cap: 3, dx: 300, dy: -340 }],
        ] as const) {
          const turn = await playTurn(turnStore(db), caps, current, seat, move);
          if (!turn.ok) throw new Error(turn.error);
          current = turn.game;
        }

        const giveUpAt = Date.now() + 10_000;
        while (received.length < 3 && Date.now() < giveUpAt) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        expect(received.map((b) => [b.version, b.state === null])).toEqual([
          [1, true],
          [2, false],
          [3, false],
        ]);
        // Revealed at the first kick-off: both formations are on the broadcast state.
        expect(received[1]?.state?.formations).toEqual(['balanced', 'diamond']);
        expect(received[2]?.state).toEqual(current.state);
      } finally {
        await client.removeAllChannels();
        await db.from('games').delete().eq('id', game.id);
      }
    },
    20_000,
  );
});
