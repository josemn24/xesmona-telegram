// The Mini App's game routes, the same for every Mini App game (ADR 0009, ADR 0012). The server
// is the authority: every move is validated with the engine, saved with its version and, vs
// bot, saved together with the bot's reply (ADR 0005). The Realtime broadcast comes from the
// database (supabase/schemas/30_realtime.sql). The routes never call Telegram: the chat message is
// edited by the render worker (games/render.ts).
import type { Db } from '@xesmona/contracts';
import type { GameEngine, TurnState } from '@xesmona/games';
import {
  isGameId,
  type ApiErrorCode,
  type GameLookup,
  type GameSnapshot,
  type MoveRequest,
} from '@xesmona/games/api';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AuthEnv } from '../api/auth';
import { humanSeat, type Game } from './model';
import { enqueueRender, findGame, loadGame } from './store';
import { playTurn, retryStale, type TurnError } from './turns';

const NOT_FOUND = { code: 'not_found' satisfies ApiErrorCode };

/** What a viewer's snapshot needs from the engine: games with hidden information send views. */
type Viewer<State> = Pick<GameEngine<State & TurnState, unknown, string>, 'viewFor'>;

/**
 * The game as `userId` may see it. A game with hidden information sends the caller's view, never
 * the state (ADR 0016); spectators get the view of `null`.
 */
export function toSnapshot<State>(
  game: Game<State>,
  userId: number,
  engine: Viewer<State> = {},
): GameSnapshot<unknown> {
  const you = humanSeat(game, userId) ?? null;
  return {
    id: game.id,
    gameType: game.gameType,
    status: game.status,
    mode: game.mode,
    botLevel: game.botLevel,
    version: game.version,
    round: game.round,
    state: engine.viewFor ? engine.viewFor(game.state as State & TurnState, you) : game.state,
    result: game.result,
    winnerSeat: game.winnerSeat,
    players: game.players.map(({ seat, kind, displayName }) => ({ seat, kind, displayName })),
    you,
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
 * Queues the edit of a finished game's chat message for the render worker. The move is already
 * committed, so a failure here is logged rather than failing the request.
 */
async function queueRender(db: Db, game: Game<unknown>): Promise<void> {
  if (!game.message) return;
  try {
    await enqueueRender(db, game.id);
  } catch (error) {
    console.error('[games] could not queue render', game.id, error);
  }
}

/**
 * `GET /:id` and `POST /:id/moves` for one game type, mounted at `/api/<bot>/<type>`. When a game
 * ends, its chat message is queued for the render worker, which skips types without a view.
 */
export function miniAppGameApi<State extends TurnState, Move, MoveError extends string>(
  db: Db,
  engine: GameEngine<State, Move, MoveError>,
) {
  const app = new Hono<AuthEnv>();
  const load = (id: string) => (isGameId(id) ? findGame<State>(db, engine.type, id) : undefined);

  app.get('/:id', async (c) => {
    const game = await load(c.req.param('id'));
    if (!game) return c.json(NOT_FOUND, 404);
    return c.json(toSnapshot(game, c.var.user.id, engine));
  });

  app.post('/:id/moves', async (c) => {
    const id = c.req.param('id');
    const found = await load(id);
    if (!found) return c.json(NOT_FOUND, 404);
    let game = found;
    const seat = humanSeat(game, c.var.user.id);
    if (seat === undefined) return c.json({ code: 'not_player' satisfies ApiErrorCode }, 403);

    const body = (await c.req.json().catch(() => null)) as Partial<MoveRequest> | null;
    if (typeof body?.version !== 'number') {
      return c.json({ code: 'invalid_move' satisfies ApiErrorCode }, 422);
    }
    // A move either seat may make in any order isn't refused for an old version: it can't
    // conflict with the other seat's move, so a lost race is retried on the fresh game
    // (ADR 0014). Any other move must have been chosen on the latest version.
    const move = engine.parseMove(body.move);
    const simultaneous = move !== undefined && engine.simultaneous?.(move) === true;
    if (!simultaneous && body.version !== game.version) {
      return c.json({ code: 'stale' satisfies ApiErrorCode }, 409);
    }
    const turn = await retryStale(async () => {
      const played = await playTurn(db, engine, game, seat, body.move);
      if (played.ok || played.error !== 'stale' || !simultaneous) return played;
      game = (await load(id)) ?? game;
      return 'stale' as const;
    });
    if (turn === 'stale') return c.json({ code: 'stale' satisfies ApiErrorCode }, 409);
    if (!turn.ok) {
      return c.json({ code: turn.error satisfies ApiErrorCode }, TURN_ERROR_STATUS[turn.error]);
    }

    // The chat message only changes when the game ends (ADR 0008).
    if (turn.game.status === 'finished') await queueRender(db, turn.game);
    return c.json(toSnapshot(turn.game, c.var.user.id, engine));
  });

  return app;
}

/**
 * `GET /:id` for a game of any of `engines` (the Mini App games), so the Mini App can pick the
 * screen from a game id alone. Other types are "not found": the Mini App can't show them.
 */
export function gameLookupApi(db: Db, engines: readonly (Viewer<unknown> & { type: string })[]) {
  const app = new Hono<AuthEnv>();

  app.get('/:id', async (c) => {
    const id = c.req.param('id');
    const game = isGameId(id) ? await loadGame(db, id) : undefined;
    const engine = game && engines.find((e) => e.type === game.gameType);
    if (!game || !engine) return c.json(NOT_FOUND, 404);
    return c.json(toSnapshot(game, c.var.user.id, engine) satisfies GameLookup);
  });

  return app;
}
