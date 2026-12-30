// Runs against the local Supabase (`pnpm db:start`); skipped when it isn't configured (CI).
// The games API end to end with signed initData (ADR 0007, ADR 0009).
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xesmona/contracts';
import {
  SERVER_TIME_HEADER,
  type GameLookup,
  type GameSnapshot,
  type SessionResponse,
} from '@xesmona/games/api';
import {
  fleet,
  randomFleet,
  shipCells,
  type FleetView,
  type Ship,
  type State as FleetState,
} from '@xesmona/games/fleet';
import { fourInARow, type State } from '@xesmona/games/four-in-a-row';
import { capGolf, type State as GolfState } from '@xesmona/games/cap-golf';
import { capSumo, type State as SumoState } from '@xesmona/games/cap-sumo';
import { chess, stateAt, type State as ChessState } from '@xesmona/games/chess';
import { fiveInARow, type State as FiveState } from '@xesmona/games/five-in-a-row';
import { caps, initialState as capsRound, type State as CapsState } from '@xesmona/games/caps';
import type { TimeControl } from '@xesmona/games/clock';
import { ticTacToe } from '@xesmona/games/tic-tac-toe';
import { wallRace, walls, type State as WallsState } from '@xesmona/games/walls';
import { signInitData } from '@xesmona/telegram-auth/testing';
import type { Bot } from 'grammy';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BOT_PLAYER_NAME, type Game, type NewPlayer } from '../games/model';
import { nextRound } from '../games/turns';
import {
  attachMessage,
  clockTick,
  createGame,
  findGame,
  joinGame,
  readyGame,
  setTimeControl,
  upsertUser,
  saveGame,
} from '../games/store';
import { loadPresence } from '../notices/store';
import { gamesApi } from '.';

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;

const TOKEN = '123456:TEST-token_for-unit-tests';
const MINIAPP_URL = 'https://t.me/test_bot/games';
// Ids far from real Telegram ids, removed after the run.
const ADA = { id: 9_000_000_031, first_name: 'Ada' };
const BEN = { id: 9_000_000_032, first_name: 'Ben' };
const CY = { id: 9_000_000_033, first_name: 'Cy' };

