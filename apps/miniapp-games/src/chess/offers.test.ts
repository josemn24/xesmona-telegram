import { initialState, type State } from '@xesmona/games/chess';
import { expect, it } from 'vitest';
import { canAccept, offerText } from './offers';

const quiet = initialState(0);
// Seat 0 has White and offered a draw with the last move.
const offered: State = { ...quiet, turn: 1, offer: 0 };

it('lets only the player to move accept, and only the other player’s offer', () => {
  expect([0, 1, null].map((you) => canAccept(offered, you as 0 | 1 | null))).toEqual([
    false,
    true,
    false,
  ]);
  expect(canAccept(quiet, 0)).toBe(false);
});

it('tells each viewer about the offer', () => {
  expect(offerText(quiet, 0, false)).toBeNull();
  expect(offerText(quiet, 0, true)).toBe('Your next move will offer a draw');
  expect(offerText(offered, 0, false)).toBe('You offered a draw');
  expect(offerText(offered, 1, false)).toBe('Draw offered: accept it, or move to decline');
  expect(offerText(offered, null, false)).toBe('White offers a draw');
});
