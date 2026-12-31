// The competitive mode's clocks, shared by the server and the Mini App (ADR 0019). Pure helpers:
// only the database measures time (supabase/schemas/70_competitive.sql). These pick a game's
// preset, say whose clock runs after a move, and show the time left on a client whose own clock
// may be off. Imported as `@xesmona/games/clock`, not from `engine.ts`, which this file imports.
import type { ClockSnapshot, TimeControl } from './api';
import { awaitingSeats, type GameEngine, type Seat, type TurnState } from './engine';

export type { ClockSnapshot, EndReason, TimeControl } from './api';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

const preset = (minutes: number, seconds: number): TimeControl => ({
  baseMs: minutes * MINUTE,
  incrementMs: seconds * SECOND,
});

/**
 * One preset per game with a competitive mode, keyed by `GameEngine.type` (ADR 0019). Only Mini
 * App games: games played in the chat have no clock.
 */
export const TIME_CONTROLS: Readonly<Record<string, TimeControl>> = {
  'four-in-a-row': preset(3, 2),
  'five-in-a-row': preset(3, 2),
  'dots-and-boxes': preset(2, 2),
  walls: preset(3, 2),
  'wall-race': preset(3, 2),
  fleet: preset(2, 2),
  // Running out of time gives the opponent a goal and both players 30 s more (ADR 0024).
  caps: { ...preset(2, 3), timeoutBonusMs: 30 * SECOND },
  // No time added: the engine ends the game, as a loss or a draw (ADR 0026).
  chess: { ...preset(5, 3), timeoutBonusMs: 0 },
};

/** The game type's preset, or undefined when it has no competitive mode. */
export function timeControlFor(type: string): TimeControl | undefined {
  return Object.hasOwn(TIME_CONTROLS, type) ? TIME_CONTROLS[type] : undefined;
}

/**
 * Whether running out of time is a rule of the game (ADR 0024) rather than a loss (ADR 0019):
 * the preset has `timeoutBonusMs` and the engine defines `timeout`.
 */
export function timeoutRuleFor(
  engine: { timeout?: unknown },
  timeControl: TimeControl | null | undefined,
): boolean {
  return timeControl?.timeoutBonusMs !== undefined && engine.timeout !== undefined;
}

/** `base+increment`, minutes and seconds: "5+3", for the chat and the Mini App. */
export function formatTimeControl({ baseMs, incrementMs }: TimeControl): string {
  return `${baseMs / MINUTE}+${incrementMs / SECOND}`;
}

type ClockEngine<State extends TurnState> = Pick<
  GameEngine<State, unknown, string>,
  'awaiting' | 'outcome'
>;

/**
 * The seat whose clock runs once `state` is saved: the only seat the game waits on, or null when
 * it waits on none (over) or both (Sink the Fleet's setup). It knows nothing about lobbies: the
 * database ignores it until the lobby is over.
 */
export function runningSeatAfter<State extends TurnState>(
  engine: ClockEngine<State>,
  state: State,
): Seat | null {
  const seats = awaitingSeats(engine, state);
  return seats.length === 1 ? (seats[0] ?? null) : null;
}

/**
 * The lobby before the clocks start (ADR 0019): `'setup'` for a game that opens with both seats
 * playing at once, whose first moves are the lobby (Sink the Fleet's fleets); `'ready'` for the
 * rest, where both players tap "Ready".
 */
export function lobbyKind<State extends TurnState>(
  engine: ClockEngine<State> & Pick<GameEngine<State, unknown, string>, 'initialState'>,
): 'setup' | 'ready' {
  return awaitingSeats(engine, engine.initialState(0)).length === 2 ? 'setup' : 'ready';
}

/** One measure of how far the server's clock is ahead of the client's. */
export interface SkewSample {
  /** Server time minus client time. */
  offsetMs: number;
  roundTripMs: number;
}

/**
 * A skew sample from a request sent at `sentAtMs` and answered at `receivedAtMs` (client clock)
 * with the server's `serverNowMs`, taken as the middle of the round trip.
 */
export function skewSample(
  serverNowMs: number,
  sentAtMs: number,
  receivedAtMs: number,
): SkewSample {
  const roundTripMs = receivedAtMs - sentAtMs;
  return { offsetMs: serverNowMs - (sentAtMs + roundTripMs / 2), roundTripMs };
}

/** The offset of the sample with the shortest round trip, the least uncertain; 0 without any. */
export function bestSkew(samples: readonly SkewSample[]): number {
  let best: SkewSample | undefined;
  for (const sample of samples) {
    if (!best || sample.roundTripMs < best.roundTripMs) best = sample;
  }
  return best?.offsetMs ?? 0;
}

/**
 * `seat`'s time left at the client's `clientNowMs`, with `skewMs` from `bestSkew`. Never below 0:
 * the database flags the game, not the client. A clock that doesn't run, or hasn't started (the
 * start countdown), shows its full value.
 */
export function remainingMs(
  clock: ClockSnapshot,
  seat: Seat,
  clientNowMs: number,
  skewMs: number,
): number {
  const left = clock.ms[seat];
  if (clock.runningSeat !== seat || clock.since === null) return left;
  const elapsed = Math.max(0, clientNowMs + skewMs - clock.since);
  return Math.max(0, left - elapsed);
}
