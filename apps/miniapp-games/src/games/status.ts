// What every game screen shows from a snapshot: player names and the status line, plus the merge
// of a Realtime broadcast. Pure, so they are tested without a DOM.
import {
  BOT_LEVEL_NAMES,
  type GameEngine,
  type Outcome,
  type Seat,
  type TurnState,
} from '@xesmona/games';
import type { GameBroadcast, GameSnapshot } from '@xesmona/games/api';

/** 'Ada', 'Ada (you)', 'Bot (Hard)', or '…' for a seat nobody has taken yet. */
export function playerName<State>(snapshot: GameSnapshot<State>, seat: Seat): string {
  const player = snapshot.players.find((p) => p.seat === seat);
  if (!player) return '…';
  if (player.kind === 'bot') {
    return `Bot${snapshot.botLevel ? ` (${BOT_LEVEL_NAMES[snapshot.botLevel]})` : ''}`;
  }
  return seat === snapshot.you ? `${player.displayName} (you)` : player.displayName;
}

/**
 * True when `view`, a snapshot's state, may hide something: the engine has `viewFor` and its
 * `isPublic` doesn't say this view is the whole state (ADR 0016, ADR 0023). A hidden snapshot
 * can't run the engine, so its moves wait for the server and its outcome is the saved one.
 */
export function isHidden<State extends TurnState>(
  engine: Pick<GameEngine<State, unknown, string>, 'type' | 'viewFor' | 'isPublic'>,
  view: unknown,
): boolean {
  // `isPublic` answers false on any view that hides something, so it may read a view.
  return engine.viewFor !== undefined && !(engine.isPublic?.(view as State) ?? false);
}

/** The viewer can move now. */
export function isMyTurn<State extends TurnState>(
  snapshot: GameSnapshot<State>,
  outcome: Outcome,
): boolean {
  return snapshot.status === 'playing' && snapshot.you === snapshot.state.turn && outcome === null;
}

/** The line under the board. `outcome` is the engine's, so it shows before the server's answer. */
export function statusText<State extends TurnState>(
  snapshot: GameSnapshot<State>,
  outcome: Outcome,
  sending: boolean,
): string {
  if (snapshot.status === 'waiting') return 'Waiting for players…';
  if (snapshot.status === 'lobby') return 'Waiting for both players to be ready…';
  if (snapshot.status === 'expired') {
    // A competitive lobby nobody finished in time (ADR 0019).
    return snapshot.clock?.endReason === 'cancelled'
      ? "Not started: a player wasn't ready."
      : 'This game expired.';
  }
  if (snapshot.status === 'finished' || outcome !== null) {
    if (snapshot.result === 'draw' || outcome === 'draw') return 'Draw! 🤝';
    const winner = snapshot.winnerSeat ?? outcome?.winner ?? null;
    if (winner === null) return 'Game over';
    // Won on time (ADR 0019); not where running out of time only gave a goal (ADR 0024): that
    // match was won on goals, as the "TIME!" banner before it showed. Chess says why a game ended
    // on a line of its own (ADR 0026).
    const onTime =
      snapshot.clock?.endReason === 'flag' &&
      snapshot.clock.timeControl.timeoutBonusMs === undefined;
    if (winner === snapshot.you) return onTime ? 'You win on time! 🎉' : 'You win! 🎉';
    const player = snapshot.players.find((p) => p.seat === winner);
    if (player?.kind === 'bot') return 'The bot wins! 🤖';
    return `${player?.displayName ?? '?'} ${onTime ? 'won on time' : 'wins!'}`;
  }
  const turn = snapshot.state.turn;
  if (snapshot.you === null) return `${playerName(snapshot, turn)} to move · watching`;
  if (isMyTurn(snapshot, outcome)) return sending ? 'Sending…' : 'Your turn';
  return `Waiting for ${playerName(snapshot, turn)}…`;
}

/**
 * The result the server saved, for games whose snapshot holds a view rather than the engine's
 * state (ADR 0016): the client can't run the engine on it. Also a competitive game lost on time
 * (ADR 0019), whose state has no outcome.
 */
export function savedOutcome<State>(snapshot: GameSnapshot<State>): Outcome {
  if (snapshot.status !== 'finished') return null;
  if (snapshot.result === 'draw') return 'draw';
  return snapshot.winnerSeat === null ? null : { winner: snapshot.winnerSeat };
}

/**
 * The snapshot after a Realtime `game` broadcast; players and the viewer's seat don't change. A
 * broadcast without state (hidden information, ADR 0016) keeps the current one: the caller
 * fetches its view instead.
 */
export function applyBroadcast<State>(
  snapshot: GameSnapshot<State>,
  payload: GameBroadcast<State>,
): GameSnapshot<State> {
  return {
    ...snapshot,
    version: payload.version,
    state: payload.state ?? snapshot.state,
    status: payload.status,
    result: payload.result,
    winnerSeat: payload.winner_seat,
    round: payload.round,
    mode: payload.mode,
    clock: payload.clock,
  };
}
