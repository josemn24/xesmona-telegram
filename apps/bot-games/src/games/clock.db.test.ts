// Runs against the local Supabase (`pnpm db:start`, and the `db` job in CI); skipped when it
// isn't configured.
// The competitive mode's database (ADR 0019, supabase/schemas/70_competitive.sql): the time
// control, both kinds of lobby, the clock in `save_game`, flags, `clock_tick` and the outage
// compensation. Time moves by rewriting the stored timestamps with the service role, relative to
// their own values (the database's clock, not this machine's): no function takes a time from its
// caller. Run it without `pnpm dev` against the same database: its workers act on these games.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@xesmona/contracts';
import { other, type Seat } from '@xesmona/games';
import { caps, type State as CapsState } from '@xesmona/games/caps';
import { chess, stateAt, type State as ChessState } from '@xesmona/games/chess';
import { fleet, randomFleet, type State as FleetState } from '@xesmona/games/fleet';
import { fourInARow, type State } from '@xesmona/games/four-in-a-row';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  attachMessage,
  clockTick,
  createGame,
  findGame,
  flagGame,
  joinGame,
  readyGame,
  RefusedError,
  saveGame,
  setTimeControl as setGameTimeControl,
  turnStore,
  upsertUser,
} from './store';
import { tickClocks } from './clock';
import { applyTimeout, playTurn } from './turns';

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const {
  SUPABASE_URL: url,
  SUPABASE_SECRET_KEY: key,
  SUPABASE_PUBLISHABLE_KEY: publishableKey,
} = process.env;

type GameRow = Database['public']['Tables']['games']['Row'];

// Ids far from real Telegram ids, removed after the run.
const ADA = { id: 9_000_000_071, first_name: 'Ada' };
const BRUNO = { id: 9_000_000_072, first_name: 'Bruno' };
const GROUP_ID = -9_000_000_071;
const PRIVATE_ID = 9_000_000_071;

/** 5+3, as stored in `games.time_control`. */
const TIME_CONTROL = { base_ms: 300_000, increment_ms: 3_000 };
const BASE = TIME_CONTROL.base_ms;
const INCREMENT = TIME_CONTROL.increment_ms;
/** 5+3 where running out of time is a rule of the game, as Cap Football's (ADR 0024). */
const BONUS = 30_000;
const TIMEOUT_CONTROL = { ...TIME_CONTROL, timeout_bonus_ms: BONUS };
const COUNTDOWN_MS = 3_000;
const LOBBY_MS = 120_000;
/** Time that passes between two calls of a test: the clocks are checked within it. */
const SLACK_MS = 2_000;

const at = (time: string | null | undefined) => (time ? Date.parse(time) : Number.NaN);
const iso = (epochMs: number) => new Date(epochMs).toISOString();