describe.skipIf(!url || !key)('games API (local database)', () => {
  // Created in a hook: `skipIf` still runs this callback, and createClient throws without a URL.
  let db: SupabaseClient<Database>;
  beforeAll(() => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
  });
  // The API never calls Telegram: the database queues a finished game's message for the worker.
  const bot = {} as Bot;
  let app: ReturnType<typeof gamesApi>;
  beforeAll(() => {
    app = gamesApi(
      bot,
      { TOKEN, MINIAPP_URL },
      {
        db,
        realtime: {
          supabaseUrl: url ?? '',
          publishableKey: 'sb_publishable_test',
          jwtSecret: 'test-secret-with-at-least-32-characters!',
        },
      },
    );
  });
  const created: string[] = [];
  /** The game's pending chat message render, if any. */
  async function queued(gameId: string) {
    const { data, error } = await db.from('message_renders').select().eq('game_id', gameId);
    if (error) throw new Error(error.message);
    return data;
  }

  const auth = (user: { id: number; first_name: string }, authDate?: Date) => ({
    authorization: `tma ${signInitData({ user, ...(authDate && { authDate }) }, TOKEN)}`,
  });
  const move = (gameId: string, user: typeof ADA, body: unknown) =>
    app.request(`/four-in-a-row/${gameId}/moves`, {
      method: 'POST',
      headers: { ...auth(user), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  async function newGame(players: NewPlayer[], extra: { botLevel?: 'easy' } = {}) {
    const game = await createGame<State>(db, {
      statePublic: false,
      botId: 'games',
      gameType: fourInARow.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: extra.botLevel ? 'vs_bot' : 'pvp',
      ...extra,
      state: fourInARow.initialState(0),
      players,
    });
    if (!game) throw new Error('no game');
    created.push(game.id);
    return game;
  }
  const pvp = () =>
    newGame([
      { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
      { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
    ]);

  beforeAll(async () => {
    for (const user of [ADA, BEN, CY]) await upsertUser(db, user);
  });
  afterAll(async () => {
    await db.from('games').delete().in('id', created);
    await db.from('telegram_users').delete().in('id', [ADA.id, BEN.id, CY.id]);
  });

  describe('initData', () => {
    it('opens a session with a Realtime token for the verified user', async () => {
      const res = await app.request('/session', { method: 'POST', headers: auth(ADA) });
      expect(res.status).toBe(200);
      const body = (await res.json()) as SessionResponse;
      expect(body.publishableKey).toBe('sb_publishable_test');
      const claims = JSON.parse(
        Buffer.from(body.token.split('.')[1] ?? '', 'base64url').toString(),
      ) as Record<string, unknown>;
      expect(claims).toMatchObject({ sub: String(ADA.id), role: 'authenticated' });
    });

    it('rejects missing, forged and expired initData', async () => {
      const post = (headers: Record<string, string>) =>
        app.request('/session', { method: 'POST', headers });
      expect((await post({})).status).toBe(401);
      const forged = `tma ${signInitData({ user: ADA }, '999:other')}`;
      expect(await (await post({ authorization: forged })).json()).toEqual({
        code: 'invalid_hash',
      });
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      expect(await (await post(auth(ADA, twoDaysAgo))).json()).toEqual({ code: 'expired' });
    });
  });

  it('saves one Cap Football shot per version and returns its replay to the rival', async () => {
    const game = await createGame<CapsState>(db, {
      statePublic: true,
      botId: 'games',
      gameType: caps.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'pvp',
      // A placed round: the setup is covered in caps/handlers.db.test.ts.
      state: capsRound(0),
      players: [
        { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
        { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
      ],
    });
    if (!game) throw Error('no game');
    created.push(game.id);
    const url = `/caps/${game.id}`;
    const send = (user: typeof ADA, cap = 3, dx = 300) =>
      app.request(url + '/moves', {
        method: 'POST',
        headers: { ...auth(user), 'content-type': 'application/json' },
        body: JSON.stringify({ version: game.version, move: { cap, dx, dy: -340 } }),
      });
    expect((await send(CY)).status).toBe(403);
    expect((await send(ADA, 5)).status).toBe(422);
    expect((await send(ADA, 3, 400)).status).toBe(422);
    const attempts = await Promise.all([send(ADA), send(ADA)]);
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
    const get = async (user: typeof ADA) =>
      (await app.request(url, { headers: auth(user) })).json() as Promise<GameSnapshot<CapsState>>;
    const rival = await get(BEN);
    expect(rival).toMatchObject({
      you: 1,
      version: game.version + 1,
      state: {
        turn: 1,
        shots: 1,
        last: { seat: 0, cap: 3, before: { caps: game.state.caps, ball: game.state.ball } },
      },
    });
    expect(await get(CY)).toMatchObject({ you: null, state: rival.state });
    const { data } = await db.from('game_moves').select('move').eq('game_id', game.id);
    expect(data).toEqual([{ move: { cap: 3, dx: 300, dy: -340 } }]);
  });

  it('plays Cap Sumo until a player has no caps left, and keeps the caps that are out', async () => {
    const lone = [{ x: 300, y: 400 }, null, null, null];
    const game = await createGame<SumoState>(db, {
      statePublic: false,
      botId: 'games',
      gameType: capSumo.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'pvp',
      state: { ...capSumo.initialState(0), caps: [...lone, { x: 300, y: 40 }, null, null, null] },
      players: [
        { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
        { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
      ],
    });
    if (!game) throw Error('no game');
    created.push(game.id);
    let { version } = game;
    const send = async (user: typeof ADA, shot: { cap: number; dx: number; dy: number }) => {
      const res = await app.request(`/cap-sumo/${game.id}/moves`, {
        method: 'POST',
        headers: { ...auth(user), 'content-type': 'application/json' },
        body: JSON.stringify({ version, move: shot }),
      });
      if (res.ok) version++;
      return res;
    };
    expect((await send(CY, { cap: 0, dx: 0, dy: -500 })).status).toBe(403);
    // A cap that is out, one that doesn't exist and too much power.
    for (const move of [
      { cap: 1, dx: 0, dy: -500 },
      { cap: 4, dx: 0, dy: -500 },
      { cap: 0, dx: 0, dy: -1001 },
    ])
      expect((await send(ADA, move)).status).toBe(422);
    expect((await send(ADA, { cap: 0, dx: 0, dy: -800 })).status).toBe(200);
    expect((await send(BEN, { cap: 0, dx: 40, dy: 0 })).status).toBe(200);
    const last = await send(ADA, { cap: 0, dx: 0, dy: -1000 });
    expect(last.status).toBe(200);
    expect(await last.json()).toMatchObject({
      status: 'finished',
      result: 'win',
      winnerSeat: 0,
      state: { shots: 3, caps: [{}, null, null, null, null, null, null, null] },
    });
    const rival = await app.request(`/cap-sumo/${game.id}`, { headers: auth(BEN) });
    expect(await rival.json()).toMatchObject({ you: 1, winnerSeat: 0, state: { turn: 1 } });
  });

  it('plays chess with a promotion, refusing what the rules do not allow', async () => {
    const game = await createGame<ChessState>(db, {
      statePublic: false,
      botId: 'games',
      gameType: chess.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'pvp',
      state: stateAt('6k1/P4ppp/8/8/8/8/8/K7 b - - 0 1'),
      players: [
        { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
        { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
      ],
    });
    if (!game) throw Error('no game');
    created.push(game.id);
    let { version } = game;
    const send = async (user: typeof ADA, move: Record<string, unknown>) => {
      const res = await app.request(`/chess/${game.id}/moves`, {
        method: 'POST',
        headers: { ...auth(user), 'content-type': 'application/json' },
        body: JSON.stringify({ version, move }),
      });
      if (res.ok) version++;
      return res;
    };
    expect((await send(CY, { from: 'h7', to: 'h6' })).status).toBe(403);
    // Ben has Black, and it is his turn.
    expect((await send(BEN, { from: 'h7', to: 'h4' })).status).toBe(422);
    expect((await send(BEN, { action: 'acceptDraw' })).status).toBe(422);
    expect((await send(BEN, { from: 'f7', to: 'f5' })).status).toBe(200);
    expect((await send(ADA, { from: 'a7', to: 'a8' })).status).toBe(422);
    expect((await send(ADA, { from: 'a7', to: 'a8', promotion: 'q' })).status).toBe(200);
    // The king has f7: only a check, so the game goes on.
    expect((await send(BEN, { from: 'g8', to: 'f7' })).status).toBe(200);
    const seen = await app.request(`/chess/${game.id}`, { headers: auth(CY) });
    expect(await seen.json()).toMatchObject({
      you: null,
      status: 'playing',
      state: { fen: 'Q7/5kpp/8/5p2/8/8/8/K7 w - - 1 3', last: { from: 'g8', to: 'f7' } },
    });
    const { data } = await db
      .from('game_moves')
      .select('move')
      .eq('game_id', game.id)
      .order('version');
    expect(data).toEqual([
      { move: { from: 'f7', to: 'f5' } },
      { move: { from: 'a7', to: 'a8', promotion: 'q' } },
      { move: { from: 'g8', to: 'f7' } },
    ]);
  });

  describe('ending a chess game without a move on the board', () => {
    const START = { from: 'e2', to: 'e4' };
    const start = async () => {
      const game = await createGame<ChessState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: chess.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'pvp',
        state: chess.initialState(0),
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
        ],
      });
      if (!game) throw Error('no game');
      created.push(game.id);
      return game;
    };
    const send = (id: string, user: typeof ADA, body: Record<string, unknown>) =>
      app.request(`/chess/${id}/moves`, {
        method: 'POST',
        headers: { ...auth(user), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    it('agrees a draw offered with a move', async () => {
      const { id, version } = await start();
      const offer = await send(id, ADA, { version, move: { ...START, offerDraw: true } });
      expect(await offer.json()).toMatchObject({ status: 'playing', state: { offer: 0 } });
      const accept = { action: 'acceptDraw' };
      expect((await send(id, ADA, { version: version + 1, move: accept })).status).toBe(409);
      const agreed = await send(id, BEN, { version: version + 1, move: accept });
      expect(await agreed.json()).toMatchObject({
        status: 'finished',
        result: 'draw',
        winnerSeat: null,
        state: { end: { reason: 'agreement' } },
      });
    });

    it('resigns on an old version, during the other player’s turn', async () => {
      const { id, version } = await start();
      await send(id, ADA, { version, round: 0, move: START });
      // Ada resigns on Ben's turn, without having seen her own move saved.
      const resigned = await send(id, ADA, { version, round: 0, move: { action: 'resign' } });
      expect(await resigned.json()).toMatchObject({
        status: 'finished',
        result: 'win',
        winnerSeat: 1,
        version: version + 2,
      });
      const late = await send(id, BEN, { version: version + 2, move: { from: 'e7', to: 'e5' } });
      expect(await late.json()).toEqual({ code: 'not_playing' });
    });

    it('keeps a resignation sent at the same moment as the other player’s move', async () => {
      const { id, version } = await start();
      const [move, resigned] = await Promise.all([
        send(id, ADA, { version, round: 0, move: START }),
        send(id, BEN, { version, round: 0, move: { action: 'resign' } }),
      ]);
      expect(resigned.status).toBe(200);
      expect([200, 409]).toContain(move.status);
      const { state, ...game } = (await findGame<ChessState>(db, chess.type, id))!;
      expect(game).toMatchObject({ status: 'finished', winnerSeat: 0 });
      expect(state.end).toEqual({ reason: 'resignation', winner: 0 });
    });

    it('does not resign the rematch from a page still on the round before', async () => {
      const game = await start();
      const { error } = await db.from('games').update({ round: 1 }).eq('id', game.id);
      expect(error).toBeNull();
      const move = { action: 'resign' };
      const late = await send(game.id, ADA, { version: game.version, round: 0, move });
      expect(late.status).toBe(409);
      expect(await late.json()).toEqual({ code: 'stale' });
      expect((await findGame(db, chess.type, game.id))?.status).toBe('playing');
    });
  });

  it.each(['normal', 'hard'] as const)(
    'plays chess vs the bot on %s: its reply, resigning, and the rematch it starts',
    async (botLevel) => {
      const game = await createGame<ChessState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: chess.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'vs_bot',
        botLevel,
        state: chess.initialState(0),
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'bot', displayName: BOT_PLAYER_NAME },
        ],
      });
      if (!game) throw Error('no game');
      created.push(game.id);
      const send = async (move: object) => {
        const { version, round } = (await findGame(db, chess.type, game.id))!;
        const res = await app.request(`/chess/${game.id}/moves`, {
          method: 'POST',
          headers: { ...auth(ADA), 'content-type': 'application/json' },
          body: JSON.stringify({ version, round, move }),
        });
        expect(res.status).toBe(200);
        return res.json();
      };
      expect(await send({ from: 'e2', to: 'e4' })).toMatchObject({
        version: game.version + 2,
        status: 'playing',
        state: { turn: 0 },
      });
      // The bot doesn't answer a resignation.
      expect(await send({ action: 'resign' })).toMatchObject({
        version: game.version + 3,
        status: 'finished',
        winnerSeat: 1,
      });
      const over = (await findGame<ChessState>(db, chess.type, game.id))!;
      const rematch = await saveGame(db, over, nextRound(chess, over));
      expect(rematch).toMatchObject({ status: 'playing', round: 1, state: { white: 1, turn: 0 } });
      const { data } = await db
        .from('game_moves')
        .select('seat')
        .eq('game_id', game.id)
        .order('version');
      expect(data?.map((m) => m.seat)).toEqual([0, 1, 0, 1]);
    },
  );

  describe('five in a row', () => {
    const start = async (extra: { botLevel?: 'easy' | 'normal' | 'hard' }, stones: number[]) => {
      const game = await createGame<FiveState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: fiveInARow.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: extra.botLevel ? 'vs_bot' : 'pvp',
        ...extra,
        state: { stones, turn: stones.length % 2 === 0 ? 0 : 1 },
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          extra.botLevel
            ? { seat: 1, kind: 'bot', displayName: BOT_PLAYER_NAME }
            : { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
        ],
      });
      if (!game) throw Error('no game');
      created.push(game.id);
      return game;
    };
    const send = async (id: string, user: typeof ADA, move: unknown) => {
      const { version, round } = (await findGame(db, fiveInARow.type, id))!;
      return app.request(`/five-in-a-row/${id}/moves`, {
        method: 'POST',
        headers: { ...auth(user), 'content-type': 'application/json' },
        body: JSON.stringify({ version, round, move }),
      });
    };

    it('is played to a win, refusing what the rules do not allow', async () => {
      // Ada has four across the top.
      const { id } = await start({}, [0, 22, 1, 24, 2, 26, 3]);
      expect((await send(id, CY, { cell: 60 })).status).toBe(403);
      expect((await send(id, ADA, { cell: 4 })).status).toBe(409);
      expect((await send(id, BEN, { cell: 0 })).status).toBe(422);
      expect((await send(id, BEN, { cell: 121 })).status).toBe(422);
      expect((await send(id, BEN, { cell: 28 })).status).toBe(200);
      const won = await send(id, ADA, { cell: 4 });
      expect(await won.json()).toMatchObject({ status: 'finished', result: 'win', winnerSeat: 0 });
      const { data } = await db
        .from('game_moves')
        .select('move')
        .eq('game_id', id)
        .order('version');
      expect(data).toEqual([{ move: { cell: 28 } }, { move: { cell: 4 } }]);
    });

    it.each(['easy', 'normal', 'hard'] as const)(
      'saves the reply of the bot on %s, and it starts the rematch',
      async (botLevel) => {
        const { id, version } = await start({ botLevel }, []);
        const res = await send(id, ADA, { cell: 60 });
        expect(await res.json()).toMatchObject({
          version: version + 2,
          status: 'playing',
          state: { turn: 0, stones: [60, expect.any(Number)] },
        });
        const game = (await findGame<FiveState>(db, fiveInARow.type, id))!;
        const rematch = nextRound(fiveInARow, { ...game, status: 'finished' });
        expect(rematch.state).toMatchObject({ turn: 0, stones: [expect.any(Number)] });
      },
    );
  });

  it('saves a Cap Sumo shot with the bot’s reply, and no reply once the match is over', async () => {
    const start = async (caps: SumoState['caps']) => {
      const game = await createGame<SumoState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: capSumo.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'vs_bot',
        botLevel: 'normal',
        state: { ...capSumo.initialState(0), caps },
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'bot', displayName: BOT_PLAYER_NAME },
        ],
      });
      if (!game) throw Error('no game');
      created.push(game.id);
      return game.id;
    };
    const shoot = async (id: string) => {
      const res = await app.request(`/cap-sumo/${id}/moves`, {
        method: 'POST',
        headers: { ...auth(ADA), 'content-type': 'application/json' },
        body: JSON.stringify({ version: 0, move: { cap: 0, dx: 0, dy: -1000 } }),
      });
      expect(res.status).toBe(200);
      const { data } = await db.from('game_moves').select('seat').eq('game_id', id);
      return { snapshot: await res.json(), seats: data?.map((m) => m.seat).sort() };
    };
    const open = await shoot(await start(capSumo.initialState(0).caps));
    expect(open.snapshot).toMatchObject({ version: 2, state: { shots: 2, last: { seat: 1 } } });
    expect(open.seats).toEqual([0, 1]);
    const lone = [{ x: 300, y: 140 }, null, null, null, { x: 300, y: 40 }, null, null, null];
    const won = await shoot(await start(lone));
    expect(won.snapshot).toMatchObject({ status: 'finished', winnerSeat: 0, state: { shots: 1 } });
    expect(won.seats).toEqual([0]);
  });

  it('plays Cap Golf to the end, with the last shot of whoever didn’t start', async () => {
    // Ada started, and her cap and her ball are in line with the first hole.
    const game = await createGame<GolfState>(db, {
      statePublic: false,
      botId: 'games',
      gameType: capGolf.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'pvp',
      state: {
        ...capGolf.initialState(0),
        hole: 0,
        pieces: [
          { x: 300, y: 330 },
          { x: 500, y: 900 },
          { x: 300, y: 270 },
          { x: 500, y: 700 },
        ],
      },
      players: [
        { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
        { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
      ],
    });
    if (!game) throw Error('no game');
    created.push(game.id);
    let { version } = game;
    const send = async (user: typeof ADA, move: object) => {
      const res = await app.request(`/cap-golf/${game.id}/moves`, {
        method: 'POST',
        headers: { ...auth(user), 'content-type': 'application/json' },
        body: JSON.stringify({ version, move }),
      });
      if (res.ok) version++;
      return res;
    };
    expect((await send(CY, { dx: 0, dy: -500 })).status).toBe(403);
    // Too much power, and a cap to choose, which this game doesn't have.
    for (const move of [
      { dx: 0, dy: -1001 },
      { cap: 0, dx: 0, dy: -500 },
    ])
      expect((await send(ADA, move)).status).toBe(422);
    const holed = await send(ADA, { dx: 0, dy: -500 });
    expect(await holed.json()).toMatchObject({
      status: 'playing',
      state: { turn: 1, shots: 1, pieces: [{}, {}, null, {}] },
    });
    expect((await send(ADA, { dx: 0, dy: -500 })).status).toBeGreaterThanOrEqual(400);
    expect(await (await send(BEN, { dx: 40, dy: 0 })).json()).toMatchObject({
      status: 'finished',
      result: 'win',
      winnerSeat: 0,
      state: { shots: 2, last: { seat: 1, dx: 40, dy: 0 } },
    });
  });

  it('saves a Cap Golf shot with the bot’s reply, and none once the match is over', async () => {
    /** Ada, vs bot, shoots `dy` straight up from `state`, and who shot in what is saved. */
    const shoot = async (state: Partial<GolfState>, dy: number) => {
      const game = await createGame<GolfState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: capGolf.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'vs_bot',
        botLevel: 'normal',
        state: { ...capGolf.initialState(0), hole: 0, ...state },
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'bot', displayName: BOT_PLAYER_NAME },
        ],
      });
      if (!game) throw Error('no game');
      created.push(game.id);
      const res = await app.request(`/cap-golf/${game.id}/moves`, {
        method: 'POST',
        headers: { ...auth(ADA), 'content-type': 'application/json' },
        body: JSON.stringify({ version: 0, move: { dx: 0, dy } }),
      });
      expect(res.status).toBe(200);
      const { data } = await db.from('game_moves').select('seat').eq('game_id', game.id);
      return { snapshot: await res.json(), seats: data?.map((m) => m.seat).sort() };
    };
    const open = await shoot({}, -100);
    expect(open.snapshot).toMatchObject({
      status: 'playing',
      state: { shots: 2, turn: 0, last: { seat: 1 } },
    });
    expect(open.seats).toEqual([0, 1]);

    // Ada's cap and ball are in line with the hole, and the bot's are too far to hole in one.
    const pieces: GolfState['pieces'] = [
      { x: 300, y: 330 },
      { x: 500, y: 900 },
      { x: 300, y: 270 },
      { x: 560, y: 960 },
    ];
    // She started, so the bot has one last shot, in the same save.
    const answered = await shoot({ pieces }, -500);
    expect(answered.snapshot).toMatchObject({
      status: 'finished',
      winnerSeat: 0,
      state: { shots: 2, last: { seat: 1 } },
    });
    expect(answered.seats).toEqual([0, 1]);
    // The bot started, so her ball ends the match.
    const won = await shoot({ pieces, starting: 1, shots: 1 }, -500);
    expect(won.snapshot).toMatchObject({
      status: 'finished',
      winnerSeat: 0,
      state: { shots: 2, last: { seat: 0 } },
    });
    expect(won.seats).toEqual([0]);
  });

  describe('moves', () => {
    it('returns the snapshot with the caller seat, read only for outsiders', async () => {
      const game = await pvp();
      const get = async (user: typeof ADA) =>
        (await (
          await app.request(`/four-in-a-row/${game.id}`, { headers: auth(user) })
        ).json()) as GameSnapshot<State>;
      expect((await get(BEN)).you).toBe(1);
      expect((await get(CY)).you).toBeNull();
      const missing = await app.request('/four-in-a-row/not-a-uuid', { headers: auth(ADA) });
      expect(missing.status).toBe(404);
    });

    it('refuses outsiders, stale versions, wrong turns and illegal columns', async () => {
      const game = await pvp();
      expect((await move(game.id, CY, { version: 0, move: { column: 3 } })).status).toBe(403);
      expect((await move(game.id, ADA, { version: 5, move: { column: 3 } })).status).toBe(409);
      expect((await move(game.id, BEN, { version: 0, move: { column: 3 } })).status).toBe(409);
      expect((await move(game.id, ADA, { version: 0, move: { column: 9 } })).status).toBe(422);
      expect((await move(game.id, ADA, { version: 0 })).status).toBe(422);

      const ok = await move(game.id, ADA, { version: 0, move: { column: 3 } });
      expect(ok.status).toBe(200);
      expect(((await ok.json()) as GameSnapshot<State>).version).toBe(1);
    });

    it('vs bot saves the move and the bot reply as two versions', async () => {
      const game = await newGame(
        [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'bot', displayName: BOT_PLAYER_NAME },
        ],
        { botLevel: 'easy' },
      );
      const res = await move(game.id, ADA, { version: 0, move: { column: 0 } });
      const snapshot = (await res.json()) as GameSnapshot<State>;
      expect(snapshot.version).toBe(2);
      expect(snapshot.state.cells.filter((cell) => cell !== null)).toHaveLength(2);
      expect(snapshot.state.turn).toBe(0);
      const { data: moves } = await db.from('game_moves').select('seat').eq('game_id', game.id);
      expect(moves?.map((m) => m.seat).sort()).toEqual([0, 1]);
    });

    it('edits the chat message once, when the game ends', async () => {
      let game: Game<State> = await pvp();
      await attachMessage(db, game.id, -100123, 42);
      // Ada stacks column 0, Ben column 1: Ada's fourth disc wins.
      const plan: [typeof ADA, number][] = [
        [ADA, 0],
        [BEN, 1],
        [ADA, 0],
        [BEN, 1],
        [ADA, 0],
        [BEN, 1],
        [ADA, 0],
      ];
      let snapshot: GameSnapshot<State> | undefined;
      for (const [user, column] of plan) {
        const res = await move(game.id, user, {
          version: snapshot?.version ?? game.version,
          move: { column },
        });
        expect(res.status).toBe(200);
        snapshot = (await res.json()) as GameSnapshot<State>;
      }
      expect(snapshot).toMatchObject({ status: 'finished', result: 'win', winnerSeat: 0 });
      expect(await queued(game.id)).toHaveLength(1);
      game = { ...game, version: snapshot?.version ?? 0 };
      expect(
        (await move(game.id, BEN, { version: game.version, move: { column: 2 } })).status,
      ).toBe(409);
    });
  });

  describe('walls', () => {
    const wallsMove = (gameId: string, user: typeof ADA, body: unknown) =>
      app.request(`/walls/${gameId}/moves`, {
        method: 'POST',
        headers: { ...auth(user), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    async function wallsGame(state: Partial<WallsState> = {}) {
      const game = await createGame<WallsState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: walls.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'pvp',
        state: { ...walls.initialState(0), ...state },
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
        ],
      });
      if (!game) throw new Error('no game');
      created.push(game.id);
      return game;
    }

    it('plays a pawn move and a wall', async () => {
      const game = await wallsGame();
      const pawn = await wallsMove(game.id, ADA, { version: 0, move: { to: 67 } });
      expect(pawn.status).toBe(200);
      const afterPawn = (await pawn.json()) as GameSnapshot<WallsState>;
      expect(afterPawn).toMatchObject({ version: 1, state: { pawns: [67, 4], turn: 1 } });

      const wall = await wallsMove(game.id, BEN, { version: 1, move: { h: 0 } });
      expect(wall.status).toBe(200);
      const afterWall = (await wall.json()) as GameSnapshot<WallsState>;
      expect(afterWall.state).toMatchObject({
        walls: { h: [0], v: [] },
        wallsLeft: [10, 9],
        last: { kind: 'wall', orientation: 'h', at: 0 },
      });
      const { data: moves } = await db
        .from('game_moves')
        .select('move')
        .eq('game_id', game.id)
        .order('version');
      expect(moves?.map((m) => m.move)).toEqual([{ to: 67 }, { h: 0 }]);
    });

    it('refuses illegal and malformed moves, and stale versions', async () => {
      // Ben in the top-left corner with a wall under squares 0 and 1.
      const game = await wallsGame({
        pawns: [76, 0],
        walls: { h: [0], v: [] },
        wallsLeft: [10, 9],
      });
      for (const move of [{ h: 0 }, { v: 1 }, { to: 58 }, { to: 81 }, { h: 1, v: 2 }]) {
        const res = await wallsMove(game.id, ADA, { version: 0, move });
        expect(res.status, JSON.stringify(move)).toBe(422);
        expect(await res.json()).toEqual({ code: 'invalid_move' });
      }
      expect((await wallsMove(game.id, ADA, { version: 3, move: { to: 67 } })).status).toBe(409);
      expect((await wallsMove(game.id, BEN, { version: 0, move: { to: 1 } })).status).toBe(409);
      expect((await wallsMove(game.id, CY, { version: 0, move: { to: 67 } })).status).toBe(403);
    });

    it('edits the chat message once, when a pawn reaches its goal row', async () => {
      const game = await wallsGame({ pawns: [13, 40] });
      await attachMessage(db, game.id, -100123, 43);
      const res = await wallsMove(game.id, ADA, { version: 0, move: { to: 4 } });
      expect(res.status).toBe(200);
      const snapshot = (await res.json()) as GameSnapshot<WallsState>;
      expect(snapshot).toMatchObject({ status: 'finished', result: 'win', winnerSeat: 0 });
      expect(await queued(game.id)).toHaveLength(1);
      expect(
        (await wallsMove(game.id, BEN, { version: snapshot.version, move: { to: 31 } })).status,
      ).toBe(409);
    });

    it('is found by the lookup', async () => {
      const game = await wallsGame();
      const res = await app.request(`/lookup/${game.id}`, { headers: auth(ADA) });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ gameType: 'walls', you: 0 });
    });

    it('vs bot saves the move and the bot reply as two versions', async () => {
      const game = await createGame<WallsState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: walls.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'vs_bot',
        botLevel: 'hard',
        state: walls.initialState(0),
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'bot', displayName: BOT_PLAYER_NAME },
        ],
      });
      if (!game) throw new Error('no game');
      created.push(game.id);
      const res = await wallsMove(game.id, ADA, { version: 0, move: { to: 67 } });
      expect(res.status).toBe(200);
      const snapshot = (await res.json()) as GameSnapshot<WallsState>;
      expect(snapshot).toMatchObject({ version: 2, state: { turn: 0 } });
      expect(snapshot.state.pawns[0]).toBe(67);
      const { data: moves } = await db.from('game_moves').select('seat').eq('game_id', game.id);
      expect(moves?.map((m) => m.seat).sort()).toEqual([0, 1]);
    });
  });

  describe('wall race', () => {
    const raceMove = (gameId: string, user: typeof ADA, body: unknown) =>
      app.request(`/wall-race/${gameId}/moves`, {
        method: 'POST',
        headers: { ...auth(user), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    async function raceGame(state: Partial<WallsState> = {}) {
      const game = await createGame<WallsState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: wallRace.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'pvp',
        state: { ...wallRace.initialState(0), ...state },
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
        ],
      });
      if (!game) throw new Error('no game');
      created.push(game.id);
      return game;
    }

    it('plays on the 9×11 board: a pawn move and a wall on the bottom anchors', async () => {
      const game = await raceGame();
      const pawn = await raceMove(game.id, ADA, { version: 0, move: { to: 83 } });
      expect(pawn.status).toBe(200);
      expect(await pawn.json()).toMatchObject({
        version: 1,
        state: { pawns: [83, 96], turn: 1 },
      });

      const wall = await raceMove(game.id, BEN, { version: 1, move: { h: 79 } });
      expect(wall.status).toBe(200);
      expect(((await wall.json()) as GameSnapshot<WallsState>).state).toMatchObject({
        walls: { h: [79], v: [] },
        wallsLeft: [12, 11],
      });
    });

    it('refuses moves off the board and stale versions', async () => {
      const game = await raceGame();
      for (const move of [{ h: 80 }, { to: 99 }, { to: 74 }]) {
        const res = await raceMove(game.id, ADA, { version: 0, move });
        expect(res.status, JSON.stringify(move)).toBe(422);
      }
      expect((await raceMove(game.id, ADA, { version: 2, move: { to: 83 } })).status).toBe(409);
    });

    it('edits the chat message once, when a pawn reaches the top row', async () => {
      const game = await raceGame({ pawns: [83, 15], turn: 1 });
      await attachMessage(db, game.id, -100123, 44);
      const res = await raceMove(game.id, BEN, { version: 0, move: { to: 6 } });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ status: 'finished', winnerSeat: 1 });
      expect(await queued(game.id)).toHaveLength(1);
    });

    it('is found by the lookup', async () => {
      const game = await raceGame();
      const res = await app.request(`/lookup/${game.id}`, { headers: auth(BEN) });
      expect(await res.json()).toMatchObject({ gameType: 'wall-race', you: 1 });
    });
  });

  describe('sink the fleet', () => {
    const fleetMove = (gameId: string, user: typeof ADA, body: unknown) =>
      app.request(`/fleet/${gameId}/moves`, {
        method: 'POST',
        headers: { ...auth(user), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const getFleet = async (gameId: string, user: typeof ADA) =>
      (await (
        await app.request(`/fleet/${gameId}`, { headers: auth(user) })
      ).json()) as GameSnapshot<FleetView>;
    let seed = 1;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const ships = (): [Ship[], Ship[]] => [randomFleet(rng), randomFleet(rng)];

    async function fleetGame(state: Partial<FleetState> = {}) {
      const game = await createGame<FleetState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: fleet.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'pvp',
        state: { ...fleet.initialState(0), ...state },
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
        ],
      });
      if (!game) throw new Error('no game');
      created.push(game.id);
      return game;
    }

    /** Any ship of `hidden` anywhere in a response body. */
    const leaked = (body: unknown, hidden: Ship[]) =>
      hidden.filter((ship) => JSON.stringify(body).includes(JSON.stringify(ship)));

    it('saves both fleets when both players are ready at the same version', async () => {
      const game = await fleetGame();
      const [a, b] = ships();
      const [resA, resB] = await Promise.all([
        fleetMove(game.id, ADA, { version: 0, move: { fleet: a } }),
        fleetMove(game.id, BEN, { version: 0, move: { fleet: b } }),
      ]);
      expect([resA.status, resB.status]).toEqual([200, 200]);
      const view = await getFleet(game.id, ADA);
      expect(view).toMatchObject({ version: 2, state: { ready: [true, true], turn: 0 } });
      expect(view.state.fleets[0]).toEqual(a);
      expect(leaked(view, b)).toEqual([]);
      expect(leaked(await resA.json(), b)).toEqual([]);
      expect(leaked(await resB.json(), a)).toEqual([]);
    });

    it('refuses shots before both are ready, and stale shots', async () => {
      const [a, b] = ships();
      const setup = await fleetGame({ fleets: [a, null], turn: 1 });
      const early = await fleetMove(setup.id, ADA, { version: 0, move: { shot: 0 } });
      expect(early.status).toBe(422);
      const again = await fleetMove(setup.id, ADA, { version: 0, move: { fleet: a } });
      expect(again.status).toBe(422);

      const game = await fleetGame({ fleets: [a, b] });
      expect((await fleetMove(game.id, ADA, { version: 3, move: { shot: 0 } })).status).toBe(409);
      expect((await fleetMove(game.id, BEN, { version: 0, move: { shot: 0 } })).status).toBe(409);
      expect((await fleetMove(game.id, CY, { version: 0, move: { shot: 0 } })).status).toBe(403);
    });

    it('never sends a ship that is still afloat to the opponent or a spectator', async () => {
      const [a, b] = ships();
      const game = await fleetGame({ fleets: [a, b] });
      const target = shipCells(b[0] as Ship)[0] ?? 0;
      const res = await fleetMove(game.id, ADA, { version: 0, move: { shot: target } });
      expect(res.status).toBe(200);
      const body = (await res.json()) as GameSnapshot<FleetView>;
      expect(body.state.shots[0]).toEqual([{ cell: target, result: 'hit' }]);
      expect(body.state.turn).toBe(0);
      expect(leaked(body, b)).toEqual([]);
      expect(leaked(await getFleet(game.id, BEN), a)).toEqual([]);
      const spectator = await getFleet(game.id, CY);
      expect(spectator.you).toBeNull();
      expect(leaked(spectator, [...a, ...b])).toEqual([]);
      const lookup = await app.request(`/lookup/${game.id}`, { headers: auth(BEN) });
      expect(await lookup.json()).toMatchObject({ gameType: 'fleet', you: 1 });
      expect(
        leaked(await (await app.request(`/lookup/${game.id}`, { headers: auth(BEN) })).json(), a),
      ).toEqual([]);
    });

    it('vs bot, places the bot fleet with the human one and keeps it hidden', async () => {
      const game = await createGame<FleetState>(db, {
        statePublic: false,
        botId: 'games',
        gameType: fleet.type,
        createdBy: ADA.id,
        status: 'playing',
        mode: 'vs_bot',
        botLevel: 'hard',
        state: fleet.initialState(0),
        players: [
          { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
          { seat: 1, kind: 'bot', displayName: BOT_PLAYER_NAME },
        ],
      });
      if (!game) throw new Error('no game');
      created.push(game.id);
      const [mine] = ships();
      const res = await fleetMove(game.id, ADA, { version: 0, move: { fleet: mine } });
      expect(res.status).toBe(200);
      const view = (await res.json()) as GameSnapshot<FleetView>;
      expect(view).toMatchObject({ version: 2, state: { ready: [true, true], turn: 0 } });
      expect(view.state.fleets).toEqual([mine, []]);
      const { data } = await db.from('games').select('state').eq('id', game.id).single();
      const botFleet = (data?.state as unknown as FleetState).fleets[1] ?? [];
      expect(botFleet).toHaveLength(4);
      // The bot's fleet is random: a ship it shares with Ada's own fleet is in the view, no leak.
      const hidden = botFleet.filter((ship) => leaked(mine, [ship]).length === 0);
      expect(leaked(view, hidden)).toEqual([]);
    });

    it('edits the chat message once, at the end, and then shows both fleets', async () => {
      const [a, b] = ships();
      const cells = b.flatMap(shipCells);
      const last = cells.pop() ?? 0;
      const game = await fleetGame({ fleets: [a, b], shots: [cells, [0]] });
      await attachMessage(db, game.id, -100123, 61);
      const res = await fleetMove(game.id, ADA, { version: 0, move: { shot: last } });
      expect(res.status).toBe(200);
      const snapshot = (await res.json()) as GameSnapshot<FleetView>;
      expect(snapshot).toMatchObject({ status: 'finished', result: 'win', winnerSeat: 0 });
      expect(snapshot.state.fleets).toEqual([a, b]);
      expect(await queued(game.id)).toHaveLength(1);
      expect((await getFleet(game.id, CY)).state.fleets).toEqual([a, b]);
    });
  });

  describe('lookup', () => {
    const lookup = (id: string, user?: typeof ADA) =>
      app.request(`/lookup/${id}`, { headers: user ? auth(user) : {} });

    it('returns a Mini App game with its type and the caller seat', async () => {
      const game = await pvp();
      const res = await lookup(game.id, BEN);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        id: game.id,
        gameType: fourInARow.type,
        you: 1,
        state: game.state,
      });
      expect(((await (await lookup(game.id, CY)).json()) as GameLookup).you).toBeNull();
    });

    it('does not find malformed ids, unknown ids or games without a Mini App', async () => {
      const chatGame = await createGame(db, {
        statePublic: false,
        botId: 'games',
        gameType: ticTacToe.type,
        createdBy: ADA.id,
        status: 'waiting',
        state: ticTacToe.initialState(0),
        players: [{ seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' }],
      });
      if (!chatGame) throw new Error('no game');
      created.push(chatGame.id);
      for (const id of ['not-a-uuid', randomUUID(), chatGame.id]) {
        const res = await lookup(id, ADA);
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ code: 'not_found' });
      }
    });

    it('needs initData', async () => {
      expect((await lookup(randomUUID())).status).toBe(401);
    });
  });

  describe('presence', () => {
    const presence = (id: string, user: typeof ADA, method: 'POST' | 'DELETE' = 'POST') =>
      app.request(`/presence/${id}`, { method, headers: auth(user) });
    const seen = (gameId: string) => loadPresence(db, gameId);

    it("records a player's heartbeat and clears it when they leave", async () => {
      const game = await pvp();
      expect((await presence(game.id, BEN)).status).toBe(204);
      expect((await seen(game.id)).get(BEN.id)?.getTime()).toBeGreaterThan(Date.now() - 5_000);
      expect((await presence(game.id, BEN, 'DELETE')).status).toBe(204);
      expect((await seen(game.id)).has(BEN.id)).toBe(false);
    });

    it('refuses outsiders, unknown games and games without a Mini App', async () => {
      const game = await pvp();
      expect((await presence(game.id, CY)).status).toBe(403);
      expect((await presence(randomUUID(), ADA)).status).toBe(404);
      expect((await presence('not-a-uuid', ADA)).status).toBe(404);
      const chatGame = await createGame(db, {
        statePublic: false,
        botId: 'games',
        gameType: ticTacToe.type,
        createdBy: ADA.id,
        status: 'waiting',
        state: ticTacToe.initialState(0),
        players: [{ seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' }],
      });
      if (!chatGame) throw new Error('no game');
      created.push(chatGame.id);
      expect((await presence(chatGame.id, ADA)).status).toBe(404);
      expect((await seen(game.id)).size).toBe(0);
    });

    it('counts an accepted move as a heartbeat', async () => {
      const game = await pvp();
      expect((await move(game.id, ADA, { version: 0, move: { column: 3 } })).status).toBe(200);
      expect((await seen(game.id)).has(ADA.id)).toBe(true);
      expect((await seen(game.id)).has(BEN.id)).toBe(false);
    });
  });

  // ADR 0019. Time moves by rewriting the stored timestamps, as in games/clock.db.test.ts; run
  // without `pnpm dev` against the same database, whose clock tick would act on these games.
  describe('competitive mode', () => {
    const GROUP_ID = -9_000_000_031;
    const TC = { baseMs: 120_000, incrementMs: 2_000 };
    const COUNTDOWN_MS = 3_000;
    let messageId = 1;

    // A tick now, so no call compensates an outage by accident: that would bump the versions.
    beforeEach(async () => {
      await clockTick(db);
    });

    const post = (path: string, user: typeof ADA) =>
      app.request(path, { method: 'POST', headers: auth(user) });

    /** A competitive invitation posted in a group by Ada, joined by Ben into its lobby. */
    async function competitive<S>(
      engine: { type: string; initialState(starting: 0): S },
      status: 'lobby' | 'playing' = 'lobby',
      timeControl: TimeControl = TC,
    ): Promise<Game<S>> {
      const invitation = await createGame<S>(db, {
        statePublic: false,
        botId: 'games',
        gameType: engine.type,
        createdBy: ADA.id,
        status: 'waiting',
        state: engine.initialState(0),
        players: [{ seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' }],
      });
      if (!invitation) throw new Error('no game');
      created.push(invitation.id);
      await attachMessage(db, invitation.id, GROUP_ID, messageId++);
      const attached = await findGame<S>(db, engine.type, invitation.id);
      const timed = attached && (await setTimeControl(db, attached, ADA.id, timeControl));
      const joined = timed && (await joinGame(db, timed, BEN, timed.state, false, status));
      if (!joined) throw new Error('not joined');
      return joined;
    }

    /** A competitive Four in a row game with both players ready: its countdown runs. */
    async function started() {
      const game = await competitive(fourInARow);
      await readyGame(db, game, 0, 0);
      return readyGame(db, game, 1, 0);
    }

    /** Moves the game's timestamp `field` by `deltaMs` (negative: into the past). */
    async function shift(id: string, field: 'clock_since' | 'lobby_deadline', deltaMs: number) {
      const { data, error } = await db
        .from('games')
        .select('clock_since, lobby_deadline')
        .eq('id', id)
        .single();
      if (error) throw new Error(error.message);
      const value = data[field];
      if (!value) throw new Error(`no ${field}`);
      const moved = new Date(Date.parse(value) + deltaMs).toISOString();
      const update = field === 'clock_since' ? { clock_since: moved } : { lobby_deadline: moved };
      const { error: updateError } = await db.from('games').update(update).eq('id', id);
      if (updateError) throw new Error(updateError.message);
    }

    it('sends the server time on every answer, errors included', async () => {
      const before = Date.now();
      const game = await competitive(fourInARow);
      const answers = [
        await app.request(`/four-in-a-row/${game.id}`, { headers: auth(ADA) }),
        await app.request(`/four-in-a-row/${randomUUID()}`, { headers: auth(ADA) }),
        await app.request(`/four-in-a-row/${game.id}`),
      ];
      expect(answers.map((res) => res.status)).toEqual([200, 404, 401]);
      for (const res of answers) {
        const time = Number(res.headers.get(SERVER_TIME_HEADER));
        expect(time).toBeGreaterThanOrEqual(before);
        expect(time).toBeLessThanOrEqual(Date.now());
      }
    });

    it('shows the clock in snapshots: none in casual games, the lobby in competitive ones', async () => {
      const casual = await pvp();
      const casualSnapshot = await app.request(`/four-in-a-row/${casual.id}`, {
        headers: auth(ADA),
      });
      expect(((await casualSnapshot.json()) as GameSnapshot<State>).clock).toBeNull();

      const game = await competitive(fourInARow);
      const res = await app.request(`/four-in-a-row/${game.id}`, { headers: auth(CY) });
      expect(await res.json()).toMatchObject({
        status: 'lobby',
        you: null,
        clock: {
          timeControl: TC,
          ms: [TC.baseMs, TC.baseMs],
          runningSeat: null,
          lobby: { ready: [] },
          endReason: null,
        },
      });
    });

    it('starts a ready lobby once both players are ready', async () => {
      const game = await competitive(fourInARow);
      const ready = (user: typeof ADA) => post(`/four-in-a-row/${game.id}/ready`, user);
      expect((await ready(CY)).status).toBe(403);

      const one = await ready(ADA);
      expect(one.status).toBe(200);
      expect(((await one.json()) as GameSnapshot<State>).clock?.lobby?.ready).toEqual([0]);
      const both = (await (await ready(BEN)).json()) as GameSnapshot<State>;
      expect(both).toMatchObject({ status: 'playing', clock: { runningSeat: 0, lobby: null } });
      // The countdown: the clock starts about 3 s from now.
      expect((both.clock?.since ?? 0) - Date.now()).toBeGreaterThan(COUNTDOWN_MS - 2_000);

      const again = await ready(ADA);
      expect(again.status).toBe(409);
      expect(await again.json()).toEqual({ code: 'not_in_lobby' });
      const casual = await pvp();
      expect((await post(`/four-in-a-row/${casual.id}/ready`, ADA)).status).toBe(409);
    });

    it('refuses Ready after the lobby deadline', async () => {
      const game = await competitive(fourInARow);
      await shift(game.id, 'lobby_deadline', -130_000);
      const res = await post(`/four-in-a-row/${game.id}/ready`, ADA);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ code: 'not_in_lobby' });
    });

    it('runs the clock on moves: the countdown, the increment and a late move', async () => {
      const game = await started();
      const early = await move(game.id, ADA, { version: game.version, move: { column: 3 } });
      expect(early.status).toBe(409);
      expect(await early.json()).toEqual({ code: 'not_started' });

      await shift(game.id, 'clock_since', -COUNTDOWN_MS);
      const res = await move(game.id, ADA, { version: game.version, move: { column: 3 } });
      expect(res.status).toBe(200);
      const after = (await res.json()) as GameSnapshot<State>;
      expect(after.clock?.runningSeat).toBe(1);
      expect(after.clock?.ms[0]).toBeGreaterThan(TC.baseMs + TC.incrementMs - 2_000);

      await shift(game.id, 'clock_since', -(TC.baseMs + 1_000));
      const late = await move(game.id, BEN, { version: after.version, move: { column: 3 } });
      expect(late.status).toBe(409);
      expect(await late.json()).toMatchObject({
        code: 'flagged',
        game: { status: 'finished', winnerSeat: 0, you: 1, clock: { endReason: 'flag' } },
      });
    });

    it('ends a game on time when any viewer asks at zero, and only then', async () => {
      const game = await started();
      await shift(game.id, 'clock_since', -COUNTDOWN_MS);
      const early = await post(`/four-in-a-row/${game.id}/flag`, CY);
      expect(early.status).toBe(200);
      expect(await early.json()).toMatchObject({ status: 'playing', you: null });

      await shift(game.id, 'clock_since', -(TC.baseMs + 1_000));
      const flagged = await post(`/four-in-a-row/${game.id}/flag`, CY);
      expect(await flagged.json()).toMatchObject({
        status: 'finished',
        winnerSeat: 1,
        clock: { endReason: 'flag', runningSeat: null },
      });

      const casual = await pvp();
      const res = await post(`/four-in-a-row/${casual.id}/flag`, ADA);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ status: 'playing', clock: null });
      expect((await post(`/four-in-a-row/${randomUUID()}/flag`, ADA)).status).toBe(404);
    });

    it('applies a Cap Football timeout for a flag or a late shot (ADR 0024)', async () => {
      const BONUS = 30_000;
      const game = await competitive(caps, 'playing', { ...TC, timeoutBonusMs: BONUS });
      let version = game.version;
      for (const user of [ADA, BEN]) {
        const res = await app.request(`/caps/${game.id}/moves`, {
          method: 'POST',
          headers: { ...auth(user), 'content-type': 'application/json' },
          body: JSON.stringify({ version, move: { formation: 'balanced' } }),
        });
        expect(res.status).toBe(200);
        version = ((await res.json()) as GameSnapshot<CapsState>).version;
      }
      await shift(game.id, 'clock_since', -COUNTDOWN_MS);
      await shift(game.id, 'clock_since', -(TC.baseMs + 1_000));

      const flagged = await post(`/caps/${game.id}/flag`, CY);
      expect(flagged.status).toBe(200);
      const after = (await flagged.json()) as GameSnapshot<CapsState>;
      expect(after).toMatchObject({
        status: 'playing',
        version: version + 1,
        state: { score: [0, 1], timeouts: [0, 1], turn: 0 },
        clock: { ms: [BONUS, TC.baseMs + BONUS], runningSeat: 0, pause: 'replay' },
      });
      // Time is left again: a second flag changes nothing.
      const again = (await (
        await post(`/caps/${game.id}/flag`, CY)
      ).json()) as GameSnapshot<CapsState>;
      expect(again.version).toBe(after.version);

      // Ada lets the new 30 s run out too, then shoots.
      await shift(game.id, 'clock_since', -(BONUS + 3_000));
      const late = await app.request(`/caps/${game.id}/moves`, {
        method: 'POST',
        headers: { ...auth(ADA), 'content-type': 'application/json' },
        body: JSON.stringify({ version: after.version, move: { cap: 4, dx: 0, dy: -400 } }),
      });
      expect(late.status).toBe(409);
      expect(await late.json()).toMatchObject({
        code: 'timed_out',
        game: {
          status: 'finished',
          winnerSeat: 1,
          you: 0,
          state: { score: [0, 2] },
          clock: { endReason: 'flag' },
        },
      });
    });

    it('ends chess on time for a flag, and refuses resigning before the start', async () => {
      const lobby = await competitive(chess, 'lobby', { ...TC, timeoutBonusMs: 0 });
      await readyGame(db, lobby, 0, 0);
      const game = await readyGame(db, lobby, 1, 0);
      const resign = (user: typeof ADA) =>
        app.request(`/chess/${game.id}/moves`, {
          method: 'POST',
          headers: { ...auth(user), 'content-type': 'application/json' },
          body: JSON.stringify({ version: game.version, round: 0, move: { action: 'resign' } }),
        });
      const early = await resign(BEN);
      expect(early.status).toBe(409);
      expect(await early.json()).toEqual({ code: 'not_started' });

      await shift(game.id, 'clock_since', -COUNTDOWN_MS);
      const left = await post(`/chess/${game.id}/flag`, CY);
      expect(await left.json()).toMatchObject({ status: 'playing', version: game.version });
      await shift(game.id, 'clock_since', -(TC.baseMs + 1_000));
      const flagged = await post(`/chess/${game.id}/flag`, CY);
      expect(await flagged.json()).toMatchObject({
        status: 'finished',
        winnerSeat: 1,
        state: { end: { reason: 'timeout', winner: 1 } },
        clock: { endReason: 'flag', runningSeat: null },
      });
    });

    it('keeps a resignation in a competitive chess game against a move at the same moment', async () => {
      const lobby = await competitive(chess, 'lobby', { ...TC, timeoutBonusMs: 0 });
      await readyGame(db, lobby, 0, 0);
      const { id, version } = await readyGame(db, lobby, 1, 0);
      await shift(id, 'clock_since', -COUNTDOWN_MS);
      const send = (user: typeof ADA, move: object) =>
        app.request(`/chess/${id}/moves`, {
          method: 'POST',
          headers: { ...auth(user), 'content-type': 'application/json' },
          body: JSON.stringify({ version, round: 0, move }),
        });
      const [, resigned] = await Promise.all([
        send(ADA, { from: 'e2', to: 'e4' }),
        send(BEN, { action: 'resign' }),
      ]);
      expect(await resigned.json()).toMatchObject({
        status: 'finished',
        winnerSeat: 0,
        clock: { endReason: 'outcome', runningSeat: null },
      });
    });

    it("plays Sink the Fleet's setup as its lobby", async () => {
      const place = (id: string, user: typeof ADA, version: number) =>
        app.request(`/fleet/${id}/moves`, {
          method: 'POST',
          headers: { ...auth(user), 'content-type': 'application/json' },
          body: JSON.stringify({
            version,
            move: fleet.encodeMove({ fleet: randomFleet(Math.random) }),
          }),
        });

      const game = await competitive(fleet, 'playing');
      const first = await place(game.id, BEN, game.version);
      expect(first.status).toBe(200);
      const one = (await first.json()) as GameSnapshot<FleetView>;
      expect(one.clock).toMatchObject({ runningSeat: null, lobby: { ready: [1] } });
      const second = (await (
        await place(game.id, ADA, one.version)
      ).json()) as GameSnapshot<FleetView>;
      expect(second.clock).toMatchObject({ runningSeat: 0, lobby: null });

      const late = await competitive(fleet, 'playing');
      await shift(late.id, 'lobby_deadline', -130_000);
      const res = await place(late.id, ADA, late.version);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ code: 'not_in_lobby' });
    });
  });
});
