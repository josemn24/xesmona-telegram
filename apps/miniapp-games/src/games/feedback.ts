// What the player should feel when a game changes: at most one haptic per update, decided from
// the previous and the next snapshot. Pure, so it is tested without a DOM; useGame fires the
// haptics (telegram.ts). Named events rather than haptics, so sounds can follow the same ones.
import type { Outcome, TurnState } from '@xesmona/games';
import type { GameSnapshot } from '@xesmona/games/api';
import { isMyTurn } from './status';

export type GameResult = 'won' | 'lost' | 'draw';
export type MomentStrength = 'medium' | 'heavy';

export type Feedback =
  | { kind: 'gameOver'; result: GameResult }
  | { kind: 'moment'; strength: MomentStrength }
  | { kind: 'yourTurn' };

/** What a game adds to the shared events. Both are optional and pure. */
export interface GameFeedback<View> {
  /** A big moment between two states of the same round: a box closed, a ship hit or sunk. */
  moment?: (previous: View, next: View) => MomentStrength | null;
  /** Nobody can move yet (Sink the Fleet's setup), even though the state names a turn. */
  inSetup?: (state: View) => boolean;
}

/** A snapshot and its outcome: the engine's, or for a game with hidden information the saved one. */
export interface Seen<View> {
  snapshot: GameSnapshot<View>;
  outcome: Outcome;
}

function resultFor<View>({ snapshot, outcome }: Seen<View>): GameResult | null {
  if (outcome === null) return null;
  if (outcome === 'draw') return 'draw';
  return outcome.winner === snapshot.you ? 'won' : 'lost';
}

function canMove<View extends TurnState>(seen: Seen<View>, game: GameFeedback<View>): boolean {
  return isMyTurn(seen.snapshot, seen.outcome) && !game.inSetup?.(seen.snapshot.state);
}

/**
 * The haptic for the change from `previous` to `next`, by priority: the game ended, then a big
 * moment, then the viewer's turn. Spectators feel nothing. Vs bot there is no "your turn": the
 * bot replies in the same answer as the player's move, so it would buzz right after their tap.
 */
export function feedbackFor<View extends TurnState>(
  previous: Seen<View>,
  next: Seen<View>,
  game: GameFeedback<View> = {},
): Feedback | null {
  if (next.snapshot.you === null) return null;

  const result = resultFor(next);
  if (result !== null && resultFor(previous) === null) return { kind: 'gameOver', result };

  const sameRound = previous.snapshot.round === next.snapshot.round;
  if (sameRound && game.moment && previous.snapshot.state !== next.snapshot.state) {
    const strength = game.moment(previous.snapshot.state, next.snapshot.state);
    if (strength !== null) return { kind: 'moment', strength };
  }

  if (next.snapshot.mode !== 'vs_bot' && canMove(next, game) && !canMove(previous, game)) {
    return { kind: 'yourTurn' };
  }
  return null;
}