describe.skipIf(!url || !key)('competitive mode (local database)', () => {
  // Created in a hook: `skipIf` still runs this callback, and createClient throws without a URL.
  let db: SupabaseClient<Database>;
  beforeAll(async () => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
    await upsertUser(db, ADA);
    await upsertUser(db, BRUNO);
  });
  const created: string[] = [];
  let messageId = 1;

  afterAll(async () => {
    await db.from('games').delete().in('id', created);
    await db.from('telegram_users').delete().in('id', [ADA.id, BRUNO.id]);
  });

  // A tick now, so no test compensates an outage by accident (a test that wants one makes it).
  // It also ends what earlier tests left on the clock.
  beforeEach(async () => {
    const { error } = await db.rpc('clock_tick');
    if (error) throw error;
  });

  async function row(id: string): Promise<GameRow> {
    const { data, error } = await db.from('games').select('*').eq('id', id).single();
    if (error) throw error;
    return data;
  }

  /** A function's row result, or null when it returned none (stale, nothing to do). */
  function result(data: GameRow | null): GameRow | null {
    return data?.id ? data : null;
  }

  /** Moves the game's timestamps by `deltaMs` (negative: into the past) from their stored value. */
  async function shift(
    id: string,
    deltas: Partial<Record<'clock_since' | 'lobby_deadline' | 'updated_at', number>>,
  ) {
    const current = await row(id);
    const update: Partial<GameRow> = {};
    for (const [field, delta] of Object.entries(deltas) as [keyof typeof deltas, number][]) {
      update[field] = iso(at(current[field]) + delta);
    }
    const { error } = await db.from('games').update(update).eq('id', id);
    if (error) throw error;
  }

  /** Moves the last tick into the past, as if the server had been away for `ms`. */
  async function outage(ms: number) {
    const { data, error } = await db.from('clock_heartbeat').select('last_tick_at').single();
    if (error) throw error;
    const moved = await db
      .from('clock_heartbeat')
      .update({ last_tick_at: iso(at(data.last_tick_at) - ms) })
      .eq('id', true);
    if (moved.error) throw moved.error;
  }

  /** An invitation posted with a command in `chatId`. */
  async function invitation({
    chatId = GROUP_ID,
    type = 'four-in-a-row',
  }: { chatId?: number; type?: string } = {}): Promise<GameRow> {
    const state =
      type === 'fleet'
        ? fleet.initialState(0)
        : type === 'caps'
          ? caps.initialState(0)
          : type === 'chess'
            ? chess.initialState(0)
            : fourInARow.initialState(0);
    const game = await createGame(db, {
      statePublic: false,
      botId: 'games',
      gameType: type,
      createdBy: ADA.id,
      status: 'waiting',
      state,
      players: [{ seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' }],
    });
    if (!game) throw new Error('no game');
    created.push(game.id);
    await attachMessage(db, game.id, chatId, messageId++);
    return row(game.id);
  }

  async function setTimeControl(game: GameRow, user = ADA.id, timeControl: Json = TIME_CONTROL) {
    const { data, error } = await db.rpc('set_time_control', {
      p_game_id: game.id,
      p_expected_version: game.version,
      p_user_id: user,
      p_time_control: timeControl,
    });
    if (error) throw error;
    return result(data);
  }

  async function competitive(options: { chatId?: number; type?: string; timeControl?: Json } = {}) {
    const game = await setTimeControl(await invitation(options), ADA.id, options.timeControl);
    if (!game) throw new Error('not competitive');
    return game;
  }

  async function join(game: GameRow, status: 'lobby' | 'playing' = 'lobby') {
    const { data, error } = await db.rpc('join_game', {
      p_game_id: game.id,
      p_expected_version: game.version,
      p_telegram_user_id: BRUNO.id,
      p_display_name: 'Bruno',
      p_state: game.state,
      p_status: status,
    });
    if (error) throw error;
    const joined = result(data);
    if (!joined) throw new Error('stale join');
    return joined;
  }

  function ready(game: GameRow, seat: Seat, running: Seat | null = 0) {
    return db.rpc('ready_game', {
      p_game_id: game.id,
      p_seat: seat,
      ...(running !== null && { p_running_seat: running }),
    });
  }

  /** A Four in a row game whose clocks started (seat 0's runs) when its countdown ended now. */
  async function started(timeControl: Json = TIME_CONTROL): Promise<GameRow> {
    const lobby = await join(await competitive({ timeControl }));
    await ready(lobby, 0);
    const { error } = await ready(lobby, 1);
    if (error) throw error;
    await shift(lobby.id, { clock_since: -COUNTDOWN_MS });
    return row(lobby.id);
  }

  /** The seat to move drops a disc in `column`; the clock then runs for `running`. */
  function play(
    game: GameRow,
    column = 3,
    {
      running,
      mover,
      finish = false,
      delay,
    }: { running?: Seat | null; mover?: Seat | null; finish?: boolean; delay?: number } = {},
  ) {
    const state = game.state as unknown as State;
    const seat = state.turn;
    const next = fourInARow.applyMove(state, seat, column);
    if (!next.ok) throw new Error(next.reason);
    const runningSeat = running === undefined ? other(seat) : running;
    const moverSeat = mover === undefined ? seat : mover;
    return db.rpc('save_game', {
      p_game_id: game.id,
      p_expected_version: game.version,
      p_state: next.state as unknown as Json,
      p_status: finish ? 'finished' : 'playing',
      p_round: 0,
      p_moves: [{ seat, move: fourInARow.encodeMove(column) }],
      ...(finish && { p_result: 'win', p_winner_seat: seat }),
      ...(moverSeat !== null && { p_mover: moverSeat }),
      ...(runningSeat !== null && !finish && { p_running_seat: runningSeat }),
      ...(delay !== undefined && { p_clock_delay_ms: delay }),
    });
  }

  /**
   * `seat` ran out of time (ADR 0024). The state is the game's own: the database stores what the
   * server computes and never reads it.
   */
  function timeOut(
    game: GameRow,
    {
      seat = 0,
      running = 0,
      delay = 1_860,
      finish = false,
    }: { seat?: Seat; running?: Seat; delay?: number; finish?: boolean } = {},
  ) {
    return db.rpc('timeout_competitive_game', {
      p_game_id: game.id,
      p_expected_version: game.version,
      p_seat: seat,
      p_state: game.state,
      p_status: finish ? 'finished' : 'playing',
      ...(finish && { p_result: 'win', p_winner_seat: other(seat) }),
      p_running_seat: running,
      p_clock_delay_ms: delay,
      p_state_public: true,
    });
  }

  async function movesWithSeat(id: string) {
    const { data, error } = await db
      .from('game_moves')
      .select('version, seat, move')
      .eq('game_id', id)
      .order('version');
    if (error) throw error;
    return data;
  }

  /** `seat` places a fleet in Sink the Fleet's setup; the clock would then run for `running`. */
  function placeFleet(game: GameRow, seat: Seat, running: Seat) {
    const state = game.state as unknown as FleetState;
    const move = { fleet: randomFleet(Math.random) };
    const next = fleet.applyMove(state, seat, move);
    if (!next.ok) throw new Error(next.reason);
    return db.rpc('save_game', {
      p_game_id: game.id,
      p_expected_version: game.version,
      p_state: next.state as unknown as Json,
      p_status: 'playing',
      p_round: 0,
      p_moves: [{ seat, move: fleet.encodeMove(move) }],
      p_mover: seat,
      p_running_seat: running,
    });
  }

  async function movesOf(id: string) {
    const { data, error } = await db.from('game_moves').select('version').eq('game_id', id);
    if (error) throw error;
    return data;
  }

  async function render(id: string) {
    const { data } = await db.from('message_renders').select('*').eq('game_id', id).maybeSingle();
    return data;
  }

  async function notice(id: string) {
    const { data } = await db.from('game_notices').select('*').eq('game_id', id).maybeSingle();
    return data;
  }

  describe('casual games', () => {
    it('join without a time control ignores the lobby status', async () => {
      const game = await join(await invitation(), 'lobby');
      expect(game).toMatchObject({
        status: 'playing',
        time_control: null,
        clock_ms_0: null,
        clock_ms_1: null,
        lobby_ready: null,
        lobby_deadline: null,
      });
    });

    it('saves as before, whatever the heartbeat says', async () => {
      const game = await join(await invitation());
      await outage(60_000);
      const { data, error } = await play(game, 3, { mover: null, running: null });
      expect(error).toBeNull();
      expect(result(data)).toMatchObject({ version: game.version + 1, end_reason: null });
    });
  });

  describe('time control', () => {
    it('lets the creator make a waiting group invitation competitive and casual again', async () => {
      const game = await invitation();
      const set = await setTimeControl(game);
      expect(set).toMatchObject({ version: game.version + 1, time_control: TIME_CONTROL });
      const cleared = set && (await setTimeControl(set, ADA.id, null));
      expect(cleared).toMatchObject({ version: game.version + 2, time_control: null });
    });

    it('refuses anyone but the creator, a stale version, a private chat and a started game', async () => {
      const game = await invitation();
      expect(await setTimeControl(game, BRUNO.id)).toBeNull();
      expect(await setTimeControl({ ...game, version: game.version + 1 })).toBeNull();
      expect(await setTimeControl(await invitation({ chatId: PRIVATE_ID }))).toBeNull();
      expect(await setTimeControl(await join(await invitation()))).toBeNull();
    });

    it('keeps a competitive game out of inline messages and malformed time controls', async () => {
      const inlineGame = await createGame(db, {
        statePublic: false,
        botId: 'games',
        gameType: fourInARow.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'pvp',
        state: fourInARow.initialState(0),
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'human', telegramUserId: BRUNO.id, displayName: 'Bruno' },
        ],
        inlineMessageId: `competitive-test-${Date.now()}`,
      });
      if (!inlineGame) throw new Error('no game');
      created.push(inlineGame.id);
      const inline = await db
        .from('games')
        .update({ time_control: TIME_CONTROL })
        .eq('id', inlineGame.id);
      expect(inline.error?.message).toContain('games_time_control_not_inline');

      const game = await invitation();
      const malformed = await db
        .from('games')
        .update({ time_control: { base_ms: 'five', increment_ms: 3000 } })
        .eq('id', game.id);
      expect(malformed.error?.message).toContain('games_time_control_shape');
    });

    it('plays vs the bot without a clock', async () => {
      const game = await competitive();
      const { data, error } = await db.rpc('start_vs_bot', {
        p_game_id: game.id,
        p_expected_version: game.version,
        p_bot_level: 'easy',
        p_bot_name: 'Bot',
        p_state: game.state,
      });
      expect(error).toBeNull();
      expect(result(data)).toMatchObject({ mode: 'vs_bot', status: 'playing', time_control: null });
    });
  });

  describe('ready lobby', () => {
    it('opens on join: both clocks at the base, nobody ready, 2 minutes', async () => {
      const game = await join(await competitive());
      expect(game).toMatchObject({
        status: 'lobby',
        clock_ms_0: BASE,
        clock_ms_1: BASE,
        clock_seat: null,
        lobby_ready: [],
      });
      expect(at(game.lobby_deadline) - at(game.updated_at)).toBe(LOBBY_MS);
    });

    it('starts when both are ready, the first clock 3 s ahead', async () => {
      const lobby = await join(await competitive());
      const first = await ready(lobby, 1);
      expect(first.data).toMatchObject({
        status: 'lobby',
        lobby_ready: [1],
        version: lobby.version + 1,
      });
      const again = await ready(lobby, 1);
      expect(again.data).toMatchObject({ lobby_ready: [1], version: lobby.version + 1 });

      const both = await ready(lobby, 0, 0);
      expect(both.data).toMatchObject({
        status: 'playing',
        lobby_ready: [0, 1],
        lobby_deadline: null,
        clock_seat: 0,
        version: lobby.version + 2,
      });
      expect(at(both.data?.clock_since) - at(both.data?.updated_at)).toBe(COUNTDOWN_MS);
    });

    it('refuses Ready outside a ready lobby and after its deadline', async () => {
      const casual = await join(await invitation());
      expect((await ready(casual, 0)).error?.code).toBe('XC002');

      const lobby = await join(await competitive());
      await shift(lobby.id, { lobby_deadline: -LOBBY_MS - 1_000 });
      expect((await ready(lobby, 0)).error?.code).toBe('XC002');
    });

    it('needs the running seat to start', async () => {
      const lobby = await join(await competitive());
      await ready(lobby, 0);
      expect((await ready(lobby, 1, null)).error?.code).toBe('XC004');
    });

    it('is cancelled by the tick past its deadline, keeping who was ready', async () => {
      const lobby = await join(await competitive());
      await ready(lobby, 1);
      await shift(lobby.id, { lobby_deadline: -LOBBY_MS - 1_000 });
      const { data, error } = await db.rpc('clock_tick');
      expect(error).toBeNull();
      expect(data).toMatchObject({ cancelled: expect.any(Number) });
      expect(await row(lobby.id)).toMatchObject({
        status: 'expired',
        end_reason: 'cancelled',
        result: null,
        lobby_ready: [1],
        lobby_deadline: null,
        version: lobby.version + 2,
      });
    });
  });

  describe('clock', () => {
    it('refuses a move during the start countdown', async () => {
      const lobby = await join(await competitive());
      await ready(lobby, 0);
      await ready(lobby, 1);
      const game = await row(lobby.id);
      expect((await play(game)).error?.code).toBe('XC001');
    });

    it('charges the mover the time it took, adds the increment and starts the other clock', async () => {
      const game = await started();
      await shift(game.id, { clock_since: -10_000 });
      const { data, error } = await play(await row(game.id));
      expect(error).toBeNull();
      const saved = result(data);
      expect(saved).toMatchObject({ clock_seat: 1, clock_ms_1: BASE, end_reason: null });
      expect(saved?.clock_ms_0).toBeLessThanOrEqual(BASE - 10_000 + INCREMENT);
      expect(saved?.clock_ms_0).toBeGreaterThan(BASE - 10_000 + INCREMENT - SLACK_MS);
      expect(at(saved?.clock_since)).toBe(at(saved?.updated_at));
    });

    it('keeps the mover running on an extra turn', async () => {
      const game = await started();
      const { data } = await play(game, 3, { running: 0 });
      expect(result(data)).toMatchObject({ clock_seat: 0 });
      expect(result(data)?.clock_ms_0).toBeGreaterThan(BASE);
    });

    it('flags a move that arrives after the time ran out, without saving it', async () => {
      const game = await started();
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      const { data, error } = await play(await row(game.id));
      expect(error).toBeNull();
      expect(result(data)).toMatchObject({
        status: 'finished',
        result: 'win',
        winner_seat: 1,
        end_reason: 'flag',
        clock_ms_0: 0,
        clock_ms_1: BASE,
        clock_seat: null,
        clock_since: null,
        version: game.version + 1,
        state: game.state,
      });
      expect(await movesOf(game.id)).toEqual([]);
    });

    it('stops the clock when the game ends', async () => {
      const game = await started();
      const { data } = await play(game, 3, { finish: true });
      expect(result(data)).toMatchObject({
        status: 'finished',
        end_reason: 'outcome',
        clock_seat: null,
        clock_since: null,
      });
    });

    it('refuses a rematch and a save without its mover', async () => {
      const game = await started();
      expect((await play(game, 3, { mover: null })).error?.code).toBe('XC004');
      const rematch = await db.rpc('save_game', {
        p_game_id: game.id,
        p_expected_version: game.version,
        p_state: game.state,
        p_status: 'playing',
        p_round: 1,
        p_moves: [],
      });
      expect(rematch.error?.code).toBe('XC003');
    });
  });

  describe('setup lobby (Sink the Fleet)', () => {
    async function setupLobby() {
      const game = await join(await competitive({ type: 'fleet' }), 'playing');
      // The join's own render, so the test sees only what the fleets queue.
      await db.from('message_renders').delete().eq('game_id', game.id);
      return game;
    }

    it('starts no clock with the first fleet, and the turn clock 3 s ahead with the second', async () => {
      const lobby = await setupLobby();
      expect(lobby).toMatchObject({ status: 'playing', lobby_ready: [], clock_seat: null });

      // The game now waits on seat 0 only, but seat 0 hasn't placed its fleet yet.
      const first = result((await placeFleet(lobby, 1, 0)).data);
      expect(first).toMatchObject({
        lobby_ready: [1],
        clock_seat: null,
        lobby_deadline: lobby.lobby_deadline,
      });
      expect(await render(lobby.id)).toBeNull();

      if (!first) throw new Error('stale');
      const second = await placeFleet(first, 0, 0);
      expect(second.error).toBeNull();
      const playing = result(second.data);
      expect(playing).toMatchObject({ lobby_ready: [0, 1], lobby_deadline: null, clock_seat: 0 });
      expect(at(playing?.clock_since) - at(playing?.updated_at)).toBe(COUNTDOWN_MS);
      expect(await render(lobby.id)).not.toBeNull();
    });

    it('refuses a fleet past the deadline and is cancelled by the tick', async () => {
      const lobby = await setupLobby();
      const first = result((await placeFleet(lobby, 1, 0)).data);
      if (!first) throw new Error('stale');
      await shift(lobby.id, { lobby_deadline: -LOBBY_MS - 1_000 });
      // Not stale: a fleet is a simultaneous move, and a stale one would be retried (ADR 0014).
      const late = await placeFleet(first, 0, 0);
      expect(late.error?.code).toBe('XC002');

      await db.rpc('clock_tick');
      expect(await row(lobby.id)).toMatchObject({
        status: 'expired',
        end_reason: 'cancelled',
        lobby_ready: [1],
      });
    });
  });

  describe('flags', () => {
    it('flag_game acts only once the clock is at zero', async () => {
      const game = await started();
      expect(result((await db.rpc('flag_game', { p_game_id: game.id })).data)).toBeNull();
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      const flagged = result((await db.rpc('flag_game', { p_game_id: game.id })).data);
      expect(flagged).toMatchObject({ status: 'finished', end_reason: 'flag', winner_seat: 1 });
      expect(result((await db.rpc('flag_game', { p_game_id: game.id })).data)).toBeNull();
    });

    it('ends the game once when a late move and a flag arrive together', async () => {
      const game = await started();
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      const current = await row(game.id);
      await Promise.all([play(current), db.rpc('flag_game', { p_game_id: game.id })]);
      expect(await row(game.id)).toMatchObject({
        status: 'finished',
        end_reason: 'flag',
        version: game.version + 1,
      });
      expect(await movesOf(game.id)).toEqual([]);
    });

    it('clock_tick flags a game nobody looks at', async () => {
      const game = await started();
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      const { data } = await db.rpc('clock_tick');
      expect((data as { flagged: number } | null)?.flagged).toBeGreaterThanOrEqual(1);
      expect(await row(game.id)).toMatchObject({ status: 'finished', end_reason: 'flag' });
    });
  });

  describe('outages', () => {
    it('moves running clocks and lobby deadlines forward by the gap and flags nobody', async () => {
      const game = await started();
      // 5 s left when the server went away for a minute: without compensation, a loss on time.
      await shift(game.id, { clock_since: -(BASE - 5_000) - 60_000 });
      const before = await row(game.id);
      const lobby = await join(await competitive());
      await outage(60_000);

      const { data, error } = await db.rpc('clock_tick');
      expect(error).toBeNull();
      expect((data as { shifted: number } | null)?.shifted).toBeGreaterThanOrEqual(2);
      const after = await row(game.id);
      expect(after).toMatchObject({ status: 'playing', version: before.version + 1 });
      // The gap minus the 1 s tick period, give or take the time the test took.
      const moved = at(after.clock_since) - at(before.clock_since);
      expect(moved).toBeGreaterThan(59_000 - SLACK_MS);
      expect(moved).toBeLessThanOrEqual(59_000 + SLACK_MS);
      const lobbyAfter = await row(lobby.id);
      expect(at(lobbyAfter.lobby_deadline) - at(lobby.lobby_deadline)).toBeGreaterThan(
        59_000 - SLACK_MS,
      );
    });

    it('compensates before a move, which is stale once and then charged only real time', async () => {
      const game = await started();
      // The clock ran through the minute the server was away.
      await shift(game.id, { clock_since: -60_000 });
      await outage(60_000);
      const stale = await play(game);
      expect(stale.error).toBeNull();
      expect(result(stale.data)).toBeNull();

      const { data } = await play(await row(game.id));
      const saved = result(data);
      expect(saved?.clock_ms_0).toBeGreaterThan(BASE + INCREMENT - SLACK_MS);
    });
  });

  it('expire_games records why a competitive invitation ended, and nothing for casual ones', async () => {
    const competitiveGame = await competitive();
    const casual = await invitation();
    await shift(competitiveGame.id, { updated_at: -25 * 60 * 60_000 });
    await shift(casual.id, { updated_at: -25 * 60 * 60_000 });
    const { error } = await db.rpc('expire_games');
    expect(error).toBeNull();
    expect(await row(competitiveGame.id)).toMatchObject({
      status: 'expired',
      end_reason: 'expired',
    });
    expect(await row(casual.id)).toMatchObject({ status: 'expired', end_reason: null });
  });

  it('schedules a lobby notice right away, and none once the clock runs', async () => {
    const lobby = await join(await competitive());
    // Checked at once: a running `pnpm dev` would claim the row within seconds.
    const due = await notice(lobby.id);
    expect(due).toMatchObject({ version: lobby.version, is_lobby: true, is_start: true });
    expect(at(due?.not_before)).toBeLessThanOrEqual(at(lobby.updated_at));

    await ready(lobby, 0);
    await ready(lobby, 1);
    // The end of the lobby makes the row due now, for the worker to delete the live notice.
    expect(await notice(lobby.id)).toMatchObject({ version: lobby.version + 2, is_lobby: false });

    await db.from('game_notices').delete().eq('game_id', lobby.id);
    await shift(lobby.id, { clock_since: -COUNTDOWN_MS });
    const { error } = await play(await row(lobby.id));
    expect(error).toBeNull();
    expect(await notice(lobby.id)).toBeNull();
  });

  it('reads the clock as the Mini App does (game_clock)', async () => {
    const select = async (id: string) => {
      const { data, error } = await db
        .from('games')
        .select('clock:game_clock')
        .eq('id', id)
        .single();
      if (error) throw error;
      return (data as unknown as { clock: unknown }).clock;
    };
    const casual = await invitation();
    expect(await select(casual.id)).toBeNull();

    const invited = await competitive();
    expect(await select(invited.id)).toEqual({
      timeControl: { baseMs: BASE, incrementMs: INCREMENT },
      ms: [BASE, BASE],
      runningSeat: null,
      since: null,
      pause: null,
      lobby: null,
      endReason: null,
    });

    const lobby = await join(invited);
    expect(await select(lobby.id)).toMatchObject({
      lobby: { ready: [], deadline: at(lobby.lobby_deadline) },
    });

    const game = await started();
    expect(await select(game.id)).toMatchObject({
      runningSeat: 0,
      since: at(game.clock_since),
      pause: 'start',
      lobby: null,
    });

    const timed = await started(TIMEOUT_CONTROL);
    expect(await select(timed.id)).toMatchObject({
      timeControl: { baseMs: BASE, incrementMs: INCREMENT, timeoutBonusMs: BONUS },
    });
    const replay = result((await play(timed, 3, { delay: 2_500 })).data);
    expect(replay && (await select(replay.id))).toMatchObject({ pause: 'replay' });
  });

  describe('replays and timeouts (ADR 0024)', () => {
    it('accepts a timeout bonus in the time control, and only a whole, bounded one', async () => {
      const game = await invitation();
      expect(await setTimeControl(game, ADA.id, TIMEOUT_CONTROL)).toMatchObject({
        time_control: TIMEOUT_CONTROL,
      });
      for (const bonus of ['30s', -1, 600_001, 1.5]) {
        const { error } = await db
          .from('games')
          .update({ time_control: { ...TIME_CONTROL, timeout_bonus_ms: bonus } })
          .eq('id', game.id);
        expect(error?.message, String(bonus)).toContain('games_time_control_shape');
      }
    });

    it('starts the next clock once the replay is over, and refuses a move before', async () => {
      const game = await started();
      const { data, error } = await play(game, 3, { delay: 4_000 });
      expect(error).toBeNull();
      const saved = result(data);
      expect(saved).toMatchObject({ clock_seat: 1, clock_ms_1: BASE, clock_pause: 'replay' });
      expect(at(saved?.clock_since) - at(saved?.updated_at)).toBe(4_000);
      expect((await play(await row(game.id))).error?.code).toBe('XC001');

      await shift(game.id, { clock_since: -4_000 });
      const next = result((await play(await row(game.id))).data);
      expect(next).toMatchObject({ clock_seat: 0, clock_pause: null });
      // Seat 1 is charged from the end of the replay only.
      expect(next?.clock_ms_1).toBeGreaterThan(BASE + INCREMENT - SLACK_MS);
    });

    it('marks the start countdown, and no pause after a move without a delay', async () => {
      const lobby = await join(await competitive());
      await ready(lobby, 0);
      expect(result((await ready(lobby, 1)).data)).toMatchObject({ clock_pause: 'start' });
      await shift(lobby.id, { clock_since: -COUNTDOWN_MS });
      expect(result((await play(await row(lobby.id))).data)).toMatchObject({ clock_pause: null });
    });

    it('refuses a delay outside 0–15 s', async () => {
      const game = await started();
      expect((await play(game, 3, { delay: 15_001 })).error?.code).toBe('XC004');
      expect((await play(game, 3, { delay: -1 })).error?.code).toBe('XC004');
    });

    it('moves a delayed clock forward after an outage too', async () => {
      const game = await started();
      const delayed = result((await play(game, 3, { delay: 10_000 })).data);
      await outage(30_000);
      await db.rpc('clock_tick');
      const moved = at((await row(game.id)).clock_since) - at(delayed?.clock_since);
      expect(moved).toBeGreaterThan(29_000 - SLACK_MS);
    });

    it('raises time_up for a late move where a timeout is a rule, saving nothing', async () => {
      const game = await started(TIMEOUT_CONTROL);
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      const late = await row(game.id);
      expect((await play(late)).error?.code).toBe('XC005');
      expect(await row(game.id)).toMatchObject({ status: 'playing', version: late.version });
      expect(await movesOf(game.id)).toEqual([]);
    });

    it('applies a timeout once the clock is at zero: both clocks gain the bonus', async () => {
      const game = await started(TIMEOUT_CONTROL);
      expect(result((await timeOut(game)).data)).toBeNull();
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      const late = await row(game.id);
      expect(result((await timeOut(late, { seat: 1, running: 1 })).data)).toBeNull();

      const { data, error } = await timeOut(late, { running: 0, delay: 1_860 });
      expect(error).toBeNull();
      const saved = result(data);
      expect(saved).toMatchObject({
        status: 'playing',
        version: late.version + 1,
        clock_ms_0: BONUS,
        clock_ms_1: BASE + BONUS,
        clock_seat: 0,
        clock_pause: 'replay',
        end_reason: null,
        state_public: true,
      });
      expect(at(saved?.clock_since) - at(saved?.updated_at)).toBe(1_860);
      expect(await movesWithSeat(game.id)).toEqual([
        { version: late.version + 1, seat: 0, move: { timeout: true } },
      ]);
      // A second call on the same version changes nothing: one timeout per zero.
      expect(result((await timeOut(late)).data)).toBeNull();
    });

    it('finishes the game on a timeout that decides it', async () => {
      const game = await started(TIMEOUT_CONTROL);
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      const { data } = await timeOut(await row(game.id), { finish: true });
      expect(result(data)).toMatchObject({
        status: 'finished',
        result: 'win',
        winner_seat: 1,
        end_reason: 'flag',
        clock_ms_0: 0,
        clock_ms_1: BASE,
        clock_seat: null,
        clock_since: null,
        clock_pause: null,
      });
    });

    it('applies no timeout to a game that loses on time, and refuses a bad call', async () => {
      const game = await started();
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      expect(result((await timeOut(await row(game.id))).data)).toBeNull();
      const timed = await started(TIMEOUT_CONTROL);
      expect((await timeOut(timed, { delay: 20_000 })).error?.code).toBe('XC004');
    });

    it('leaves a timeout to the server in flag_game and clock_tick', async () => {
      const timed = await started(TIMEOUT_CONTROL);
      const plain = await started();
      await shift(timed.id, { clock_since: -(BASE + 1_000) });
      await shift(plain.id, { clock_since: -(BASE + 1_000) });
      expect(result((await db.rpc('flag_game', { p_game_id: timed.id })).data)).toBeNull();

      const { data, error } = await db.rpc('clock_tick');
      expect(error).toBeNull();
      const tick = data as { flagged: number; timeouts_due: string[] } | null;
      expect(tick?.timeouts_due).toContain(timed.id);
      expect(tick?.timeouts_due).not.toContain(plain.id);
      expect(await row(timed.id)).toMatchObject({ status: 'playing', version: timed.version });
      expect(await row(plain.id)).toMatchObject({ status: 'finished', end_reason: 'flag' });
    });
  });

  // The server's side of the same functions: the store's mapping and refusals, and turns.
  describe('store and turns', () => {
    const TC = { baseMs: BASE, incrementMs: INCREMENT };

    async function load<S = State>(id: string, type = 'four-in-a-row') {
      const game = await findGame<S>(db, type, id);
      if (!game) throw new Error('no game');
      return game;
    }

    /** What `promise` was refused with, or undefined if it wasn't. */
    function refusal(promise: Promise<unknown>) {
      return promise.then(
        () => undefined,
        (error: unknown) => {
          if (error instanceof RefusedError) return error.code;
          throw error;
        },
      );
    }

    async function gameClock(id: string) {
      const { data, error } = await db
        .from('games')
        .select('clock:game_clock')
        .eq('id', id)
        .single();
      if (error) throw error;
      return (data as unknown as { clock: unknown }).clock;
    }

    it('maps the clock as game_clock builds it, in every state', async () => {
      const oneReady = await join(await competitive());
      await ready(oneReady, 1);
      const flagged = await started();
      await shift(flagged.id, { clock_since: -(BASE + 1_000) });
      await db.rpc('flag_game', { p_game_id: flagged.id });
      const cancelled = await join(await competitive());
      await shift(cancelled.id, { lobby_deadline: -LOBBY_MS - 1_000 });
      await db.rpc('clock_tick');

      const games = [
        await invitation(),
        await competitive(),
        await join(await competitive()),
        oneReady,
        await join(await competitive({ type: 'fleet' }), 'playing'),
        await started(),
        flagged,
        cancelled,
      ];
      for (const game of games) {
        const loaded = await load(game.id, game.game_type);
        expect(loaded.clock, game.id).toEqual(await gameClock(game.id));
      }
      // The states were reached.
      expect((await load(flagged.id)).clock?.endReason).toBe('flag');
      expect((await load(cancelled.id)).clock?.endReason).toBe('cancelled');
    });

    it('switches an invitation between competitive and casual, only for its creator', async () => {
      const game = await load((await invitation()).id);
      expect(game.clock).toBeNull();
      expect(await setGameTimeControl(db, game, BRUNO.id, TC)).toBeUndefined();
      const on = await setGameTimeControl(db, game, ADA.id, TC);
      expect(on?.clock).toEqual({
        timeControl: TC,
        ms: [BASE, BASE],
        runningSeat: null,
        since: null,
        pause: null,
        lobby: null,
        endReason: null,
      });
      const off = on && (await setGameTimeControl(db, on, ADA.id, null));
      expect(off).toMatchObject({ status: 'waiting', clock: null });
    });

    it('joins either lobby, and starts a ready lobby once both are ready', async () => {
      const invited = await load((await competitive()).id);
      const lobby = await joinGame(db, invited, BRUNO, invited.state, false, 'lobby');
      if (!lobby) throw new Error('stale join');
      expect(lobby).toMatchObject({ status: 'lobby', clock: { lobby: { ready: [] } } });

      const fleetInvited = await load<FleetState>(
        (await competitive({ type: 'fleet' })).id,
        'fleet',
      );
      expect(
        await joinGame(db, fleetInvited, BRUNO, fleetInvited.state, false, 'playing'),
      ).toMatchObject({
        status: 'playing',
        clock: { runningSeat: null, lobby: { ready: [] } },
      });

      const one = await readyGame(db, lobby, 1, 0);
      expect(one.clock?.lobby?.ready).toEqual([1]);
      const both = await readyGame(db, one, 0, 0);
      expect(both).toMatchObject({ status: 'playing', clock: { runningSeat: 0, lobby: null } });
      // `since` is the database's clock: the same machine's, give or take the test's own time.
      expect((both.clock?.since ?? 0) - Date.now()).toBeGreaterThan(COUNTDOWN_MS - SLACK_MS);
      expect(await refusal(readyGame(db, both, 0, 0))).toBe('not_in_lobby');
    });

    it('plays a competitive turn: the countdown, the clock and a late move', async () => {
      const lobby = await join(await competitive());
      await ready(lobby, 0);
      await ready(lobby, 1);
      const counting = await load(lobby.id);
      expect(await playTurn(turnStore(db), fourInARow, counting, 0, { column: 3 })).toEqual({
        ok: false,
        error: 'not_started',
      });

      await shift(lobby.id, { clock_since: -COUNTDOWN_MS });
      const moved = await playTurn(turnStore(db), fourInARow, await load(lobby.id), 0, {
        column: 3,
      });
      if (!moved.ok) throw new Error(moved.error);
      expect(moved.game.clock?.runningSeat).toBe(1);
      expect(moved.game.clock?.ms[0]).toBeGreaterThan(BASE + INCREMENT - SLACK_MS);

      await shift(lobby.id, { clock_since: -(BASE + 1_000) });
      const late = await playTurn(turnStore(db), fourInARow, await load(lobby.id), 1, {
        column: 3,
      });
      expect(late).toMatchObject({
        ok: false,
        error: 'flagged',
        game: {
          status: 'finished',
          winnerSeat: 0,
          clock: { endReason: 'flag', runningSeat: null, ms: [expect.any(Number), 0] },
        },
      });
      expect(await movesOf(lobby.id)).toHaveLength(1);
    });

    it("plays Sink the Fleet's setup lobby through turns", async () => {
      const place = (game: Awaited<ReturnType<typeof load<FleetState>>>, seat: Seat) =>
        playTurn(
          turnStore(db),
          fleet,
          game,
          seat,
          fleet.encodeMove({ fleet: randomFleet(Math.random) }),
        );

      const lobby = await join(await competitive({ type: 'fleet' }), 'playing');
      const first = await place(await load<FleetState>(lobby.id, 'fleet'), 1);
      if (!first.ok) throw new Error(first.error);
      expect(first.game.clock).toMatchObject({ runningSeat: null, lobby: { ready: [1] } });
      const second = await place(first.game, 0);
      if (!second.ok) throw new Error(second.error);
      expect(second.game.clock).toMatchObject({ runningSeat: 0, lobby: null });

      const late = await join(await competitive({ type: 'fleet' }), 'playing');
      await shift(late.id, { lobby_deadline: -LOBBY_MS - 1_000 });
      expect(await place(await load<FleetState>(late.id, 'fleet'), 0)).toEqual({
        ok: false,
        error: 'not_in_lobby',
      });
    });

    it('refuses a rematch of a competitive game', async () => {
      const game = await started();
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      const over = await flagGame(db, await load(game.id));
      if (!over) throw new Error('not flagged');
      const rematch = saveGame(db, over, {
        statePublic: false,
        state: fourInARow.initialState(1),
        status: 'playing',
        round: 1,
        moves: [],
      });
      expect(await refusal(rematch)).toBe('no_rematch');
    });

    it('flags only at zero, and ticks', async () => {
      const game = await load((await started()).id);
      expect(await flagGame(db, game)).toBeUndefined();
      await shift(game.id, { clock_since: -(BASE + 1_000) });
      expect(await flagGame(db, game)).toMatchObject({
        status: 'finished',
        winnerSeat: 1,
        clock: { endReason: 'flag' },
      });
      expect(await clockTick(db)).toEqual({
        flagged: expect.any(Number),
        cancelled: expect.any(Number),
        shifted: expect.any(Number),
        timeoutsDue: expect.any(Array),
      });
    });
  });

  it.skipIf(!publishableKey)('refuses the functions to clients', async () => {
    const anon = createClient<Database>(url ?? '', publishableKey ?? '', {
      auth: { persistSession: false },
    });
    const game = await started();
    const calls = await Promise.all([
      anon.rpc('set_time_control', {
        p_game_id: game.id,
        p_expected_version: game.version,
        p_user_id: ADA.id,
      }),
      anon.rpc('ready_game', { p_game_id: game.id, p_seat: 0 }),
      anon.rpc('flag_game', { p_game_id: game.id }),
      anon.rpc('clock_tick'),
      anon.rpc('compensate_clock_gap'),
      anon.rpc('join_game', {
        p_game_id: game.id,
        p_expected_version: game.version,
        p_telegram_user_id: BRUNO.id,
        p_display_name: 'Bruno',
        p_state: game.state,
      }),
      anon.rpc('save_game', {
        p_game_id: game.id,
        p_expected_version: game.version,
        p_state: game.state,
        p_status: 'playing',
        p_round: 0,
      }),
    ]);
    for (const call of calls) expect(call.error).not.toBeNull();
    const clock = await anon.from('clock_heartbeat').select('*');
    expect(clock.data ?? []).toEqual([]);
  });

  // The server's side of ADR 0024 on a real Cap Football game: the replay delay of a shot, and
  // timeouts from a late shot, a flag, two calls at once and the tick.
  describe('Cap Football timeouts (server)', () => {
    const engineFor = (type: string) => (type === 'caps' ? caps : undefined);

    async function load(id: string) {
      const game = await findGame<CapsState>(db, 'caps', id);
      if (!game) throw new Error('no game');
      return game;
    }

    /** A competitive round past its formation setup, seat 0 to kick off with its clock running. */
    async function kickedOff() {
      const lobby = await join(
        await competitive({ type: 'caps', timeControl: TIMEOUT_CONTROL }),
        'playing',
      );
      for (const seat of [0, 1] as const) {
        const turn = await playTurn(turnStore(db), caps, await load(lobby.id), seat, {
          formation: 'diamond',
        });
        if (!turn.ok) throw new Error(turn.error);
      }
      await shift(lobby.id, { clock_since: -COUNTDOWN_MS });
      return load(lobby.id);
    }

    async function outOfTime(id: string) {
      await shift(id, { clock_since: -(BASE + 1_000) });
      return load(id);
    }

    it('maps the timeout bonus as game_clock does', async () => {
      const game = await kickedOff();
      expect(game.clock?.timeControl).toEqual({
        baseMs: BASE,
        incrementMs: INCREMENT,
        timeoutBonusMs: BONUS,
      });
      expect(game.clock?.pause).toBe('start');
    });

    it("starts the next clock once the shot's replay is over", async () => {
      const game = await kickedOff();
      const turn = await playTurn(turnStore(db), caps, game, 0, { cap: 4, dx: 0, dy: -400 });
      if (!turn.ok) throw new Error(turn.error);
      const saved = await row(game.id);
      const delay = caps.clockDelayMs(turn.game.state);
      expect(delay).toBeGreaterThan(0);
      expect(at(saved.clock_since) - at(saved.updated_at)).toBe(delay);
      expect(turn.game.clock).toMatchObject({ runningSeat: 1, pause: 'replay' });
      // Seat 1 can't shoot before the replay ends.
      const early = await playTurn(turnStore(db), caps, turn.game, 1, { cap: 4, dx: 0, dy: 400 });
      expect(early).toMatchObject({ ok: false, error: 'not_started' });
    });

    it('applies the timeout for a late shot, which is not saved', async () => {
      const late = await outOfTime((await kickedOff()).id);
      const turn = await playTurn(turnStore(db), caps, late, 0, { cap: 4, dx: 0, dy: -400 });
      expect(turn).toMatchObject({ ok: false, error: 'timed_out' });
      if (turn.ok || turn.error !== 'timed_out') throw new Error('not timed out');
      expect(turn.game.state).toMatchObject({ score: [0, 1], timeouts: [0, 1], turn: 0, shots: 0 });
      expect(turn.game.state.last).toMatchObject({ seat: 0, timeout: true });
      expect(turn.game).toMatchObject({ status: 'playing', version: late.version + 1 });
      expect(turn.game.clock).toMatchObject({
        ms: [BONUS, BASE + BONUS],
        runningSeat: 0,
        pause: 'replay',
      });
      const saved = await row(late.id);
      expect(at(saved.clock_since) - at(saved.updated_at)).toBe(caps.clockDelayMs(turn.game.state));
      const history = await movesWithSeat(late.id);
      expect(history.at(-1)).toEqual({
        version: late.version + 1,
        seat: 0,
        move: { timeout: true },
      });
    });

    it('applies one timeout when two calls arrive together', async () => {
      const late = await outOfTime((await kickedOff()).id);
      const results = await Promise.all([
        applyTimeout(turnStore(db), caps, late),
        applyTimeout(turnStore(db), caps, late),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await row(late.id)).toMatchObject({ version: late.version + 1 });
      expect((await load(late.id)).state.score).toEqual([0, 1]);
    });

    it('does nothing while time is left', async () => {
      const game = await kickedOff();
      expect(await applyTimeout(turnStore(db), caps, game)).toBeUndefined();
      expect(await row(game.id)).toMatchObject({ version: game.version });
    });

    it('lets the tick apply a timeout with nobody looking', async () => {
      const late = await outOfTime((await kickedOff()).id);
      const report = await tickClocks(db, engineFor);
      expect(report.timedOut).toBeGreaterThanOrEqual(1);
      expect(await load(late.id)).toMatchObject({
        status: 'playing',
        version: late.version + 1,
        state: { score: [0, 1] },
      });
    });

    it('leaves timeouts past its time budget to the next tick', async () => {
      const late = await outOfTime((await kickedOff()).id);
      // A spent budget: the tick applies nothing, and the next one picks the timeout up.
      const spent = await tickClocks(db, engineFor, console, { budgetMs: 0 });
      expect(spent.timedOut).toBe(0);
      expect(await row(late.id)).toMatchObject({ version: late.version });
      expect((await tickClocks(db, engineFor)).timedOut).toBeGreaterThanOrEqual(1);
      expect(await row(late.id)).toMatchObject({ version: late.version + 1 });
    });

    it('finishes the match with a timeout goal that decides it', async () => {
      const game = await kickedOff();
      // Seat 1 already has a goal: seat 0 running out gives it the second.
      const scored = { ...game.state, score: [0, 1] as [number, number] };
      const { error } = await db
        .from('games')
        .update({ state: scored as unknown as Json })
        .eq('id', game.id);
      if (error) throw error;
      const late = await outOfTime(game.id);
      const done = await applyTimeout(turnStore(db), caps, late);
      expect(done).toMatchObject({
        status: 'finished',
        result: 'win',
        winnerSeat: 1,
        clock: { endReason: 'flag', runningSeat: null, ms: [0, BASE] },
        state: { score: [0, 2], timeouts: [0, 1] },
      });
    });
  });

  // Chess ends a game on time through the same path, with no time added (ADR 0026).
  describe('Chess timeouts (server)', () => {
    const CONTROL = { ...TIME_CONTROL, timeout_bonus_ms: 0 };
    const engineFor = (type: string) => (type === 'chess' ? chess : undefined);
    /** White has a queen and Black only its king: White can lose no more than its time. */
    const BARE_KING = stateAt('4k3/8/8/8/8/8/8/Q3K3 w - - 0 40');
    const MOVE = { from: 'e2', to: 'e4' };

    async function load(id: string) {
      const game = await findGame<ChessState>(db, 'chess', id);
      if (!game) throw new Error('no game');
      return game;
    }

    /** A competitive game at `state` with seat 0, White, to move and its clock running. */
    async function running(state = chess.initialState(0)) {
      const lobby = await join(await competitive({ type: 'chess', timeControl: CONTROL }));
      await ready(lobby, 0);
      const { error } = await ready(lobby, 1);
      if (error) throw error;
      const update = await db
        .from('games')
        .update({ state: state as unknown as Json })
        .eq('id', lobby.id);
      if (update.error) throw update.error;
      await shift(lobby.id, { clock_since: -COUNTDOWN_MS });
      return load(lobby.id);
    }

    async function outOfTime(state?: ChessState) {
      const { id } = await running(state);
      await shift(id, { clock_since: -(BASE + 1_000) });
      return load(id);
    }

    it('loses on time, with the clocks stopped and no time added', async () => {
      const late = await outOfTime();
      expect(await applyTimeout(turnStore(db), chess, late)).toMatchObject({
        status: 'finished',
        result: 'win',
        winnerSeat: 1,
        state: { end: { reason: 'timeout', winner: 1 } },
        clock: { endReason: 'flag', runningSeat: null, ms: [0, BASE] },
      });
      expect((await movesWithSeat(late.id)).at(-1)?.move).toEqual({ timeout: true });
    });

    it("draws for a late move when the other player can't give mate", async () => {
      const late = await outOfTime(BARE_KING);
      const turn = await playTurn(turnStore(db), chess, late, 0, { from: 'a1', to: 'a8' });
      expect(turn).toMatchObject({
        ok: false,
        error: 'timed_out',
        game: {
          status: 'finished',
          result: 'draw',
          winnerSeat: null,
          state: { fen: BARE_KING.fen, end: { reason: 'timeout', winner: null } },
          clock: { endReason: 'flag', runningSeat: null },
        },
      });
    });

    it('lets the tick end both kinds, once', async () => {
      const lost = await outOfTime();
      const drawn = await outOfTime(BARE_KING);
      expect((await tickClocks(db, engineFor)).timedOut).toBeGreaterThanOrEqual(2);
      expect(await row(lost.id)).toMatchObject({ result: 'win', winner_seat: 1 });
      expect(await row(drawn.id)).toMatchObject({ result: 'draw', end_reason: 'flag' });
      await tickClocks(db, engineFor);
      expect((await row(drawn.id)).version).toBe(drawn.version + 1);
    });

    it('does nothing while time is left', async () => {
      const game = await running();
      expect(await applyTimeout(turnStore(db), chess, game)).toBeUndefined();
      expect((await row(game.id)).version).toBe(game.version);
    });

    it('charges a draw offer to the player who moves, and accepting it stops the clocks', async () => {
      const game = await running();
      await shift(game.id, { clock_since: -10_000 });
      const offer = await playTurn(turnStore(db), chess, await load(game.id), 0, {
        ...MOVE,
        offerDraw: true,
      });
      if (!offer.ok) throw new Error(offer.error);
      const { ms, runningSeat, pause } = offer.game.clock!;
      expect(ms[0]).toBeLessThanOrEqual(BASE - 10_000 + INCREMENT);
      expect(ms[0]).toBeGreaterThan(BASE - 10_000 + INCREMENT - SLACK_MS);
      expect({ other: ms[1], runningSeat, pause }).toEqual({
        other: BASE,
        runningSeat: 1,
        pause: null,
      });
      const agreed = await playTurn(turnStore(db), chess, offer.game, 1, { action: 'acceptDraw' });
      expect(agreed).toMatchObject({
        ok: true,
        game: { result: 'draw', clock: { endReason: 'outcome', runningSeat: null } },
      });
    });

    it("resigns during the other player's turn, stopping the clocks", async () => {
      const game = await running();
      expect(await playTurn(turnStore(db), chess, game, 1, { action: 'resign' })).toMatchObject({
        ok: true,
        game: {
          status: 'finished',
          winnerSeat: 0,
          clock: { endReason: 'outcome', runningSeat: null, since: null, ms: [BASE, BASE] },
        },
      });
    });

    it('needs a result on time, and a draw only where the rule allows it', async () => {
      const end = (id: string, result: 'draw' | null) =>
        db.from('games').update({ status: 'finished', end_reason: 'flag', result }).eq('id', id);
      const chessGame = await running();
      expect((await end(chessGame.id, null)).error?.message).toContain('games_flag_has_result');
      expect((await end(chessGame.id, 'draw')).error).toBeNull();
      const plain = await started();
      expect((await end(plain.id, 'draw')).error?.message).toContain('games_flag_has_result');
    });
  });
});
