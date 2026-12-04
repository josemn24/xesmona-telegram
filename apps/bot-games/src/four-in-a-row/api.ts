// Four in a row moves from the Mini App. The server is the authority: every move is validated
// with the engine, saved with its version and, vs bot, saved together with the bot's reply
// (ADR 0005). The Realtime broadcast comes from the database (supabase/schemas/30_realtime.sql).
import type { Db } from '@xesmona/contracts';
import {
  isGameId,
  type ApiErrorCode,
  type GameSnapshot,
  type MoveRequest,
} from '@xesmona/games/api';
import { fourInARow, type State } from '@xesmona/games/four-in-a-row';
import type { Api } from 'grammy';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AuthEnv } from '../api/auth';
import { findGame, humanSeat, type Game } from '../games/store';
import { playTurn, type TurnError } from '../games/turns';
import { renderGameMessage } from './handlers';

export function toSnapshot(game: Game<State>, userId: number): GameSnapshot<State> {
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

export function fourInARowApi(db: Db, api: Api, miniAppUrl: string | undefined) {
  const app = new Hono<AuthEnv>();
  const load = (id: string) =>
    isGameId(id) ? findGame<State>(db, fourInARow.type, id) : undefined;

  app.get('/:id', async (c) => {
    const game = await load(c.req.param('id'));
    if (!game) return c.json({ code: 'not_found' satisfies ApiErrorCode }, 404);
    return c.json(toSnapshot(game, c.var.user.id));
  });

  app.post('/:id/moves', async (c) => {
    const game = await load(c.req.param('id'));
    if (!game) return c.json({ code: 'not_found' satisfies ApiErrorCode }, 404);
    const seat = humanSeat(game, c.var.user.id);
    if (seat === undefined) return c.json({ code: 'not_player' satisfies ApiErrorCode }, 403);

    const body = (await c.req.json().catch(() => null)) as Partial<MoveRequest> | null;
    if (typeof body?.version !== 'number') {
      return c.json({ code: 'invalid_move' satisfies ApiErrorCode }, 422);
    }
    if (body.version !== game.version) {
      return c.json({ code: 'stale' satisfies ApiErrorCode }, 409);
    }
    const turn = await playTurn(db, fourInARow, game, seat, body.move);
    if (!turn.ok) {
      return c.json({ code: turn.error satisfies ApiErrorCode }, TURN_ERROR_STATUS[turn.error]);
    }

    // The chat message only changes when the game ends (ADR 0008).
    if (turn.game.status === 'finished' && miniAppUrl) {
      await renderGameMessage(api, db, turn.game, miniAppUrl);
    }
    return c.json(toSnapshot(turn.game, c.var.user.id));
  });

  return app;
}
