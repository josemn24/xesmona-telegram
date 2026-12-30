// Contract shared by every game engine (GameEngine v2, ADR 0012). Engines are pure: no
// dependency on React, grammY or Supabase, so the server and the Mini Apps run the same rules.

export type Seat = 0 | 1;
export type Mode = 'pvp' | 'vs_bot';
export type BotLevel = 'easy' | 'normal' | 'hard';

export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard'];

/** User-facing level names, shared by the chat and the Mini Apps. */
export const BOT_LEVEL_NAMES: Record<BotLevel, string> = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
};

/** `line` lists the cells that made the win, when the game can show them. */
export type Outcome = { winner: Seat; line?: readonly number[] } | 'draw' | null;

/** A JSON value, as moves are stored (`game_moves.move` is jsonb) and sent by clients. */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type MoveResult<State, MoveError extends string> =
  { ok: true; state: State } | { ok: false; reason: MoveError };

/** Every engine's state says whose turn it is. */
export interface TurnState {
  turn: Seat;
}

export interface GameEngine<State extends TurnState, Move, MoveError extends string> {
  /** Stored in `games.game_type`. */
  type: string;
  initialState(starting: Seat): State;
  /**
   * The first state of a rematch, for a game whose rounds depend on the one before: `last` is the
   * state that one ended in. `rng` is injected for deterministic tests. Without it a rematch
   * starts from `initialState`.
   */
  rematchState?(last: State, starting: Seat, rng?: () => number): State;
  /** Reads a move from untrusted JSON (API body, stored move). Undefined if malformed. */
  parseMove(input: unknown): Move | undefined;
  /** The JSON form of a move, as stored in `game_moves.move` and sent by clients. */
  encodeMove(move: Move): JsonObject;
  applyMove(state: State, seat: Seat, move: Move): MoveResult<State, MoveError>;
  outcome(state: State): Outcome;
  legalMoves(state: State): Move[];
  /**
   * The bot's move for `seat` (the seat to move). `rng` is injected for deterministic tests.
   * An engine without it has no bot: invitations don't offer "Play vs bot" and the server
   * rejects `vs_bot` games of its type (ADR 0012).
   */
  chooseMove?(state: State, seat: Seat, level: BotLevel, rng?: () => number): Move;
  /**
   * What `seat` may see of the state; `null` is a spectator. Games with hidden information
   * define it, and the server sends clients only views, never the state (ADR 0016). Without it
   * clients get the whole state.
   */
  viewFor?(state: State, seat: Seat | null): unknown;
  /**
   * For a game with `viewFor` whose secrets last only part of a round: true when every seat's
   * view is the whole state, so broadcasts may carry it and clients may predict moves again.
   * Clients call it on their view, so it must be false on any view that hides something
   * (ADR 0023). Without it, a game with `viewFor` is hidden throughout.
   */
  isPublic?(state: State): boolean;
  /**
   * True for a move either seat may make in any order, which can't conflict with the other
   * seat's (ADR 0014). A save of such a move that loses the version race is retried on the
   * fresh game instead of being refused as stale.
   */
  simultaneous?(move: Move): boolean;
  /**
   * The seats the game is waiting on, for turn notices (ADR 0018). Only for games where `turn`
   * doesn't name them in some phase (Sink the Fleet's setup); see `awaitingSeats`.
   */
  awaiting?(state: State): Seat[];
  /**
   * In a competitive game, how long after `state` is saved the next clock waits, in whole
   * milliseconds: the replay of what was just saved, so watching it uses nobody's time
   * (ADR 0024). Without it the next clock starts at once (ADR 0019).
   */
  clockDelayMs?(state: State): number;
  /**
   * The state after `seat`, the seat to move, runs out of time: a timeout as a rule of the game
   * instead of a loss on time (ADR 0024). Used only when the game's time control has
   * `timeoutBonusMs` (`timeoutRuleFor`). Without it a timeout loses the game (ADR 0019).
   */
  timeout?(state: State, seat: Seat): MoveResult<State, MoveError>;
}

export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

/** The seats the game is waiting on: the engine's `awaiting`, or the seat to move until it ends. */
export function awaitingSeats<State extends TurnState>(
  engine: Pick<GameEngine<State, unknown, string>, 'awaiting' | 'outcome'>,
  state: State,
): Seat[] {
  if (engine.awaiting) return engine.awaiting(state);
  return engine.outcome(state) ? [] : [state.turn];
}

/**
 * Whether every seat may see `state`, stored with it as `games.state_public` so the Realtime
 * broadcast may carry it (ADR 0023): the engine's `isPublic`, false without one. Engines without
 * `viewFor` don't need it: `game_state_is_public` lists them.
 */
export function statePublic<State extends TurnState>(
  engine: Pick<GameEngine<State, unknown, string>, 'isPublic'>,
  state: State,
): boolean {
  return engine.isPublic?.(state) ?? false;
}

/**
 * Both seats take turns starting each round, also vs bot (ADR 0005). Rounds count from 0, so
 * whoever sent the invitation (seat 0) starts the first one.
 */
export function startingSeat(round: number): Seat {
  return round % 2 === 0 ? 0 : 1;
}

/** Picks one item with an injected random source in [0, 1). */
export function pick<T>(items: readonly T[], rng: () => number): T {
  const item = items[Math.floor(rng() * items.length)];
  if (item === undefined) throw new Error('Nothing to pick from');
  return item;
}
