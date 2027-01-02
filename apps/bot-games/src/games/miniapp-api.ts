// The Mini App's game routes, the same for every Mini App game (ADR 0009, ADR 0012). The server
// is the authority: every move is validated with the engine, saved with its version and, vs
// bot, saved together with the bot's reply (ADR 0005). The Realtime broadcast comes from the
// database (supabase/schemas/30_realtime.sql). The routes never call Telegram: a status change
// queues the chat message's render in the database, and the render worker (games/render.ts)
// edits it.
import type { Db } from '@xesmona/contracts';
import type { GameEngine, TurnState } from '@xesmona/games';
import {
  isGameId,
  type ApiErrorCode,
  type FlaggedResponse,
  type GameLookup,
  type GameSnapshot,
  type MoveRequest,
} from '@xesmona/games/api';
import { runningSeatAfter, timeoutRuleFor } from '@xesmona/games/clock';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AuthEnv } from '../api/auth';
import { clearPresence, touchPresence } from '../notices/store';
import { humanSeat, type Game } from './model';
import { findGame, flagGame, loadGame, readyGame, RefusedError, turnStore } from './store';
import { applyTimeout, playTurn, retryStale, type TurnError } from './turns';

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
    clock: game.clock,
  };
}

/** HTTP status for each refused move (ADR 0009, ADR 0019). */
const TURN_ERROR_STATUS: Record<TurnError, ContentfulStatusCode> = {
  not_playing: 409,
  stale: 409,
  not_your_turn: 409,
  invalid_move: 422,
  not_started: 409,
  not_in_lobby: 409,
  flagged: 409,
  timed_out: 409,
};

/**
 * `GET /:id`, `POST /:id/moves`, and a competitive game's `POST /:id/ready` and `/flag`
 * (ADR 0019), for one game type, mounted at `/api/<bot>/<type>`. When a game ends, the database
 * queues its chat message for the render worker, which skips types without a view.
 */
export function miniAppGameApi<State extends TurnState, Move, MoveError extends string>(
  db: Db,
  engine: GameEngine<State, Move, MoveError>,
) {
  const app = new Hono<AuthEnv>();
  const store = turnStore(db);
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
      // Checked on every try: the round that ended may have a rematch by now.
      if (body.round !== undefined && body.round !== game.round) return 'stale' as const;
      const played = await playTurn(store, engine, game, seat, body.move);
      if (played.ok || played.error !== 'stale' || !simultaneous) return played;
      game = (await load(id)) ?? game;
      return 'stale' as const;
    });
    if (turn === 'stale') return c.json({ code: 'stale' satisfies ApiErrorCode }, 409);
    // Too late: the game ended on time instead, or the timeout was applied (ADR 0024), and the
    // client shows that at once.
    if (!turn.ok && (turn.error === 'flagged' || turn.error === 'timed_out')) {
      const body: FlaggedResponse = {
        code: turn.error,
        game: toSnapshot(turn.game, c.var.user.id, engine),
      };
      return c.json(body, TURN_ERROR_STATUS[turn.error]);
    }
    if (!turn.ok) {
      return c.json({ code: turn.error satisfies ApiErrorCode }, TURN_ERROR_STATUS[turn.error]);
    }

    // A move shows the player is watching (ADR 0018). A hint only: never fail the move for it.
    await touchPresence(db, id, c.var.user.id).catch((error: unknown) => {
      console.warn('[games] could not record presence', id, error);
    });

    // The chat message only changes with the status (ADR 0008): when the game ends, `save_game`
    // queues its render in the same transaction (supabase/schemas/40_message_renders.sql).
    return c.json(toSnapshot(turn.game, c.var.user.id, engine));
  });

  // "Ready" in a competitive game's ready lobby (ADR 0019). Once both players are ready, the
  // clock of the seat to move runs after the 3 s countdown. Only players; the lobby shows no
  // presence, so none is recorded.
  app.post('/:id/ready', async (c) => {
    const game = await load(c.req.param('id'));
    if (!game) return c.json(NOT_FOUND, 404);
    const seat = humanSeat(game, c.var.user.id);
    if (seat === undefined) return c.json({ code: 'not_player' satisfies ApiErrorCode }, 403);
    const notInLobby = { code: 'not_in_lobby' satisfies ApiErrorCode };
    // Saves a call; the database decides (the deadline may have passed).
    if (game.status !== 'lobby') return c.json(notInLobby, 409);
    try {
      const ready = await readyGame(db, game, seat, runningSeatAfter(engine, game.state));
      return c.json(toSnapshot(ready, c.var.user.id, engine));
    } catch (error) {
      if (error instanceof RefusedError && error.code === 'not_in_lobby') {
        return c.json(notInLobby, 409);
      }
      throw error;
    }
  });

  // A Mini App showing a clock at zero asks the server to end the game on time (ADR 0019): any
  // viewer may ask, spectators too, and the database acts only if the time is really up. Where
  // running out of time is a rule of the game, the server applies the timeout instead
  // (ADR 0024). The answer is the game as it is now, whether or not this call changed it.
  app.post('/:id/flag', async (c) => {
    const id = c.req.param('id');
    const game = await load(id);
    if (!game) return c.json(NOT_FOUND, 404);
    // No clock runs (a casual game, a lobby, a game over): nothing to end, nothing to ask.
    if (game.clock?.runningSeat === undefined || game.clock.runningSeat === null) {
      return c.json(toSnapshot(game, c.var.user.id, engine));
    }
    // Not changed by this call (time left, or a save under way that handles a late move itself):
    // the game as it is now.
    const changed = timeoutRuleFor(engine, game.clock.timeControl)
      ? await applyTimeout(store, engine, game)
      : await flagGame(db, game);
    const current = changed ?? (await load(id)) ?? game;
    return c.json(toSnapshot(current, c.var.user.id, engine));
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

/**
 * The players' heartbeat while a game is open in the Mini App (ADR 0018): `POST /:id` while it's
 * visible, `DELETE /:id` when it's hidden. Turn notices skip players seen in the last seconds.
 * Only players of a Mini App game are recorded.
 */
export function presenceApi(db: Db, engines: readonly { type: string }[]) {
  const app = new Hono<AuthEnv>();

  app.on(['POST', 'DELETE'], '/:id', async (c) => {
    const id = c.req.param('id');
    const game = isGameId(id) ? await loadGame(db, id) : undefined;
    if (!game || !engines.some((e) => e.type === game.gameType)) return c.json(NOT_FOUND, 404);
    if (humanSeat(game, c.var.user.id) === undefined) {
      return c.json({ code: 'not_player' satisfies ApiErrorCode }, 403);
    }
    if (c.req.method === 'POST') await touchPresence(db, id, c.var.user.id);
    else await clearPresence(db, id, c.var.user.id);
    return c.body(null, 204);
  });

  return app;
}
