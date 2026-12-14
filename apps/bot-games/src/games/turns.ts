// One turn of any game: the player's move and, vs bot, the bot's reply, saved together so the
// game changes once per turn (ADR 0005). The engine decides; the store makes sure only one
// change per version is saved. Callers check the version first: how they answer a stale one
// differs (the chat also queues a redraw). In a competitive game the save also runs the clock
// (ADR 0019): this says who moved and whose clock runs next, the database measures the time.
import type { Db } from '@xesmona/contracts';
import { other, statePublic, type GameEngine, type Seat, type TurnState } from '@xesmona/games';
import { runningSeatAfter } from '@xesmona/games/clock';
import type { Game, SavedMove } from './model';
import { RefusedError, saveGame, type SaveInput } from './store';

/** Most bot moves saved after one human move (ADR 0015). */
export const MAX_BOT_MOVES = 100;

/** Why a move is refused. Each is also an `ApiErrorCode`, so the API returns it as `code`. */
export type TurnError =
  | 'not_playing'
  | 'invalid_move'
  | 'not_your_turn'
  | 'stale'
  // Competitive mode (ADR 0019): a move during the start countdown, a setup move after its
  // lobby's deadline, and a move that came after the mover's time ran out.
  | 'not_started'
  | 'not_in_lobby'
  | 'flagged';

/** `reason` is the engine's own error, when its `applyMove` refused the move. */
type Refusal<MoveError extends string> = {
  ok: false;
  error: Exclude<TurnError, 'flagged'>;
  reason?: MoveError;
};

/** The move came after the mover's time ran out: it wasn't saved, and `game` ended on time. */
type Flagged<State> = { ok: false; error: 'flagged'; reason?: undefined; game: Game<State> };

export type NextTurn<State, MoveError extends string> =
  { ok: true; save: SaveInput<State> } | Refusal<MoveError>;

export type TurnResult<State, MoveError extends string> =
  { ok: true; game: Game<State> } | Refusal<MoveError> | Flagged<State>;

/** The status and result to save for a state. */
export function outcomeFields<State extends TurnState>(
  engine: Pick<GameEngine<State, unknown, string>, 'outcome'>,
  state: State,
): Pick<SaveInput<State>, 'status' | 'result' | 'winnerSeat'> {
  const result = engine.outcome(state);
  if (!result) return { status: 'playing' };
  if (result === 'draw') return { status: 'finished', result: 'draw' };
  return { status: 'finished', result: 'win', winnerSeat: result.winner };
}

/**
 * What to save for `seat` playing `input` (untrusted: callback data or an API body), or why
 * the move is refused. Pure: `rng` is injected for deterministic tests.
 */
export function nextTurn<State extends TurnState, Move, MoveError extends string>(
  engine: GameEngine<State, Move, MoveError>,
  game: Game<State>,
  seat: Seat,
  input: unknown,
  rng: () => number = Math.random,
): NextTurn<State, MoveError> {
  if (game.status !== 'playing') return { ok: false, error: 'not_playing' };
  const move = engine.parseMove(input);
  if (move === undefined) return { ok: false, error: 'invalid_move' };

  const human = engine.applyMove(game.state, seat, move);
  if (!human.ok) {
    const error = human.reason === 'not_your_turn' ? 'not_your_turn' : 'invalid_move';
    return { ok: false, error, reason: human.reason };
  }
  let state = human.state;
  const moves: SavedMove[] = [{ seat, move: engine.encodeMove(move) }];

  // Vs bot: the bot replies in the same save, so the move and the reply are one change. The
  // engine says whose turn it is: a player who completes a box in Dots and boxes moves again,
  // so the bot may not reply at all, or play several moves in a row (ADR 0015).
  const botSeat = other(seat);
  while (
    game.mode === 'vs_bot' &&
    game.botLevel &&
    !engine.outcome(state) &&
    state.turn === botSeat
  ) {
    // Games vs bot are only created for engines with a bot (ADR 0012).
    if (!engine.chooseMove) throw new Error(`${engine.type} has no bot: game ${game.id}`);
    // Runs end on their own (a miss, a line that closes no box, the end of the game); the cap
    // only stops an engine bug from looping forever. It is far above the longest real run: 31
    // lines in Dots and boxes, 12 hits in Sink the Fleet.
    if (moves.length > MAX_BOT_MOVES) {
      throw new Error(`Bot kept the turn too long: game ${game.id}`);
    }
    const botMove = engine.chooseMove(state, botSeat, game.botLevel, rng);
    const reply = engine.applyMove(state, botSeat, botMove);
    if (!reply.ok) throw new Error(`Bot chose an illegal move: ${reply.reason}`);
    state = reply.state;
    moves.push({ seat: botSeat, move: engine.encodeMove(botMove) });
  }

  // A competitive game charges the mover's clock and starts the clock of the seat it now waits
  // on (ADR 0019). Casual saves leave both out, as before.
  const clock = game.clock && { mover: seat, runningSeat: runningSeatAfter(engine, state) };

  return {
    ok: true,
    save: {
      state,
      // On the state after the bot's replies: vs bot, the bot's formation completes the setup
      // and makes the state public in the same save (ADR 0023).
      statePublic: statePublic(engine, state),
      round: game.round,
      moves,
      ...outcomeFields(engine, state),
      ...clock,
    },
  };
}

/** Saves lost to the other player's simultaneous move before giving up (ADR 0014). */
export const MAX_SAVE_TRIES = 3;

/**
 * Runs `attempt` again while it answers `'stale'`, up to `MAX_SAVE_TRIES` times: for moves
 * either seat may make in any order (`GameEngine.simultaneous`, ADR 0014), a save that lost the
 * version race to the other seat's move is tried again. `attempt` reloads the game each time,
 * and makes its own checks on it. Answers `'stale'` if every try lost.
 */
export async function retryStale<T>(attempt: () => Promise<T | 'stale'>): Promise<T | 'stale'> {
  for (let tries = 1; ; tries++) {
    const result = await attempt();
    if (result !== 'stale' || tries >= MAX_SAVE_TRIES) return result;
  }
}

/** Plays a turn and saves it in one transaction. */
export async function playTurn<State extends TurnState, Move, MoveError extends string>(
  db: Db,
  engine: GameEngine<State, Move, MoveError>,
  game: Game<State>,
  seat: Seat,
  input: unknown,
  rng: () => number = Math.random,
): Promise<TurnResult<State, MoveError>> {
  const next = nextTurn(engine, game, seat, input, rng);
  if (!next.ok) return next;
  let saved: Game<State> | undefined;
  try {
    saved = await saveGame(db, game, next.save);
  } catch (error) {
    // A competitive game refuses a move during its start countdown, and a setup move after its
    // lobby's deadline (ADR 0019). A move is never a rematch, so `no_rematch` is a bug.
    if (error instanceof RefusedError && error.code !== 'no_rematch') {
      return { ok: false, error: error.code };
    }
    throw error;
  }
  // Someone else changed the game first (e.g. the other player's simultaneous move).
  if (!saved) return { ok: false, error: 'stale' };
  // Only a move that came too late ends a game on time from here: it wasn't saved (ADR 0019).
  if (saved.clock?.endReason === 'flag') return { ok: false, error: 'flagged', game: saved };
  return { ok: true, game: saved };
}
