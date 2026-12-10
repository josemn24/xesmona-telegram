// Runs against the local Supabase (`pnpm db:start`); skipped when it isn't configured (CI).
// `admin_metrics` (supabase/schemas/80_admin_metrics.sql, ADR 0020). The counts are global and
// the local database is shared, so every check compares the metrics before and after seeding
// games of known shape: only the difference is this suite's. Suites run one file at a time
// (vitest.config.ts), so nothing else writes in between.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xesmona/contracts';
import type { AdminMetrics } from '@xesmona/games/api';
import { signInitData } from '@xesmona/telegram-auth/testing';
import type { Bot } from 'grammy';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BOT_PLAYER_NAME } from '../games/model';
import { gamesApi } from '.';

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const {
  SUPABASE_URL: url,
  SUPABASE_SECRET_KEY: key,
  SUPABASE_PUBLISHABLE_KEY: publishableKey,
} = process.env;

const TOKEN = '123456:TEST-token_for-unit-tests';
const DAY = 24 * 60 * 60 * 1000;
// A language no real user has, so its count is this suite's alone.
const LANGUAGE = 'xx';
// Ids far from real Telegram ids, removed after the run.
const [U1, U2, U3, U4] = [9_000_000_201, 9_000_000_202, 9_000_000_203, 9_000_000_204];
const GROUP_A = -9_000_000_201;
const GROUP_B = -9_000_000_202;
const GROUP_C = -9_000_000_203;
const GROUP_D = -9_000_000_204;

const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

