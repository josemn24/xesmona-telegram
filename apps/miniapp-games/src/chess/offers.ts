// What the chess screen says about draw offers (docs/games/chess.md). Pure, tested without a DOM.
import type { Seat } from '@xesmona/games';
import { colorOf, type State } from '@xesmona/games/chess';

/** The other player's offer is open and it is `you` who can accept it. */
export const canAccept = (state: State, you: Seat | null): boolean =>
  you !== null && state.offer !== null && state.offer !== you && state.turn === you;

/** `offering`: the player has switched on an offer that goes with their next move. */
export function offerText(state: State, you: Seat | null, offering: boolean): string | null {
  if (canAccept(state, you)) return 'Draw offered: accept it, or move to decline';
  if (offering) return 'Your next move will offer a draw';
  if (state.offer === null) return null;
  if (state.offer === you) return 'You offered a draw';
  return `${colorOf(state, state.offer) === 'w' ? 'White' : 'Black'} offers a draw`;
}
