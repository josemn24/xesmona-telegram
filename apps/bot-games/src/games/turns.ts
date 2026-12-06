// One turn of any game: the player's move and, vs bot, the bot's reply, saved together so the
// game changes once per turn (ADR 0005). The engine decides; the store makes sure only one
// change per version is saved. Callers check the version first: how they answer a stale one
// differs (the chat also queues a redraw).
import type { Db } from '@xesmona/contracts';
import { other, type GameEngine, type Seat, type TurnState } from '@xesmona/games';
import type { Game, SavedMove } from './model';
import { saveGame, type SaveInput } from './store';

/** Most bot moves saved after one human move (ADR 0015). */
export const MAX_BOT_MOVES = 100;

/** Why a move is refused. Each is also an `ApiErrorCode`, so the API returns it as `code`. */
export type TurnError = 'not_playing' | 'invalid_move' | 'not_your_turn' | 'stale';

/** `reason` is the engine's own error, when its `applyMove` refused the move. */
type Refusal<MoveError extends string> = { ok: false; error: TurnError; reason?: MoveError };

export type NextTurn<State, MoveError extends string> =
  { ok: true; save: SaveInput<State> } | Refusal<MoveError>;

export type TurnResult<State, MoveError extends string> =
  { ok: true; game: Game<State> } | Refusal<MoveError>;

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

  return {
    ok: true,
    save: { state, round: game.round, moves, ...outcomeFields(engine, state) },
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
  const saved = await saveGame(db, game, next.save);
  // Someone else changed the game first (e.g. the other player's simultaneous move).
  return saved ? { ok: true, game: saved } : { ok: false, error: 'stale' };
}