/** The Monday (UTC) of the ISO week of `iso`, as `YYYY-MM-DD`. */
function weekOf(iso: string): string {
  const date = new Date(iso);
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

type GameRow = Database['public']['Tables']['games']['Insert'];
interface Seed {
  game: Omit<GameRow, 'bot_id' | 'state' | 'created_by'>;
  players: [number | 'bot', number | 'bot'];
  /** Moves as [seat, days ago]. */
  moves: [0 | 1, number][];
}

describe.skipIf(!url || !key)('admin_metrics (local database)', () => {
  let db: SupabaseClient<Database>;
  let before: AdminMetrics;
  let after: AdminMetrics;
  const created: string[] = [];
  /** Days ago of every human move, with its user, to work out the weekly players. */
  const humanMoves: { user: number; at: string }[] = [];

  async function metrics(days: number): Promise<AdminMetrics> {
    const { data, error } = await db.rpc('admin_metrics', { p_days: days });
    if (error) throw new Error(error.message);
    return data as unknown as AdminMetrics;
  }

  async function seed({ game, players, moves }: Seed) {
    const { data, error } = await db
      .from('games')
      .insert({ ...game, bot_id: 'games', state: {}, created_by: U1 })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    created.push(data.id);
    const seats = players.map((player, seat) =>
      player === 'bot'
        ? { game_id: data.id, seat, kind: 'bot', display_name: BOT_PLAYER_NAME }
        : { game_id: data.id, seat, kind: 'human', telegram_user_id: player, display_name: 'P' },
    );
    const inserted = await db.from('game_players').insert(seats);
    if (inserted.error) throw new Error(inserted.error.message);
    if (moves.length === 0) return;
    const rows = moves.map(([seat, days], index) => ({
      game_id: data.id,
      version: index + 1,
      round: 0,
      seat,
      move: {},
      created_at: ago(days),
    }));
    const movesInserted = await db.from('game_moves').insert(rows);
    if (movesInserted.error) throw new Error(movesInserted.error.message);
    for (const row of rows) {
      const player = players[row.seat];
      if (player !== 'bot') humanMoves.push({ user: player, at: row.created_at });
    }
  }

  beforeAll(async () => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
    await cleanUp();
    before = await metrics(7);

    // Two new users in the period, one in the previous period and one before both.
    const users = await db.from('telegram_users').insert(
      [
        [U1, 1],
        [U2, 1],
        [U3, 10],
        [U4, 30],
      ].map(([id, days]) => ({
        id: id ?? 0,
        first_name: 'Admin test',
        language_code: LANGUAGE,
        created_at: ago(days ?? 0),
      })),
    );
    if (users.error) throw new Error(users.error.message);

    // In the period: a finished pvp game in a group, both seats moving.
    await seed({
      game: {
        game_type: 'tic-tac-toe',
        mode: 'pvp',
        status: 'finished',
        chat_id: GROUP_A,
        message_id: 1,
        created_at: ago(1),
      },
      players: [U1, U2],
      moves: [
        [0, 1],
        [1, 1],
      ],
    });
    // In the period: a vs-bot game in a private chat; the bot's move isn't a player.
    await seed({
      game: {
        game_type: 'four-in-a-row',
        mode: 'vs_bot',
        bot_level: 'easy',
        status: 'playing',
        chat_id: U3,
        message_id: 1,
        created_at: ago(2),
      },
      players: [U3, 'bot'],
      moves: [
        [0, 2],
        [1, 2],
      ],
    });
    // In the period: an `@bot` game, abandoned.
    await seed({
      game: {
        game_type: 'tic-tac-toe',
        mode: 'pvp',
        status: 'expired',
        inline_message_id: 'admin-metrics-test',
        created_at: ago(3),
      },
      players: [U1, U4],
      moves: [[1, 3]],
    });
    // In the period: an invitation nobody answered and one still open.
    for (const [status, messageId] of [
      ['expired', 2],
      ['waiting', 3],
    ] as const) {
      await seed({
        game: {
          game_type: 'tic-tac-toe',
          status,
          chat_id: GROUP_B,
          message_id: messageId,
          created_at: ago(1),
        },
        players: [U1, U2],
        moves: [],
      });
    }
    // In the period: a competitive game lost on time, with no moves.
    await seed({
      game: {
        game_type: 'four-in-a-row',
        mode: 'pvp',
        status: 'finished',
        result: 'win',
        winner_seat: 0,
        chat_id: GROUP_B,
        message_id: 4,
        time_control: { base_ms: 300000, increment_ms: 0 },
        clock_ms_0: 1000,
        clock_ms_1: 0,
        end_reason: 'flag',
        created_at: ago(1),
      },
      players: [U1, U2],
      moves: [],
    });
    // The previous period.
    await seed({
      game: {
        game_type: 'tic-tac-toe',
        mode: 'pvp',
        status: 'finished',
        chat_id: GROUP_C,
        message_id: 1,
        created_at: ago(10),
      },
      players: [U3, U4],
      moves: [[0, 10]],
    });
    // Before both periods.
    await seed({
      game: {
        game_type: 'tic-tac-toe',
        mode: 'pvp',
        status: 'finished',
        chat_id: GROUP_D,
        message_id: 1,
        created_at: ago(30),
      },
      players: [U3, U4],
      moves: [[1, 30]],
    });

    after = await metrics(7);
  });

  async function cleanUp() {
    await db.from('games').delete().in('id', created);
    await db.from('games').delete().in('chat_id', [GROUP_A, GROUP_B, GROUP_C, GROUP_D, U3]);
    await db.from('games').delete().eq('inline_message_id', 'admin-metrics-test');
    await db.from('telegram_users').delete().in('id', [U1, U2, U3, U4]);
  }
  afterAll(async () => {
    if (db) await cleanUp();
  });

  const delta = (pick: (m: AdminMetrics) => number) => pick(after) - pick(before);

  it('describes the period', () => {
    expect(after.period.days).toBe(7);
    const span = Date.parse(after.period.to) - Date.parse(after.period.from);
    expect(span).toBe(7 * DAY);
  });

  it('counts the totals of both periods', () => {
    const totals = (field: keyof AdminMetrics['totals']) => ({
      current: delta((m) => m.totals[field].current),
      previous: delta((m) => m.totals[field].previous),
    });
    // U1, U2, U3 and U4 moved in the period; only U3 in the previous one. The bot isn't counted.
    expect(totals('activePlayers')).toEqual({ current: 4, previous: 1 });
    // Groups with moves: A now, C before. B has games but no moves.
    expect(totals('activeGroups')).toEqual({ current: 1, previous: 1 });
    expect(totals('gamesStarted')).toEqual({ current: 4, previous: 1 });
    expect(totals('newUsers')).toEqual({ current: 2, previous: 1 });
  });

  it('splits started games by game and mode', () => {
    const count = (m: AdminMetrics, type: string, mode: 'pvp' | 'vsBot') =>
      m.byGame.find((g) => g.gameType === type)?.[mode] ?? 0;
    expect(delta((m) => count(m, 'tic-tac-toe', 'pvp'))).toBe(2);
    expect(delta((m) => count(m, 'tic-tac-toe', 'vsBot'))).toBe(0);
    expect(delta((m) => count(m, 'four-in-a-row', 'pvp'))).toBe(1);
    expect(delta((m) => count(m, 'four-in-a-row', 'vsBot'))).toBe(1);
  });

  it('tells where games start and at which bot level', () => {
    expect(delta((m) => m.origin.inline)).toBe(1);
    expect(delta((m) => m.origin.group)).toBe(2);
    expect(delta((m) => m.origin.private)).toBe(1);
    expect(delta((m) => m.botLevels.easy)).toBe(1);
    expect(delta((m) => m.botLevels.normal)).toBe(0);
    expect(delta((m) => m.botLevels.hard)).toBe(0);
  });

  it('follows command invitations', () => {
    expect(delta((m) => m.invitations.total)).toBe(5);
    expect(delta((m) => m.invitations.joined)).toBe(2);
    expect(delta((m) => m.invitations.vsBot)).toBe(1);
    expect(delta((m) => m.invitations.unanswered)).toBe(1);
    expect(delta((m) => m.invitations.waiting)).toBe(1);
  });

  it('counts how started games end, and competitive endings', () => {
    expect(delta((m) => m.completion.finished)).toBe(2);
    expect(delta((m) => m.completion.expired)).toBe(1);
    expect(delta((m) => m.completion.playing)).toBe(1);
    expect(delta((m) => m.competitive.flag)).toBe(1);
    expect(delta((m) => m.competitive.outcome)).toBe(0);
    expect(delta((m) => m.competitive.open)).toBe(0);
  });

  it('counts languages over all users', () => {
    const users = (m: AdminMetrics) => m.languages.find((l) => l.language === LANGUAGE)?.users ?? 0;
    expect(users(before)).toBe(0);
    expect(users(after)).toBe(4);
  });

  it('lists 12 weeks of players, empty weeks included', () => {
    const weeks = after.weeklyPlayers.map((w) => w.week);
    expect(weeks).toHaveLength(12);
    expect(weeks.at(-1)).toBe(weekOf(new Date().toISOString()));
    for (let i = 1; i < weeks.length; i++) {
      expect(Date.parse(weeks[i] ?? '') - Date.parse(weeks[i - 1] ?? '')).toBe(7 * DAY);
    }
    const expected = new Map<string, Set<number>>();
    for (const { user, at } of humanMoves) {
      const week = weekOf(at);
      expected.set(week, (expected.get(week) ?? new Set()).add(user));
    }
    for (const week of weeks) {
      const players = (m: AdminMetrics) =>
        m.weeklyPlayers.find((w) => w.week === week)?.players ?? 0;
      expect(delta(players), week).toBe(expected.get(week)?.size ?? 0);
    }
  });

  it('rejects periods out of range', async () => {
    for (const days of [0, 367]) {
      const { error } = await db.rpc('admin_metrics', { p_days: days });
      expect(error?.code).toBe('22023');
    }
    const { error } = await db.rpc('admin_metrics', {
      p_days: null as unknown as number,
    });
    expect(error?.code).toBe('22023');
  });

  it.skipIf(!publishableKey)('refuses the function to clients', async () => {
    const anon = createClient<Database>(url ?? '', publishableKey ?? '', {
      auth: { persistSession: false },
    });
    const { data, error } = await anon.rpc('admin_metrics', { p_days: 7 });
    expect(error).not.toBeNull();
    expect(data).toBeNull();
  });

  it('serves the metrics to an admin through the API', async () => {
    const app = gamesApi({} as Bot, { TOKEN, ADMIN_IDS: new Set([U1]) }, { db });
    const res = await app.request('/admin/metrics?days=7', {
      headers: {
        authorization: `tma ${signInitData({ user: { id: U1, first_name: 'Ada' } }, TOKEN)}`,
      },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as AdminMetrics;
    expect(body.period.days).toBe(7);
    expect(body.weeklyPlayers).toHaveLength(12);
  });
});
