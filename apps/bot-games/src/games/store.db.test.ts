// Runs against the local Supabase (`pnpm db:start`); skipped when it isn't configured (CI).
// The generic store with a game other than tic-tac-toe.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xesmona/contracts';
import { fourInARow, type State } from '@xesmona/games/four-in-a-row';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BOT_PLAYER_NAME } from './model';
import { createGame, findGame, saveGame, upsertUser } from './store';

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;

// Ids far from real Telegram ids, removed after the run.
const ADA = { id: 9_000_000_021, first_name: 'Ada' };
const BEN = { id: 9_000_000_022, first_name: 'Ben' };

describe.skipIf(!url || !key)('game store with four in a row (local database)', () => {
  // Created in a hook: `skipIf` still runs this callback, and createClient throws without a URL.
  let db: SupabaseClient<Database>;
  beforeAll(() => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
  });
  const created: string[] = [];

  beforeAll(async () => {
    await upsertUser(db, ADA);
    await upsertUser(db, BEN);
  });

  afterAll(async () => {
    await db.from('games').delete().in('id', created);
    await db.from('telegram_users').delete().in('id', [ADA.id, BEN.id]);
  });

  it('saves one of two moves with the same version, in the engine format', async () => {
    const game = await createGame<State>(db, {
      statePublic: false,
      botId: 'games',
      gameType: fourInARow.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'vs_bot',
      botLevel: 'easy',
      state: fourInARow.initialState(0),
      players: [
        { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
        { seat: 1, kind: 'bot', displayName: BOT_PLAYER_NAME },
      ],
    });
    if (!game) throw new Error('no game');
    created.push(game.id);
    expect(game.message).toBeNull();

    const save = (column: number) => {
      const result = fourInARow.applyMove(game.state, 0, column);
      if (!result.ok) throw new Error(result.reason);
      return saveGame(db, game, {
        statePublic: false,
        state: result.state,
        status: 'playing',
        round: 0,
        moves: [{ seat: 0, move: fourInARow.encodeMove(column) }],
      });
    };
    const results = await Promise.all([save(2), save(4)]);
    expect(results.filter(Boolean)).toHaveLength(1);

    const { data: moves } = await db
      .from('game_moves')
      .select('version, move')
      .eq('game_id', game.id);
    expect(moves).toHaveLength(1);
    expect(fourInARow.parseMove(moves?.[0]?.move)).toBeTypeOf('number');
  });

  it('does not load a game as another game type', async () => {
    const [id] = created;
    expect(await findGame(db, fourInARow.type, id ?? '')).toBeDefined();
    expect(await findGame(db, 'tic-tac-toe', id ?? '')).toBeUndefined();
  });

  // Every function that writes `state` also stores `state_public` (ADR 0023), false when left
  // out, so the Realtime trigger never sends a state the server didn't say was public.
  describe('state_public', () => {
    const state = { test: 0 };
    const players = [{ seat: 0, kind: 'human', telegram_user_id: ADA.id, display_name: 'Ada' }];

    async function create(status: string, statePublic?: boolean) {
      const { data, error } = await db.rpc('create_game', {
        p_bot_id: 'games',
        p_game_type: fourInARow.type,
        p_created_by: ADA.id,
        p_status: status,
        p_state: state,
        p_players: players,
        ...(status === 'playing' && { p_mode: 'pvp' }),
        ...(statePublic !== undefined && { p_state_public: statePublic }),
      });
      if (error) throw error;
      if (!data) throw new Error('no game');
      created.push(data.id);
      return data;
    }

    async function stored(id: string) {
      const { data } = await db.from('games').select('state_public').eq('id', id).single();
      return data?.state_public;
    }

    it('create_game stores it, false by default', async () => {
      expect((await create('waiting')).state_public).toBe(false);
      expect((await create('waiting', true)).state_public).toBe(true);
    });

    it('join_game and start_vs_bot store it, false by default', async () => {
      for (const statePublic of [undefined, true]) {
        const join = await create('waiting', !statePublic);
        const joined = await db.rpc('join_game', {
          p_game_id: join.id,
          p_expected_version: 0,
          p_telegram_user_id: BEN.id,
          p_display_name: 'Ben',
          p_state: state,
          ...(statePublic !== undefined && { p_state_public: statePublic }),
        });
        if (joined.error) throw joined.error;
        expect(joined.data?.state_public).toBe(statePublic ?? false);

        const vsBot = await create('waiting', !statePublic);
        const started = await db.rpc('start_vs_bot', {
          p_game_id: vsBot.id,
          p_expected_version: 0,
          p_bot_level: 'easy',
          p_bot_name: BOT_PLAYER_NAME,
          p_state: state,
          ...(statePublic !== undefined && { p_state_public: statePublic }),
        });
        if (started.error) throw started.error;
        expect(started.data?.state_public).toBe(statePublic ?? false);
      }
    });

    it('save_game stores it for casual and competitive games, false by default', async () => {
      const casual = await create('playing');
      const competitive = await create('playing');
      // A competitive game in play, made directly: the toggle and the lobby have their own tests.
      const { error } = await db
        .from('games')
        .update({
          time_control: { base_ms: 60_000, increment_ms: 0 },
          clock_ms_0: 60_000,
          clock_ms_1: 60_000,
        })
        .eq('id', competitive.id);
      if (error) throw error;

      for (const game of [casual, competitive]) {
        let version = game.version;
        for (const statePublic of [true, undefined]) {
          const saved = await db.rpc('save_game', {
            p_game_id: game.id,
            p_expected_version: version,
            p_state: state,
            p_status: 'playing',
            p_round: 0,
            p_moves: [{ seat: 0, move: { column: 3 } }],
            p_mover: 0,
            p_running_seat: 1,
            ...(statePublic !== undefined && { p_state_public: statePublic }),
          });
          if (saved.error) throw saved.error;
          version = saved.data?.version ?? -1;
          expect(await stored(game.id)).toBe(statePublic ?? false);
        }
      }
    });
  });
});
