// The Mini App's game routes, the same for every Mini App game (ADR 0009, ADR 0012). The server
// is the authority: every move is validated with the engine, saved with its version and, vs
// bot, saved together with the bot's reply (ADR 0005). The Realtime broadcast comes from the
// database (supabase/schemas/30_realtime.sql).
import type { Db } from '@xesmona/contracts';
import type { GameEngine, TurnState } from '@xesmona/games';
import {
  isGameId,
  type ApiErrorCode,
  type GameLookup,
  type GameSnapshot,
  type MoveRequest,
} from '@xesmona/games/api';
import type { Api } from 'grammy';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AuthEnv } from '../api/auth';
import { renderGame, type GameView } from './render';
import { findGame, humanSeat, loadGame, type Game } from './store';
import { playTurn, type TurnError } from './turns';

const NOT_FOUND = { code: 'not_found' satisfies ApiErrorCode };

export function toSnapshot<State>(game: Game<State>, userId: number): GameSnapshot<State> {
  return {
    id: game.id,
    gameType: game.gameType,
    status: game.status,
    mode: game.mode,
    botLevel: game.botLevel,
    version: game.version,
    round: game.round,
    state: game.state,
    result: game.result,
    winnerSeat: game.winnerSeat,
    players: game.players.map(({ seat, kind, displayName }) => ({ seat, kind, displayName })),
    you: humanSeat(game, userId) ?? null,
  };
}

/** HTTP status for each refused move (ADR 0009). */
const TURN_ERROR_STATUS: Record<TurnError, ContentfulStatusCode> = {
  not_playing: 409,
  stale: 409,
  not_your_turn: 409,
  invalid_move: 422,
};

/**
 * `GET /:id` and `POST /:id/moves` for one game type, mounted at `/api/<bot>/<type>`. `view`
 * shows a game in its chat message; without it, the message isn't edited when a game ends.
 */
export function miniAppGameApi<State extends TurnState, Move, MoveError extends string>(
  db: Db,
  api: Api,
  engine: GameEngine<State, Move, MoveError>,
  view: ((game: Game<State>) => GameView) | undefined,
) {
  const app = new Hono<AuthEnv>();
  const load = (id: string) => (isGameId(id) ? findGame<State>(db, engine.type, id) : undefined);

  app.get('/:id', async (c) => {
    const game = await load(c.req.param('id'));
    if (!game) return c.json(NOT_FOUND, 404);
    return c.json(toSnapshot(game, c.var.user.id));
  });

  app.post('/:id/moves', async (c) => {
    const game = await load(c.req.param('id'));
    if (!game) return c.json(NOT_FOUND, 404);
    const seat = humanSeat(game, c.var.user.id);
    if (seat === undefined) return c.json({ code: 'not_player' satisfies ApiErrorCode }, 403);

    const body = (await c.req.json().catch(() => null)) as Partial<MoveRequest> | null;
    if (typeof body?.version !== 'number') {
      return c.json({ code: 'invalid_move' satisfies ApiErrorCode }, 422);
    }
    if (body.version !== game.version) {
      return c.json({ code: 'stale' satisfies ApiErrorCode }, 409);
    }
    const turn = await playTurn(db, engine, game, seat, body.move);
    if (!turn.ok) {
      return c.json({ code: turn.error satisfies ApiErrorCode }, TURN_ERROR_STATUS[turn.error]);
    }

    // The chat message only changes when the game ends (ADR 0008).
    if (turn.game.status === 'finished' && view) {
      await renderGame(api, db, turn.game, view(turn.game));
    }
    return c.json(toSnapshot(turn.game, c.var.user.id));
  });

  return app;
}

/**
 * `GET /:id` for a game of any of `types` (the Mini App games), so the Mini App can pick the
 * screen from a game id alone. Other types are "not found": the Mini App can't show them.
 */
export function gameLookupApi(db: Db, types: readonly string[]) {
  const app = new Hono<AuthEnv>();

  app.get('/:id', async (c) => {
    const id = c.req.param('id');
    const game = isGameId(id) ? await loadGame(db, id) : undefined;
    if (!game || !types.includes(game.gameType)) return c.json(NOT_FOUND, 404);
    return c.json(toSnapshot(game, c.var.user.id) satisfies GameLookup);
  });

  return app;
}
