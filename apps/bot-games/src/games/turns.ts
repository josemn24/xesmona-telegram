// One turn of any game: the player's move and, vs bot, the bot's reply, saved together so the
// game changes once per turn (ADR 0005). A rematch the bot starts is saved with its first move. The engine decides; the store makes sure only one
// change per version is saved. `submitMove` checks the version and round the player saw; the chat
// handlers call `playTurn` and make their own checks, since how they answer a stale tap differs
// (they also queue a redraw). In a competitive game the save also runs the clock
// (ADR 0019): this says who moved, whose clock runs next and how long it waits for the move's
// replay (ADR 0024); the database measures the time. Where running out of time is a rule of the
// game (ADR 0024), this also applies the timeout, which the database can't compute. It knows the
// database only as a `TurnStore`, which ./store implements.
import {
  awaitingSeats,
  other,
  startingSeat,
  statePublic,
  type GameEngine,
  type Seat,
  type TurnState,
} from '@xesmona/games';
import { runningSeatAfter } from '@xesmona/games/clock';
import type { Game, SavedMove, SaveInput, TimeoutInput } from './model';

/** Most bot moves saved after one human move (ADR 0015). */
export const MAX_BOT_MOVES = 100;

/** Why a move is refused. Each is also an `ApiErrorCode`, so the API returns it as `code`. */
export type TurnError =
  | 'not_playing'
  | 'invalid_move'
  | 'not_your_turn'
  | 'stale'
  // Competitive mode (ADR 0019): a move during the start countdown (or, ADR 0024, a replay), a
  // setup move after its lobby's deadline, and a move that came after the mover's time ran out:
  // the game ended on time, or, where a timeout is a rule of the game, the timeout was applied.
  | 'not_started'
  | 'not_in_lobby'
  | 'flagged'
  | 'timed_out';

/** `reason` is the engine's own error, when its `applyMove` refused the move. */
type Refusal<MoveError extends string> = {
  ok: false;
  error: Exclude<TurnError, 'flagged' | 'timed_out'>;
  reason?: MoveError;
};

/**
 * The move came after the mover's time ran out, and wasn't saved: `game` ended on time
 * (`flagged`), or is the game after the timeout (`timed_out`, ADR 0024).
 */
type TooLate<State> = {
  ok: false;
  error: 'flagged' | 'timed_out';
  reason?: undefined;
  game: Game<State>;
};

export type NextTurn<State, MoveError extends string> =
  { ok: true; save: SaveInput<State> } | Refusal<MoveError>;

export type TurnResult<State, MoveError extends string> =
  { ok: true; game: Game<State> } | Refusal<MoveError> | TooLate<State>;

/** A saved change, or why it wasn't saved. */
export type SaveResult<State> =
  | { ok: true; game: Game<State> }
  | {
      ok: false;
      /**
       * `stale`: someone else changed the game first. `not_started`: a move during the start
       * countdown or a replay. `not_in_lobby`: a setup move after its lobby's deadline. `time_up`:
       * the mover's time ran out where a timeout is a rule of the game (ADR 0024).
       */
      reason: 'stale' | 'not_started' | 'not_in_lobby' | 'time_up';
    };

/** What a turn needs to load and save games. Anything unexpected is thrown. */
export interface TurnStore {
  find<State>(gameType: string, id: string): Promise<Game<State> | undefined>;
  /**
   * Saves a turn if the game is still at `game.version`. A move that came after the mover's time
   * ran out isn't saved: the game comes back finished on time (`clock.endReason === 'flag'`), or
   * the save is refused with `time_up`.
   */
  save<State>(game: Game<State>, input: SaveInput<State>): Promise<SaveResult<State>>;
  /** Undefined when the time isn't up, or the game changed since `game` was read. */
  saveTimeout<State>(
    game: Game<State>,
    input: TimeoutInput<State>,
  ): Promise<Game<State> | undefined>;
}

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
 * The bot's moves from `state` until the turn leaves `botSeat` or the game ends; none in a game
 * between two people. The engine says whose turn it is: a player who completes a box in Dots and
 * boxes moves again, so the bot may play no move, or several in a row (ADR 0015).
 */
function playBot<State extends TurnState, Move, MoveError extends string>(
  engine: GameEngine<State, Move, MoveError>,
  game: Game<State>,
  from: State,
  botSeat: Seat,
  rng: () => number,
): { state: State; moves: SavedMove[] } {
  let state = from;
  const moves: SavedMove[] = [];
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
    if (moves.length >= MAX_BOT_MOVES) {
      throw new Error(`Bot kept the turn too long: game ${game.id}`);
    }
    const botMove = engine.chooseMove(state, botSeat, game.botLevel, rng);
    const reply = engine.applyMove(state, botSeat, botMove);
    if (!reply.ok) throw new Error(`Bot chose an illegal move: ${reply.reason}`);
    state = reply.state;
    moves.push({ seat: botSeat, move: engine.encodeMove(botMove) });
  }
  return { state, moves };
}

/**
 * What to save for a rematch of `game`: its next round and, when the bot starts it, the bot's
 * first move. The bot moves now only if the game waits on it alone. Where both seats choose
 * first (Cap Football's formations, Sink the Fleet's fleets, a throw), it answers the person's
 * choice in `nextTurn`, which then also plays its first move. Pure, like `nextTurn`.
 */
