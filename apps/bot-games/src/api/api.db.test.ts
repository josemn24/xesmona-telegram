// Runs against the local Supabase (`pnpm db:start`); skipped when it isn't configured (CI).
// The games API end to end with signed initData (ADR 0007, ADR 0009).
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xesmona/contracts';
import type { GameLookup, GameSnapshot, SessionResponse } from '@xesmona/games/api';
import {
  fleet,
  randomFleet,
  shipCells,
  type FleetView,
  type Ship,
  type State as FleetState,
} from '@xesmona/games/fleet';
import { fourInARow, type State } from '@xesmona/games/four-in-a-row';
import { ticTacToe } from '@xesmona/games/tic-tac-toe';
import { wallRace, walls, type State as WallsState } from '@xesmona/games/walls';
import { signInitData } from '@xesmona/telegram-auth/testing';
import type { Bot } from 'grammy';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BOT_PLAYER_NAME, type Game, type NewPlayer } from '../games/model';
import { attachMessage, createGame, upsertUser } from '../games/store';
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
        wallsLeft: [10, 9],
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
      expect(leaked(view, botFleet)).toEqual([]);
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
});