export function nextRound<State extends TurnState, Move, MoveError extends string>(
  engine: GameEngine<State, Move, MoveError>,
  game: Game<State>,
  rng: () => number = Math.random,
): SaveInput<State> {
  const round = game.round + 1;
  const starting = startingSeat(round);
  const initial = engine.rematchState?.(game.state, starting, rng) ?? engine.initialState(starting);
  // Vs bot the person is seat 0 and the bot seat 1.
  const alone = awaitingSeats(engine, initial).every((seat) => seat === 1);
  const { state, moves } = alone
    ? playBot(engine, game, initial, 1, rng)
    : { state: initial, moves: [] };
  return {
    state,
    statePublic: statePublic(engine, state),
    round,
    moves,
    ...outcomeFields(engine, state),
  };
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
  // Vs bot: the bot replies in the same save, so the move and the reply are one change.
  const { state, moves: replies } = playBot(engine, game, human.state, other(seat), rng);
  const moves: SavedMove[] = [{ seat, move: engine.encodeMove(move) }, ...replies];

  // A competitive game charges the mover's clock and starts the clock of the seat it now waits
  // on (ADR 0019), once the move's replay is over (ADR 0024). Casual saves leave them out.
  const clock = game.clock && {
    mover: seat,
    runningSeat: runningSeatAfter(engine, state),
    clockDelayMs: engine.clockDelayMs?.(state) ?? 0,
  };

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
  store: TurnStore,
  engine: GameEngine<State, Move, MoveError>,
  game: Game<State>,
  seat: Seat,
  input: unknown,
  rng: () => number = Math.random,
): Promise<TurnResult<State, MoveError>> {
  const next = nextTurn(engine, game, seat, input, rng);
  if (!next.ok) return next;
  const saved = await store.save(game, next.save);
  if (!saved.ok) {
    if (saved.reason !== 'time_up') return { ok: false, error: saved.reason };
    // Too late where a timeout is a rule of the game (ADR 0024): the move isn't saved, and the
    // timeout is applied instead. Another call may have applied it first: then the fresh game.
    const after =
      (await applyTimeout(store, engine, game)) ??
      (await store.find<State>(game.gameType, game.id)) ??
      game;
    return { ok: false, error: 'timed_out', game: after };
  }
  // Only a move that came too late ends a game on time from here: it wasn't saved (ADR 0019).
  if (saved.game.clock?.endReason === 'flag') {
    return { ok: false, error: 'flagged', game: saved.game };
  }
  return { ok: true, game: saved.game };
}

/** A move as a client sends it, with what it saw when it was chosen. */
export interface MoveSubmission {
  seat: Seat;
  /** Untrusted: the engine reads it. */
  move: unknown;
  version: number;
  /** Left out by pages opened before it existed. */
  round?: number | undefined;
}

/**
 * Plays a move chosen on the version and round the player saw. A move either seat may make in any
 * order isn't refused for an old version: it can't conflict with the other seat's move, so a lost
 * race is retried on the fresh game (ADR 0014). Any other move must have been chosen on the
 * latest version.
 */
export async function submitMove<State extends TurnState, Move, MoveError extends string>(
  store: TurnStore,
  engine: GameEngine<State, Move, MoveError>,
  game: Game<State>,
  { seat, move: input, version, round }: MoveSubmission,
  rng: () => number = Math.random,
): Promise<TurnResult<State, MoveError>> {
  const move = engine.parseMove(input);
  const simultaneous = move !== undefined && engine.simultaneous?.(move) === true;
  if (!simultaneous && version !== game.version) return { ok: false, error: 'stale' };

  let current = game;
  const turn = await retryStale(async () => {
    // Checked on every try: the round that ended may have a rematch by now.
    if (round !== undefined && round !== current.round) return 'stale';
    const played = await playTurn(store, engine, current, seat, input, rng);
    if (played.ok || played.error !== 'stale' || !simultaneous) return played;
    current = (await store.find<State>(game.gameType, game.id)) ?? current;
    return 'stale';
  });
  return turn === 'stale' ? { ok: false, error: 'stale' } : turn;
}

/**
 * Applies a timeout where running out of time is a rule of the game (ADR 0024): the engine's
 * state after the seat whose clock runs ran out, saved with the clocks only if the database's
 * clock says its time is up. The result is saved only for the version `game` holds. Undefined
 * when nothing was applied: no clock runs, the engine has no `timeout` or refuses it, the time
 * isn't up, or another call got there first. Callers check `timeoutRuleFor` first.
 */
export async function applyTimeout<State extends TurnState, Move, MoveError extends string>(
  store: TurnStore,
  engine: GameEngine<State, Move, MoveError>,
  game: Game<State>,
): Promise<Game<State> | undefined> {
  const seat = game.clock?.runningSeat;
  if (!engine.timeout || seat === undefined || seat === null || game.status !== 'playing') {
    return undefined;
  }
  const next = engine.timeout(game.state, seat);
  if (!next.ok) {
    console.warn(`[games] ${engine.type} refused a timeout of game ${game.id}: ${next.reason}`);
    return undefined;
  }
  const state = next.state;
  return store.saveTimeout(game, {
    seat,
    state,
    statePublic: statePublic(engine, state),
    ...outcomeFields(engine, state),
    runningSeat: runningSeatAfter(engine, state),
    clockDelayMs: engine.clockDelayMs?.(state) ?? 0,
  });
}
